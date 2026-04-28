'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ChangeEvent, useCallback, useDeferredValue, useEffect, useMemo, useState, Suspense } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  BadgeCheck,
  Download,
  ChevronDown,
  ChevronUp,
  FileUp,
  Filter,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  X,
  Search,
  Trash2,
  UserPlus,
  Users
} from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import { useAuth } from '@/hooks/useAuth';
import { clearCachedGetResponses, fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import { normalizeGradeOptions } from '@/lib/grade-options';
import { isAcademicYearForFormat } from '@/lib/school/date';
import { studentFormSchema, type StudentFormValues } from '@/lib/validations/student';
import type { StudentManagementPayload, StudentManagementRecord } from '@/lib/school/contracts';
import type { Database } from '@/types/database.types';

const supabase = createClient();
const PAGE_SIZE = 12;
const CORE_GENDER_OPTIONS = ['male', 'female', 'other'] as const;

type StudentInsert = Database['public']['Tables']['students']['Insert'];
type ParentRow = Pick<Database['public']['Tables']['users']['Row'], 'id' | 'full_name' | 'phone' | 'is_active' | 'created_at'>;
type ClassRow = Database['public']['Tables']['classes']['Row'];

const defaultValues: StudentFormValues = {
  fullName: '',
  classId: '',
  studentCode: '',
  rollNo: '',
  grade: '',
  section: '',
  dob: '',
  gender: '',
  email: '',
  phone: '',
  address: '',
  bloodGroup: '',
  parentId: '',
  admissionDate: '',
  medicalNotes: '',
  transportRoute: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  notes: '',
  isActive: true
};

function sanitizeCsvHeader(header: string) {
  return header.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function parseCsvLine(line: string) {
  const values: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];

    if (char === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (char === ',' && !inQuotes) {
      values.push(current.trim());
      current = '';
      continue;
    }

    current += char;
  }

  values.push(current.trim());
  return values;
}

/**
 * Fuzzy column mapper — tries to resolve an Excel/CSV column name to a known
 * student field key by checking common aliases and partial matches.
 */
function resolveColumnAlias(raw: string): string {
  const col = raw.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
  const aliases: Record<string, string> = {
    name: 'full_name', student_name: 'full_name', 'full_name': 'full_name',
    code: 'student_code', student_code: 'student_code', 'id': 'student_code',
    roll: 'roll_no', roll_no: 'roll_no', roll_number: 'roll_no',
    dob: 'dob', date_of_birth: 'dob', birthday: 'dob',
    sex: 'gender', gender: 'gender',
    email: 'email', mail: 'email',
    phone: 'phone', mobile: 'phone', contact: 'phone',
    address: 'address', location: 'address',
    blood: 'blood_group', blood_group: 'blood_group', blood_type: 'blood_group',
    parent: 'parent_id', parent_id: 'parent_id', guardian: 'parent_id',
    admission: 'admission_date', admission_date: 'admission_date', joining: 'admission_date',
    medical: 'medical_notes', medical_notes: 'medical_notes', health: 'medical_notes',
    transport: 'transport_route', transport_route: 'transport_route', bus: 'transport_route',
    emergency_contact: 'emergency_contact_name', emergency_name: 'emergency_contact_name',
    emergency_phone: 'emergency_contact_phone', emergency_contact_phone: 'emergency_contact_phone',
    notes: 'notes', remarks: 'notes', comment: 'notes',
    active: 'is_active', is_active: 'is_active', status: 'is_active',
    class: 'class_id', class_id: 'class_id', section: 'section',
    grade: 'grade', year: 'academic_year', academic_year: 'academic_year'
  };
  return aliases[col] ?? col;
}

/**
 * Parses an Excel file (XLSX/XLS) or CSV and returns rows as Record<string,string>[].
 * Column headers are fuzzy-mapped to student field names.
 */
async function parseStudentFile(file: File): Promise<Record<string, string>[]> {
  const buffer = await file.arrayBuffer();
  const isCsv = file.name.toLowerCase().endsWith('.csv');

  let rawRows: Record<string, string>[];

  if (isCsv) {
    const text = new TextDecoder().decode(buffer);
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) return [];
    const headers = parseCsvLine(lines[0]).map(sanitizeCsvHeader);
    rawRows = lines.slice(1).map((line) => {
      const values = parseCsvLine(line);
      const row: Record<string, string> = {};
      headers.forEach((h, i) => { row[h] = values[i] ?? ''; });
      return row;
    });
  } else {
    const workbook = XLSX.read(buffer, { type: 'array' });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) return [];
    const sheet = workbook.Sheets[sheetName];
    const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    rawRows = jsonRows.map((row) => {
      const normalized: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) {
        normalized[sanitizeCsvHeader(k)] = String(v ?? '');
      }
      return normalized;
    });
  }

  // Re-map column keys through the alias resolver
  return rawRows.map((row) => {
    const mapped: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) {
      mapped[resolveColumnAlias(k)] = v;
    }
    return mapped;
  });
}

export default function StudentsPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center p-8">Loading...</div>}>
      <StudentsPageContent />
    </Suspense>
  );
}

function StudentsPageContent() {
  const { school, loading } = useAuth();
  const searchParams = useSearchParams();
  const [payload, setPayload] = useState<StudentManagementPayload | null>(null);
  const [parents, setParents] = useState<ParentRow[]>([]);
  const [isFetching, setIsFetching] = useState(false);
  const [classList, setClassList] = useState<ClassRow[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentManagementRecord | null>(null);
  const [viewMode, setViewMode] = useState<'classwise' | 'list'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [classFilter, setClassFilter] = useState('all');
  const [academicYearFilter, setAcademicYearFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [genderFilter, setGenderFilter] = useState('all');
  const [riskFilter, setRiskFilter] = useState<'all' | 'low' | 'medium' | 'high'>('all');
  const [feeFilter, setFeeFilter] = useState<'all' | 'clear' | 'attention' | 'critical'>('all');
  const [parentFilter, setParentFilter] = useState<'all' | 'linked' | 'unlinked'>('all');
  const [sortBy, setSortBy] = useState<'risk' | 'name' | 'attendance' | 'score' | 'fees'>('risk');
  const [page, setPage] = useState(1);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [parentMode, setParentMode] = useState<'existing' | 'create'>('existing');
  const [newParentName, setNewParentName] = useState('');
  const [newParentEmail, setNewParentEmail] = useState('');
  const [newParentPhone, setNewParentPhone] = useState('');
  const [newParentPassword, setNewParentPassword] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const deferredSearchQuery = useDeferredValue(searchQuery);

  useEffect(() => {
    const urlClass = searchParams.get('classFilter');
    const urlYear = searchParams.get('academicYearFilter');
    const urlGrade = searchParams.get('gradeFilter');
    const urlSection = searchParams.get('sectionFilter');

    if (urlClass) {
      setClassFilter(urlClass);
    }
    if (urlYear) {
      setAcademicYearFilter(urlYear);
    }
    if (urlGrade) {
      setGradeFilter(urlGrade);
    }
    if (urlSection) {
      setSectionFilter(urlSection);
    }
  }, [searchParams]);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors }
  } = useForm<StudentFormValues>({
    resolver: zodResolver(studentFormSchema),
    defaultValues
  });
  const watchClassId = watch('classId');

  const fetchStudents = useCallback(async (options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    if (!school?.id) {
      setPayload(null);
      setParents([]);
      setIsFetching(false);
      return;
    }

    if (!silent) {
      setIsFetching(true);
    }
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    const params = new URLSearchParams({ resource: 'students' });

    if (classFilter !== 'all') {
      params.set('classId', classFilter);
    }

    if (academicYearFilter !== 'all') {
      params.set('academicYear', academicYearFilter);
    }

    try {
      const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
      const [studentPayload, parentPayload] = await Promise.all([
        fetchJsonWithCache<StudentManagementPayload & { error?: string }>(`/api/school/insights?${params.toString()}`, { method: 'GET', headers }, 20_000),
        fetchJsonWithCache<{ parents?: ParentRow[]; error?: string }>('/api/parents', { method: 'GET', headers }, 20_000)
      ]);

      setPayload(studentPayload);
      setParents(parentPayload.parents ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to load students.');
      setPayload(null);
      setParents([]);
    }

    if (!silent) {
      setIsFetching(false);
    }
  }, [academicYearFilter, classFilter, school?.id]);

  // Fetch available classes (used to populate filters) without loading students
  const fetchFilterOptions = useCallback(async () => {
    if (!school?.id) {
      setClassList([]);
      return;
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token ?? '';
      const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;

      const classesPayload = await fetchJsonWithCache<{ rows?: ClassRow[] }>(`/api/school/records?resource=classes`, { method: 'GET', headers }, 20_000);
      setClassList(classesPayload.rows ?? []);
    } catch (err) {
      console.error('Failed to load class filter options', err);
      setClassList([]);
    }
  }, [school?.id]);

  useEffect(() => {
    if (loading) return;
    void fetchFilterOptions();
  }, [fetchFilterOptions, loading]);

  // Only auto-load students when both class and academic year filters are set
  useEffect(() => {
    if (loading) return;

    if (classFilter === 'all' || academicYearFilter === 'all') {
      // ensure UI isn't stuck showing a loading spinner
      setIsFetching(false);
      setPayload(null);
      setParents([]);
      return;
    }

    void fetchStudents();
  }, [fetchStudents, loading, classFilter, academicYearFilter]);

  useEffect(() => {
    setPage(1);
  }, [academicYearFilter, classFilter, feeFilter, genderFilter, gradeFilter, parentFilter, riskFilter, searchQuery, sectionFilter, sortBy, statusFilter, viewMode]);

  const allStudents = useMemo(() => payload?.students ?? [], [payload?.students]);
  const classOptions = useMemo(() => classList ?? [], [classList]);
  const academicYearOptions = useMemo(() => {
    const years = Array.from(new Set(classList.map((c) => c.academic_year).filter(Boolean)));
    return years.filter((year) => isAcademicYearForFormat(year, school?.date_format ?? 'ad'));
  }, [classList, school?.date_format]);
  const summary = payload?.summary;

  const gradeOptions = useMemo(() => {
    if (school?.grades_offered?.length) {
      return normalizeGradeOptions(school.grades_offered);
    }

    return Array.from(new Set(allStudents.map((student) => student.grade).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [allStudents, school?.grades_offered]);

  const sectionOptions = useMemo(
    () => Array.from(new Set(allStudents.map((student) => student.section).filter((value): value is string => Boolean(value)))),
    [allStudents]
  );

  const genderOptions = useMemo(() => {
    const normalized = allStudents
      .map((student) => (student.gender ?? '').trim().toLowerCase())
      .filter(Boolean);

    const merged = new Set<string>([...CORE_GENDER_OPTIONS, ...normalized]);
    return Array.from(merged);
  }, [allStudents]);

  const filteredStudents = useMemo(() => {
    const normalizedQuery = deferredSearchQuery.trim().toLowerCase();

    const nextRows = allStudents.filter((student) => {
      if (normalizedQuery) {
        const haystack = [
          student.full_name,
          student.student_code ?? '',
          student.roll_no ?? '',
          student.parentName ?? '',
          student.phone ?? '',
          student.email ?? ''
        ]
          .join(' ')
          .toLowerCase();

        if (!haystack.includes(normalizedQuery)) {
          return false;
        }
      }

      if (gradeFilter !== 'all' && student.grade !== gradeFilter) {
        return false;
      }

      if (classFilter !== 'all' && student.class_id !== classFilter) {
        return false;
      }

      if (academicYearFilter !== 'all' && (student.classAcademicYear ?? '') !== academicYearFilter) {
        return false;
      }

      if (sectionFilter !== 'all' && (student.section ?? '') !== sectionFilter) {
        return false;
      }

      if (statusFilter === 'active' && !student.is_active) {
        return false;
      }

      if (statusFilter === 'inactive' && student.is_active) {
        return false;
      }

      if (genderFilter !== 'all' && ((student.gender ?? '').trim().toLowerCase() !== genderFilter)) {
        return false;
      }

      if (riskFilter !== 'all' && student.riskLevel !== riskFilter) {
        return false;
      }

      if (feeFilter !== 'all' && student.feeStanding !== feeFilter) {
        return false;
      }

      if (parentFilter === 'linked' && !student.parentName) {
        return false;
      }

      if (parentFilter === 'unlinked' && student.parentName) {
        return false;
      }

      return true;
    });

    return nextRows.sort((left, right) => {
      if (sortBy === 'name') {
        return left.full_name.localeCompare(right.full_name, undefined, { sensitivity: 'base' });
      }

      if (sortBy === 'attendance') {
        return right.attendanceRate - left.attendanceRate;
      }

      if (sortBy === 'score') {
        return (right.averageScore ?? -1) - (left.averageScore ?? -1);
      }

      if (sortBy === 'fees') {
        return right.outstandingBalance - left.outstandingBalance;
      }

      const weight = { high: 0, medium: 1, low: 2 } as const;
      const riskDelta = weight[left.riskLevel] - weight[right.riskLevel];

      if (riskDelta !== 0) {
        return riskDelta;
      }

      return left.full_name.localeCompare(right.full_name, undefined, { sensitivity: 'base' });
    });
  }, [academicYearFilter, allStudents, classFilter, deferredSearchQuery, feeFilter, genderFilter, gradeFilter, parentFilter, riskFilter, sectionFilter, sortBy, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const pagedStudents = useMemo(
    () => filteredStudents.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredStudents, page]
  );

  const classGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        classLabel: string;
        students: StudentManagementRecord[];
        attendanceRate: number;
        averageScore: number | null;
        highRiskCount: number;
      }
    >();

    for (const student of filteredStudents) {
      const current = groups.get(student.classLabel) ?? {
        classLabel: student.classLabel,
        students: [],
        attendanceRate: 0,
        averageScore: null,
        highRiskCount: 0
      };

      current.students.push(student);
      groups.set(student.classLabel, current);
    }

    return Array.from(groups.values())
      .map((group) => {
        const studentsWithResults = group.students.filter((student) => student.averageScore !== null);
        return {
          ...group,
          attendanceRate:
            group.students.length > 0
              ? Number(
                  (
                    group.students.reduce((sum, student) => sum + student.attendanceRate, 0) / group.students.length
                  ).toFixed(1)
                )
              : 0,
          averageScore:
            studentsWithResults.length > 0
              ? Number(
                  (
                    studentsWithResults.reduce((sum, student) => sum + (student.averageScore ?? 0), 0) /
                    studentsWithResults.length
                  ).toFixed(1)
                )
              : null,
          highRiskCount: group.students.filter((student) => student.riskLevel === 'high').length
        };
      })
      .sort((left, right) => left.classLabel.localeCompare(right.classLabel, undefined, { numeric: true, sensitivity: 'base' }));
  }, [filteredStudents]);

  const openCreateForm = () => {
    setEditingStudent(null);
    setParentMode('existing');
    setNewParentName('');
    setNewParentEmail('');
    setNewParentPhone('');
    setNewParentPassword('');
    setAvatarUrl(null);
    reset(defaultValues);
    setFormOpen(true);
  };

  const openEditForm = (student: StudentManagementRecord) => {
    setEditingStudent(student);
    setParentMode('existing');
    setNewParentName('');
    setNewParentEmail('');
    setNewParentPhone('');
    setNewParentPassword('');
    setAvatarUrl(student.avatar_url ?? null);
    reset({
      fullName: student.full_name,
      classId: student.class_id ?? '',
      studentCode: student.student_code ?? '',
      rollNo: student.roll_no ?? '',
      grade: student.grade,
      section: student.section ?? '',
      dob: student.dob ?? '',
      gender: student.gender ?? '',
      email: student.email ?? '',
      phone: student.phone ?? '',
      address: student.address ?? '',
      bloodGroup: student.blood_group ?? '',
      parentId: student.parent_id ?? '',
      admissionDate: student.admission_date ?? '',
      medicalNotes: student.medical_notes ?? '',
      transportRoute: student.transport_route ?? '',
      emergencyContactName: student.emergency_contact_name ?? '',
      emergencyContactPhone: student.emergency_contact_phone ?? '',
      notes: student.notes ?? '',
      isActive: student.is_active
    });
    setFormOpen(true);
  };

  const closeForm = () => {
    setEditingStudent(null);
    setFormOpen(false);
    setParentMode('existing');
    setNewParentName('');
    setNewParentEmail('');
    setNewParentPhone('');
    setNewParentPassword('');
    setAvatarUrl(null);
    reset(defaultValues);
  };

  const uploadAvatar = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !school?.id) {
      event.target.value = '';
      return;
    }

    if (!file.type.startsWith('image/')) {
      toast.error('Please upload an image file.');
      event.target.value = '';
      return;
    }

    if (file.size > 3 * 1024 * 1024) {
      toast.error('Image must be 3MB or smaller.');
      event.target.value = '';
      return;
    }

    setAvatarUploading(true);

    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const objectPath = `${school.id}/students/${editingStudent?.id ?? 'draft'}/${Date.now()}-${crypto.randomUUID()}.${ext}`;

      const { error } = await supabase.storage.from('user-avatars').upload(objectPath, file, {
        cacheControl: '3600',
        upsert: false
      });

      if (error) {
        throw new Error(error.message);
      }

      const {
        data: { publicUrl }
      } = supabase.storage.from('user-avatars').getPublicUrl(objectPath);

      setAvatarUrl(publicUrl);
      toast.success('Photo uploaded. It will be saved with the student record.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to upload photo.');
    } finally {
      setAvatarUploading(false);
      event.target.value = '';
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    if (!school?.id) {
      toast.error('School context is unavailable.');
      return;
    }

    setIsSaving(true);

    const selectedClass = classOptions.find((classRow) => classRow.id === values.classId);

    if (!selectedClass) {
      toast.error('Please select a valid class for this student.');
      setIsSaving(false);
      return;
    }

    let parentId = values.parentId?.trim() || null;
    if (parentMode === 'create') {
      if (!newParentName.trim() || !newParentEmail.trim() || !newParentPassword.trim()) {
        toast.error('Parent name, email, and password are required to create and link a new parent.');
        setIsSaving(false);
        return;
      }

      const { data: parentSessionData } = await supabase.auth.getSession();
      const parentAccessToken = parentSessionData.session?.access_token ?? '';
      const parentResponse = await fetch('/api/parents', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(parentAccessToken ? { Authorization: `Bearer ${parentAccessToken}` } : {})
        },
        body: JSON.stringify({
          fullName: newParentName.trim(),
          email: newParentEmail.trim(),
          password: newParentPassword,
          phone: newParentPhone.trim() || undefined
        })
      });

      const parentResult = (await parentResponse.json()) as { error?: string; parentId?: string };
      if (!parentResponse.ok || !parentResult.parentId) {
        toast.error(parentResult.error ?? 'Unable to create parent for this student.');
        setIsSaving(false);
        return;
      }

      parentId = parentResult.parentId;
    }

    const record: StudentInsert = {
      school_id: school.id,
      class_id: selectedClass.id,
      academic_year: selectedClass.academic_year,
      avatar_url: avatarUrl,
      full_name: values.fullName,
      student_code: values.studentCode?.trim() || null,
      roll_no: values.rollNo?.trim() || null,
      grade: selectedClass.grade,
      section: selectedClass.section,
      dob: values.dob || null,
      gender: values.gender?.trim() || null,
      email: values.email?.trim() || null,
      phone: values.phone?.trim() || null,
      address: values.address?.trim() || null,
      blood_group: values.bloodGroup?.trim() || null,
      parent_id: parentId,
      admission_date: values.admissionDate || null,
      medical_notes: values.medicalNotes?.trim() || null,
      transport_route: values.transportRoute?.trim() || null,
      emergency_contact_name: values.emergencyContactName?.trim() || null,
      emergency_contact_phone: values.emergencyContactPhone?.trim() || null,
      notes: values.notes?.trim() || null,
      is_active: values.isActive
    };

    const previousPayload = payload;
    const tempId = editingStudent?.id ?? `optimistic-${Date.now()}`;
    const optimisticStudent: StudentManagementRecord = {
      ...(editingStudent ?? {
        id: tempId,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }),
      school_id: school.id,
      class_id: selectedClass.id,
      academic_year: selectedClass.academic_year,
      avatar_url: avatarUrl,
      full_name: values.fullName,
      student_code: values.studentCode?.trim() || null,
      roll_no: values.rollNo?.trim() || null,
      grade: selectedClass.grade,
      section: selectedClass.section,
      dob: values.dob || null,
      gender: values.gender?.trim() || null,
      email: values.email?.trim() || null,
      phone: values.phone?.trim() || null,
      address: values.address?.trim() || null,
      blood_group: values.bloodGroup?.trim() || null,
      parent_id: parentId,
      admission_date: values.admissionDate || null,
      medical_notes: values.medicalNotes?.trim() || null,
      transport_route: values.transportRoute?.trim() || null,
      emergency_contact_name: values.emergencyContactName?.trim() || null,
      emergency_contact_phone: values.emergencyContactPhone?.trim() || null,
      notes: values.notes?.trim() || null,
      is_active: values.isActive,
      parentName: editingStudent?.parentName ?? null,
      parentPhone: editingStudent?.parentPhone ?? null,
      classLabel: `${selectedClass.grade}${selectedClass.section ? `-${selectedClass.section}` : ''}`,
      classAcademicYear: selectedClass.academic_year,
      attendanceRate: editingStudent?.attendanceRate ?? 0,
      attendanceTotal: editingStudent?.attendanceTotal ?? 0,
      presentCount: editingStudent?.presentCount ?? 0,
      absentCount: editingStudent?.absentCount ?? 0,
      lateCount: editingStudent?.lateCount ?? 0,
      excusedCount: editingStudent?.excusedCount ?? 0,
      averageScore: editingStudent?.averageScore ?? null,
      resultsCount: editingStudent?.resultsCount ?? 0,
      outstandingBalance: editingStudent?.outstandingBalance ?? 0,
      unpaidFeeCount: editingStudent?.unpaidFeeCount ?? 0,
      feeStanding: editingStudent?.feeStanding ?? 'clear',
      riskLevel: editingStudent?.riskLevel ?? 'low',
      flags: editingStudent?.flags ?? []
    };

    setPayload((current) => {
      if (!current) {
        return current;
      }

      const nextStudents = editingStudent
        ? current.students.map((student) => (student.id === editingStudent.id ? optimisticStudent : student))
        : [optimisticStudent, ...current.students];

      return {
        ...current,
        students: nextStudents
      };
    });

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    const response = await fetch('/api/school/mutations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        table: 'students',
        operation: editingStudent ? 'update' : 'insert',
        recordId: editingStudent?.id,
        record
      })
    });

    const result = (await response.json()) as { error?: string; insertedId?: string | null };

    if (!response.ok) {
      setPayload(previousPayload);
      toast.error(result.error ?? 'Unable to save student.');
      setIsSaving(false);
      return;
    }

    if (!editingStudent && result.insertedId) {
      setPayload((current) => {
        if (!current) {
          return current;
        }

        return {
          ...current,
          students: current.students.map((student) =>
            student.id === tempId ? { ...student, id: result.insertedId as string } : student
          )
        };
      });
    }

    toast.success(editingStudent ? 'Student updated successfully.' : (parentMode === 'create' ? 'Student added and parent linked successfully.' : 'Student added successfully.'));
    closeForm();
    setIsSaving(false);
    clearCachedGetResponses();
    void fetchStudents({ silent: true });
  });

  const deleteStudent = async (student: StudentManagementRecord) => {
    if (!window.confirm(`Delete ${student.full_name}? This action cannot be undone.`)) {
      return;
    }

    // Optimistic Update
    const previousPayload = payload;
    setPayload((current) => 
      current ? { ...current, students: current.students.filter((s) => s.id !== student.id) } : null
    );

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';
    const response = await fetch('/api/school/mutations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({
        table: 'students',
        operation: 'delete',
        recordId: student.id
      })
    });

    const result = (await response.json()) as { error?: string };

    if (!response.ok) {
      // Revert optimistic update
      setPayload(previousPayload);
      toast.error(result.error ?? 'Unable to delete student.');
      return;
    }

    toast.success('Student deleted successfully.');
    clearCachedGetResponses();
    void fetchStudents({ silent: true });
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    setSortBy('risk');
    setGradeFilter('all');
    setClassFilter('all');
    setAcademicYearFilter('all');
    setSectionFilter('all');
    setStatusFilter('all');
    setGenderFilter('all');
    setRiskFilter('all');
    setFeeFilter('all');
    setParentFilter('all');
  };

  const exportFilteredExcel = () => {
    if (!filteredStudents.length) {
      toast.error('No students to export for current filters.');
      return;
    }

    const data = filteredStudents.map((student) => ({
      'Full Name': student.full_name,
      'Student Code': student.student_code ?? '',
      'Roll No': student.roll_no ?? '',
      'Class': student.classLabel,
      'Grade': student.grade,
      'Section': student.section ?? '',
      'Academic Year': student.classAcademicYear ?? '',
      'Gender': student.gender ?? '',
      'DOB': student.dob ?? '',
      'Email': student.email ?? '',
      'Phone': student.phone ?? '',
      'Address': student.address ?? '',
      'Blood Group': student.blood_group ?? '',
      'Admission Date': student.admission_date ?? '',
      'Parent Name': student.parentName ?? '',
      'Parent Phone': student.parentPhone ?? '',
      'Attendance Rate (%)': student.attendanceRate,
      'Average Score (%)': student.averageScore ?? '',
      'Outstanding Balance': student.outstandingBalance,
      'Fee Standing': student.feeStanding,
      'Risk Level': student.riskLevel,
      'Status': student.is_active ? 'Active' : 'Inactive',
      'Transport Route': student.transport_route ?? '',
      'Medical Notes': student.medical_notes ?? '',
      'Emergency Contact': student.emergency_contact_name ?? '',
      'Emergency Phone': student.emergency_contact_phone ?? ''
    }));

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    XLSX.writeFile(wb, `students-${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success(`Exported ${filteredStudents.length} students to Excel.`);
  };

  const downloadImportTemplate = () => {
    const templateData = [{
      'full_name': 'John Doe',
      'student_code': 'STD-2026-01-0001',
      'roll_no': '01',
      'grade': '1',
      'section': 'A',
      'academic_year': new Date().getFullYear().toString(),
      'gender': 'male',
      'dob': '2010-01-15',
      'email': 'student@example.com',
      'phone': '9800000000',
      'address': 'Kathmandu',
      'blood_group': 'O+',
      'admission_date': new Date().toISOString().slice(0, 10),
      'transport_route': '',
      'medical_notes': '',
      'emergency_contact_name': '',
      'emergency_contact_phone': '',
      'notes': '',
      'is_active': 'true'
    }];
    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template');
    XLSX.writeFile(wb, 'student-import-template.xlsx');
    toast.success('Template downloaded.');
  };

  const importStudentFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !school?.id) return;

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['csv', 'xlsx', 'xls'].includes(ext)) {
      toast.error('Only .csv, .xlsx, or .xls files are supported.');
      event.target.value = '';
      return;
    }

    setIsImporting(true);

    try {
      const parsedRows = await parseStudentFile(file);

      if (parsedRows.length === 0) {
        toast.error('File must include a header row and at least one student record.');
        setIsImporting(false);
        event.target.value = '';
        return;
      }

      const classById = new Map(classOptions.map((c) => [c.id, c]));
      const classByComposite = new Map(
        classOptions.map((c) => [
          `${c.grade.toLowerCase()}::${(c.section ?? '').toLowerCase()}::${(c.academic_year ?? '').toLowerCase()}`,
          c
        ])
      );

      const records: StudentInsert[] = [];
      const skipped: number[] = [];

      parsedRows.forEach((rowRecord, idx) => {
        const fullName = rowRecord.full_name || rowRecord.name || rowRecord.student_name;
        const classFromId = rowRecord.class_id ? classById.get(rowRecord.class_id) : undefined;
        const classFromComposite =
          rowRecord.grade && rowRecord.academic_year
            ? classByComposite.get(
                `${rowRecord.grade.toLowerCase()}::${(rowRecord.section ?? '').toLowerCase()}::${rowRecord.academic_year.toLowerCase()}`
              )
            : undefined;
        const selectedClass = classFromId ?? classFromComposite ?? null;

        if (!fullName || !selectedClass) {
          skipped.push(idx + 2); // +2 for 1-index + header row
          return;
        }

        records.push({
          school_id: school.id,
          class_id: selectedClass.id,
          academic_year: selectedClass.academic_year,
          full_name: fullName,
          student_code: rowRecord.student_code || null,
          roll_no: rowRecord.roll_no || null,
          grade: selectedClass.grade,
          section: selectedClass.section,
          dob: rowRecord.dob || null,
          gender: rowRecord.gender || null,
          email: rowRecord.email || null,
          phone: rowRecord.phone || null,
          address: rowRecord.address || null,
          blood_group: rowRecord.blood_group || null,
          parent_id: rowRecord.parent_id || null,
          admission_date: rowRecord.admission_date || null,
          medical_notes: rowRecord.medical_notes || null,
          transport_route: rowRecord.transport_route || null,
          emergency_contact_name: rowRecord.emergency_contact_name || null,
          emergency_contact_phone: rowRecord.emergency_contact_phone || null,
          notes: rowRecord.notes || null,
          is_active: rowRecord.is_active ? rowRecord.is_active.toLowerCase() !== 'false' : true
        } satisfies StudentInsert);
      });

      if (records.length === 0) {
        toast.error(
          `No valid student records found. ${skipped.length} rows skipped (missing name or unresolved class). ` +
          `Required columns: full_name, and either class_id OR (grade + academic_year).`
        );
        setIsImporting(false);
        event.target.value = '';
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token ?? '';
      const response = await fetch('/api/school/mutations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
        },
        body: JSON.stringify({ table: 'students', operation: 'bulk-insert', records })
      });

      const result = (await response.json()) as { error?: string; inserted?: number };

      if (!response.ok) {
        toast.error(result.error ?? 'Unable to import students.');
        setIsImporting(false);
        event.target.value = '';
        return;
      }

      const msg = skipped.length > 0
        ? `${result.inserted ?? records.length} students imported. ${skipped.length} rows skipped (rows: ${skipped.slice(0, 5).join(', ')}${skipped.length > 5 ? '…' : ''}).`
        : `${result.inserted ?? records.length} students imported successfully.`;
      toast.success(msg);
      clearCachedGetResponses();
      void fetchStudents({ silent: true });
    } catch (err) {
      toast.error(`Failed to parse file: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }

    event.target.value = '';
    setIsImporting(false);
  };

  return (
    <div className="space-y-6">
      <section className="panel-surface bg-gradient-to-br from-white via-sky-50 to-emerald-50 p-6 lg:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <Users className="h-4 w-4" />
              Student Management
            </div>
            <h1 className="mt-4 font-heading text-4xl font-semibold tracking-tight text-slate-950">Students</h1>
            <p className="mt-3 max-w-3xl text-slate-600">
              Advanced student profiles with attendance, performance, fees, parent linkage, and intervention signals.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-brand-200 hover:text-brand-700">
              {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
              Import Excel/CSV
              <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={importStudentFile} disabled={isImporting} />
            </label>
            <button
              type="button"
              onClick={downloadImportTemplate}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-brand-200 hover:text-brand-700"
            >
              <Download className="h-4 w-4" />
              Template
            </button>
            <button
              type="button"
              onClick={exportFilteredExcel}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-brand-200 hover:text-brand-700"
            >
              <Download className="h-4 w-4" />
              Export Excel
            </button>
            <Link
              href="/students/id-cards"
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-brand-200 hover:text-brand-700"
            >
              <BadgeCheck className="h-4 w-4" />
              ID Cards
            </Link>
                        <Link
                          href="/students/quick-id-card"
                          className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-700 shadow-sm transition hover:border-blue-300 hover:bg-blue-100"
                        >
                          <Plus className="h-4 w-4" />
                          Quick Card
                        </Link>
            <Link
              href="/parents"
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-brand-200 hover:text-brand-700"
            >
              <UserPlus className="h-4 w-4" />
              Manage Parents
            </Link>
            <button
              type="button"
              onClick={openCreateForm}
              disabled={classOptions.length === 0}
              className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700"
            >
              <Plus className="h-4 w-4" />
              Add Student
            </button>
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <SummaryCard title="Total Students" value={summary?.totalStudents.toString() ?? '0'} note={`${summary?.activeStudents ?? 0} active`} tone="sky" />
          <SummaryCard title="Average Attendance" value={`${summary?.averageAttendance ?? 0}%`} note={`${summary?.highRiskStudents ?? 0} high risk`} tone="emerald" />
          <SummaryCard
            title="Average Score"
            value={summary?.averageScore !== null && summary?.averageScore !== undefined ? `${summary.averageScore}%` : 'N/A'}
            note={`${summary?.mediumRiskStudents ?? 0} medium risk`}
            tone="amber"
          />
          <SummaryCard title="Outstanding Balance" value={`NPR ${summary?.outstandingBalance.toFixed(0) ?? '0'}`} note={`${summary?.linkedParents ?? 0} linked parents`} tone="rose" />
        </div>
        {classOptions.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Create at least one class before adding students. Enrollment is class-scoped for academic-year accuracy.
          </p>
        ) : null}
      </section>

      <section className="panel-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">
            <Filter className="h-4 w-4" />
            Smart filters
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdvancedFilters((current) => !current)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              {showAdvancedFilters ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {showAdvancedFilters ? 'Hide advanced' : 'Show advanced'}
            </button>
            <button
              type="button"
              onClick={resetAllFilters}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              Reset all
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search by name, code, roll, parent, phone, or email"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 text-sm text-slate-900 outline-none transition focus:border-brand-300"
            />
          </div>

          <select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none">
            <option value="risk">Sort by risk</option>
            <option value="name">Sort by name</option>
            <option value="attendance">Sort by attendance</option>
            <option value="score">Sort by score</option>
            <option value="fees">Sort by fees</option>
          </select>

          <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-1 text-sm font-semibold text-slate-700">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`flex-1 rounded-xl px-3 py-2 transition ${viewMode === 'list' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500'}`}
            >
              Student list
            </button>
            <button
              type="button"
              onClick={() => setViewMode('classwise')}
              className={`flex-1 rounded-xl px-3 py-2 transition ${viewMode === 'classwise' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500'}`}
            >
              Class view
            </button>
          </div>

          <select value={gradeFilter} onChange={(event) => setGradeFilter(event.target.value)} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none">
            <option value="all">All grades</option>
            {gradeOptions.map((grade) => (
              <option key={grade} value={grade}>
                {grade}
              </option>
            ))}
          </select>

          <select value={classFilter} onChange={(event) => setClassFilter(event.target.value)} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none">
            <option value="all">All classes</option>
            {classOptions.map((classRow) => (
              <option key={classRow.id} value={classRow.id}>
                {`${classRow.grade}${classRow.section ? `-${classRow.section}` : ''}`}
              </option>
            ))}
          </select>

          <select value={academicYearFilter} onChange={(event) => setAcademicYearFilter(event.target.value)} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none">
            <option value="all">All academic years</option>
            {academicYearOptions.map((academicYear) => (
              <option key={academicYear} value={academicYear}>
                {academicYear}
              </option>
            ))}
          </select>
        </div>

        {showAdvancedFilters ? (
          <div className="mt-4 grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-2 xl:grid-cols-4">
            <select value={sectionFilter} onChange={(event) => setSectionFilter(event.target.value)} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none">
              <option value="all">All sections</option>
              {sectionOptions.map((section) => (
                <option key={section} value={section}>
                  {section}
                </option>
              ))}
            </select>

            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none">
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <select value={genderFilter} onChange={(event) => setGenderFilter(event.target.value)} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none">
              <option value="all">All genders</option>
              {genderOptions.map((gender) => (
                <option key={gender} value={gender}>
                  {gender.charAt(0).toUpperCase() + gender.slice(1)}
                </option>
              ))}
            </select>

            <select value={riskFilter} onChange={(event) => setRiskFilter(event.target.value as typeof riskFilter)} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none">
              <option value="all">All risk levels</option>
              <option value="high">High risk</option>
              <option value="medium">Medium risk</option>
              <option value="low">Low risk</option>
            </select>

            <select value={feeFilter} onChange={(event) => setFeeFilter(event.target.value as typeof feeFilter)} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none">
              <option value="all">All fee standing</option>
              <option value="critical">Critical balance</option>
              <option value="attention">Needs attention</option>
              <option value="clear">Clear</option>
            </select>

            <select value={parentFilter} onChange={(event) => setParentFilter(event.target.value as typeof parentFilter)} className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none">
              <option value="all">All parent linkage</option>
              <option value="linked">Parent linked</option>
              <option value="unlinked">No parent linked</option>
            </select>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-600">{filteredStudents.length} matched students</span>
          {showAdvancedFilters ? <span className="rounded-full bg-brand-50 px-3 py-1 font-semibold text-brand-700">Advanced filters enabled</span> : null}
        </div>
        <div className="mt-3">
          <button
            type="button"
            onClick={() => {
              if (classFilter === 'all' || academicYearFilter === 'all') {
                toast.error('Please select both class and academic year before loading students.');
                return;
              }

              void fetchStudents();
            }}
            disabled={isFetching || classFilter === 'all' || academicYearFilter === 'all'}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ${isFetching || classFilter === 'all' || academicYearFilter === 'all' ? 'bg-slate-200 text-slate-600' : 'bg-brand-600 text-white'}`}>
            {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Load students'}
          </button>
        </div>
      </section>

      {viewMode === 'classwise' ? (
        <section className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-soft">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Class-wise view</p>
              <h2 className="mt-2 font-heading text-2xl font-semibold text-slate-950">Grouped student management</h2>
            </div>
            <div className="rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">{classGroups.length} classes</div>
          </div>

          <div className="mt-6 grid gap-4 xl:grid-cols-2">
            {classGroups.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center text-sm text-slate-500 xl:col-span-2">
                No students match the selected filters.
              </div>
            ) : (
              classGroups.map((group) => (
                <div key={group.classLabel} className="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="font-heading text-xl font-semibold text-slate-950">{group.classLabel}</h3>
                      <p className="text-sm text-slate-500">
                        {group.students.length} students · {group.attendanceRate}% attendance ·{' '}
                        {group.averageScore !== null ? `${group.averageScore}% score` : 'No score data'}
                      </p>
                    </div>
                    <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700">
                      {group.highRiskCount} high risk
                    </span>
                  </div>

                  <div className="mt-4 space-y-3">
                    {group.students.slice(0, 5).map((student) => (
                      <div key={student.id} className="flex items-center justify-between rounded-2xl border border-white bg-white px-4 py-3 shadow-sm">
                        <div>
                          <Link href={`/students/${student.id}`} className="font-semibold text-slate-900 transition hover:text-brand-700">
                            {student.full_name}
                          </Link>
                          <p className="text-xs text-slate-500">
                            {student.student_code ?? student.roll_no ?? 'No code'} · {student.parentName ?? 'No parent linked'}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${
                            student.riskLevel === 'high'
                              ? 'bg-rose-50 text-rose-700'
                              : student.riskLevel === 'medium'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {student.riskLevel}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      ) : null}

      <section className="panel-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Student</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Class</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Attendance</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Average Score</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Fees</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Parent</th>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Risk</th>
                <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200">
              {isFetching ? (
                <>
                  {[...Array(8)].map((_, i) => (
                    <tr key={i} className="bg-white">
                      <td className="px-5 py-4">
                        <div className="skeleton h-4 w-32 mb-1" />
                        <div className="skeleton h-3 w-24" />
                      </td>
                      <td className="px-5 py-4"><div className="skeleton h-4 w-20" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-4 w-14" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-4 w-14" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-4 w-20" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-6 w-16 rounded-full" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-6 w-16 rounded-full" /></td>
                      <td className="px-5 py-4"><div className="skeleton h-8 w-16 rounded-full ml-auto" /></td>
                    </tr>
                  ))}
                </>
              ) : pagedStudents.length === 0 ? (
                <tr>
                  <td className="px-5 py-10 text-center text-sm text-slate-500" colSpan={8}>
                    No students match the selected filters.
                  </td>
                </tr>
              ) : (
                pagedStudents.map((student) => (
                  <tr key={student.id} className="bg-white">
                    <td className="px-5 py-4">
                      <Link href={`/students/${student.id}`} className="font-semibold text-slate-900 transition hover:text-brand-700">
                        {student.full_name}
                      </Link>
                      <p className="mt-1 text-xs text-slate-500">
                        {student.student_code ?? 'No code'} · {student.roll_no ?? 'No roll'} ·{' '}
                        {student.is_active ? 'Active' : 'Inactive'}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-600">{student.classLabel}</td>
                    <td className="px-5 py-4 text-sm text-slate-600">
                      {student.attendanceTotal > 0 ? `${student.attendanceRate}%` : 'No records'}
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-600">
                      {student.averageScore !== null ? `${student.averageScore}%` : 'No records'}
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-600">
                      {student.outstandingBalance > 0 ? `NPR ${student.outstandingBalance.toFixed(0)}` : 'Clear'}
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-600">{student.parentName ?? 'Unlinked'}</td>
                    <td className="px-5 py-4 text-sm">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          student.riskLevel === 'high'
                            ? 'bg-rose-50 text-rose-700'
                            : student.riskLevel === 'medium'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {student.riskLevel}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openEditForm(student)}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-brand-200 hover:text-brand-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteStudent(student)}
                          className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-4 text-sm text-slate-600">
          <p>
            Showing {pagedStudents.length} of {filteredStudents.length} students
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page === 1}
              className="rounded-full border border-slate-200 px-4 py-2 font-semibold text-slate-700 transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <span>
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              disabled={page === totalPages}
              className="rounded-full border border-slate-200 px-4 py-2 font-semibold text-slate-700 transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {formOpen ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/50 p-4">
          <div className="mx-auto w-full max-w-5xl rounded-[2rem] border border-slate-200 bg-white p-6 shadow-soft lg:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-heading text-3xl font-semibold text-slate-950">
                  {editingStudent ? 'Edit Student' : 'Add Student'}
                </h2>
                <p className="mt-2 text-sm text-slate-500">Capture academic, contact, health, transport, and guardian information in one place.</p>
              </div>
              <button type="button" onClick={closeForm} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
                Close
              </button>
            </div>

            <form onSubmit={onSubmit} className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <Field label="Student Photo" className="md:col-span-2 xl:col-span-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="h-16 w-16 overflow-hidden rounded-full border border-slate-200 bg-slate-100">
                    {avatarUrl ? (
                      <div className="h-full w-full bg-cover bg-center" style={{ backgroundImage: `url('${avatarUrl}')` }} />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-slate-400">No photo</div>
                    )}
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700">
                    {avatarUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
                    {avatarUploading ? 'Uploading...' : 'Upload photo'}
                    <input type="file" accept="image/*" className="hidden" onChange={uploadAvatar} disabled={avatarUploading} />
                  </label>

                  {avatarUrl ? (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl(null)}
                      className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700"
                    >
                      <X className="h-3.5 w-3.5" /> Remove
                    </button>
                  ) : null}
                </div>
              </Field>

              <Field label="Full Name" error={errors.fullName?.message}>
                <input className="input-base" {...register('fullName')} />
              </Field>
              <Field label="Student Code" error={errors.studentCode?.message}>
                <input className="input-base" placeholder="STU-2026-001" {...register('studentCode')} />
              </Field>
              <Field label="Roll No" error={errors.rollNo?.message}>
                <input className="input-base" {...register('rollNo')} />
              </Field>
              <Field label="Class" error={errors.classId?.message}>
                <select className="input-base" {...register('classId')}>
                  <option value="">Select class</option>
                  {classOptions.map((classRow) => (
                    <option key={classRow.id} value={classRow.id}>
                      {`${classRow.grade}${classRow.section ? `-${classRow.section}` : ''}`}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Academic Year">
                <select className="input-base" disabled value={classOptions.find((classRow) => classRow.id === watchClassId)?.academic_year ?? ''}>
                  <option value="">Automatically selected from class</option>
                  {academicYearOptions.map((academicYear) => (
                    <option key={academicYear} value={academicYear}>
                      {academicYear}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Gender" error={errors.gender?.message}>
                <select className="input-base" {...register('gender')}>
                  <option value="">Select gender</option>
                  {genderOptions.map((gender) => (
                    <option key={gender} value={gender}>
                      {gender.charAt(0).toUpperCase() + gender.slice(1)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Date of Birth" error={errors.dob?.message}>
                <input type="date" className="input-base" {...register('dob')} />
              </Field>
              <Field label="Admission Date" error={errors.admissionDate?.message}>
                <input type="date" className="input-base" {...register('admissionDate')} />
              </Field>
              <Field label="Blood Group" error={errors.bloodGroup?.message}>
                <input className="input-base" placeholder="O+" {...register('bloodGroup')} />
              </Field>
              <Field label="Email" error={errors.email?.message}>
                <input type="email" className="input-base" {...register('email')} />
              </Field>
              <Field label="Phone" error={errors.phone?.message}>
                <input className="input-base" {...register('phone')} />
              </Field>
              <Field label="Transport Route" error={errors.transportRoute?.message}>
                <input className="input-base" placeholder="Route A" {...register('transportRoute')} />
              </Field>
              <Field label="Parent / Guardian" error={errors.parentId?.message}>
                <div className="space-y-3">
                  <div className="flex rounded-2xl border border-slate-200 bg-white p-1 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setParentMode('existing')}
                      className={`flex-1 rounded-xl px-3 py-2 ${parentMode === 'existing' ? 'bg-brand-50 text-brand-700' : 'text-slate-600'}`}
                    >
                      Link existing parent
                    </button>
                    <button
                      type="button"
                      onClick={() => setParentMode('create')}
                      className={`flex-1 rounded-xl px-3 py-2 ${parentMode === 'create' ? 'bg-brand-50 text-brand-700' : 'text-slate-600'}`}
                    >
                      Create and link parent
                    </button>
                  </div>

                  {parentMode === 'existing' ? (
                    <select className="input-base" {...register('parentId')}>
                      <option value="">No linked parent</option>
                      {parents.map((parent) => (
                        <option key={parent.id} value={parent.id}>
                          {parent.full_name ?? 'Unnamed parent'} {parent.phone ? `(${parent.phone})` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      <input className="input-base" placeholder="Parent full name" value={newParentName} onChange={(event) => setNewParentName(event.target.value)} />
                      <input className="input-base" placeholder="Parent phone (optional)" value={newParentPhone} onChange={(event) => setNewParentPhone(event.target.value)} />
                      <input type="email" className="input-base md:col-span-2" placeholder="Parent email" value={newParentEmail} onChange={(event) => setNewParentEmail(event.target.value)} />
                      <input type="password" className="input-base md:col-span-2" placeholder="Set temporary password (min 8 chars)" value={newParentPassword} onChange={(event) => setNewParentPassword(event.target.value)} />
                    </div>
                  )}
                </div>
              </Field>
              <Field label="Emergency Contact Name" error={errors.emergencyContactName?.message}>
                <input className="input-base" {...register('emergencyContactName')} />
              </Field>
              <Field label="Emergency Contact Phone" error={errors.emergencyContactPhone?.message}>
                <input className="input-base" {...register('emergencyContactPhone')} />
              </Field>
              <Field label="Address" error={errors.address?.message} className="md:col-span-2 xl:col-span-3">
                <textarea className="input-base min-h-24" {...register('address')} />
              </Field>
              <Field label="Medical Notes" error={errors.medicalNotes?.message} className="md:col-span-2 xl:col-span-3">
                <textarea className="input-base min-h-24" {...register('medicalNotes')} />
              </Field>
              <Field label="Internal Notes" error={errors.notes?.message} className="md:col-span-2 xl:col-span-3">
                <textarea className="input-base min-h-24" {...register('notes')} />
              </Field>
              <label className="inline-flex items-center gap-3 text-sm font-semibold text-slate-700 md:col-span-2 xl:col-span-3">
                <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" {...register('isActive')} />
                Student is active
              </label>

              <div className="flex items-center justify-end gap-3 md:col-span-2 xl:col-span-3">
                <button type="button" onClick={closeForm} className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">
                  Cancel
                </button>
                <button type="submit" disabled={isSaving} className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white">
                  {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  {editingStudent ? 'Save Student' : 'Create Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SummaryCard({
  title,
  value,
  note,
  tone = 'sky'
}: {
  title: string;
  value: string;
  note: string;
  tone?: 'sky' | 'emerald' | 'amber' | 'rose';
}) {
  const toneClass =
    tone === 'emerald'
      ? 'from-emerald-50 to-emerald-100/70 border-emerald-200/70'
      : tone === 'amber'
        ? 'from-amber-50 to-amber-100/70 border-amber-200/70'
        : tone === 'rose'
          ? 'from-rose-50 to-rose-100/70 border-rose-200/70'
          : 'from-sky-50 to-blue-100/70 border-sky-200/70';

  return (
    <div className={`rounded-[1.5rem] border bg-gradient-to-br p-5 ${toneClass}`}>
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">{title}</p>
      <p className="mt-3 font-heading text-3xl font-semibold text-slate-950">{value}</p>
      <p className="mt-2 text-sm text-slate-600">{note}</p>
    </div>
  );
}

function Field({
  label,
  error,
  className,
  children
}: {
  label: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={className}>
      <span className="mb-2 block text-sm font-semibold text-slate-700">{label}</span>
      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-brand-300">{children}</div>
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
    </label>
  );
}
