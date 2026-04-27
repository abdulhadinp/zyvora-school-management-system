import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { requireSchoolRoles } from '@/lib/school/auth';
import { invalidateInsightCache } from '@/lib/school/insightCache';
import type { Database } from '@/types/database.types';

const tableNameSchema = z.enum([
  'students',
  'teachers',
  'classes',
  'subjects',
  'attendance',
  'exams',
  'results',
  'timetable',
  'fees',
  'notices'
]);

const operationSchema = z.enum(['insert', 'bulk-insert', 'update', 'delete']);

const payloadSchema = z.object({
  table: tableNameSchema,
  operation: operationSchema,
  recordId: z.string().uuid().optional(),
  record: z.record(z.any()).optional(),
  records: z.array(z.record(z.any())).optional()
});

type TableName = z.infer<typeof tableNameSchema>;
type ClassRow = Database['public']['Tables']['classes']['Row'];
type MutationsAdmin = SupabaseClient<Database>;

function normalizeGradeValue(value: unknown) {
  if (typeof value !== 'string') {
    return null;
  }

  const grade = value.trim();
  return grade.length > 0 ? grade : null;
}

function toAllowedGradeSet(grades: string[] | null | undefined) {
  return new Set((grades ?? []).map((grade) => grade.trim().toLowerCase()).filter(Boolean));
}

function gradeAllowed(grade: string | null, allowedGrades: Set<string>) {
  if (!grade || allowedGrades.size === 0) {
    return true;
  }

  return allowedGrades.has(grade.trim().toLowerCase());
}

function gradeErrorMessage(grade: string, offeredGrades: string[]) {
  const offeredText = offeredGrades.length > 0 ? offeredGrades.join(', ') : 'none configured';
  return `Grade \"${grade}\" is not in this school's Grades Offered. Allowed grades: ${offeredText}.`;
}

async function getSchoolGradesOffered(admin: MutationsAdmin, schoolId: string) {
  const { data, error } = await admin
    .from('schools')
    .select('grades_offered')
    .eq('id', schoolId)
    .maybeSingle<Pick<Database['public']['Tables']['schools']['Row'], 'grades_offered'>>();

  if (error || !data) {
    return { error: error?.message ?? 'Unable to resolve school grades.' } as const;
  }

  const grades = (data.grades_offered ?? []).map((grade) => grade.trim()).filter(Boolean);
  return { grades, allowedSet: toAllowedGradeSet(grades) } as const;
}

function normalizeSchoolRecord(record: Record<string, unknown>, schoolId: string) {
  return {
    ...record,
    school_id: schoolId
  };
}

function normalizeToken(value: string | null | undefined, fallback: string) {
  const normalized = (value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  return normalized || fallback;
}

function buildYearToken(academicYear: string | null | undefined) {
  const yearText = (academicYear ?? '').trim();
  const parts = yearText.match(/\d{2,4}/g) ?? [];

  if (parts.length >= 2) {
    const left = parts[0]!.slice(-2);
    const right = parts[1]!.slice(-2);
    return `${left}${right}`;
  }

  if (parts.length === 1) {
    const value = parts[0]!;
    return value.length >= 2 ? value.slice(-2) : value.padStart(2, '0');
  }

  return new Date().getFullYear().toString().slice(-2);
}

function nextSequenceFromCodes(codes: Array<string | null>, prefix: string) {
  let maxSequence = 0;

  for (const code of codes) {
    if (!code || !code.startsWith(prefix)) {
      continue;
    }

    const suffix = code.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);

    if (Number.isFinite(parsed) && parsed > maxSequence) {
      maxSequence = parsed;
    }
  }

  return maxSequence + 1;
}

async function generateStudentCode(
  admin: MutationsAdmin,
  schoolId: string,
  context: { academicYear: string | null; grade: string; section: string | null }
) {
  const yearToken = buildYearToken(context.academicYear);
  const gradeToken = normalizeToken(context.grade, 'G');
  const sectionToken = context.section ? `-${normalizeToken(context.section, 'X')}` : '';
  const prefix = `STD-${yearToken}-${gradeToken}${sectionToken}-`;

  const { data, error } = await admin
    .from('students')
    .select('student_code')
    .eq('school_id', schoolId)
    .ilike('student_code', `${prefix}%`)
    .limit(5000);

  if (error) {
    throw new Error(error.message);
  }

  const sequence = nextSequenceFromCodes(((data as { student_code: string }[]) ?? []).map((row) => row.student_code), prefix);
  return `${prefix}${String(sequence).padStart(4, '0')}`;
}

async function generateTeacherCode(
  admin: MutationsAdmin,
  schoolId: string,
  context: { joiningDate: string | null }
) {
  const joinYear = context.joiningDate?.slice(0, 4) ?? '';
  const yearToken = buildYearToken(joinYear || null);
  const prefix = `TCH-${yearToken}-`;

  const { data, error } = await admin
    .from('teachers')
    .select('employee_id')
    .eq('school_id', schoolId)
    .ilike('employee_id', `${prefix}%`)
    .limit(5000);

  if (error) {
    throw new Error(error.message);
  }

  const sequence = nextSequenceFromCodes(((data as { employee_id: string }[]) ?? []).map((row) => row.employee_id), prefix);
  return `${prefix}${String(sequence).padStart(4, '0')}`;
}

async function resolveClassContext(
  admin: MutationsAdmin,
  schoolId: string,
  classId: string
) {
  const { data, error } = await admin
    .from('classes')
    .select('id, grade, section, academic_year, school_id')
    .eq('id', classId)
    .eq('school_id', schoolId)
    .maybeSingle();

  if (error || !data) {
    return { error: error?.message ?? 'Class not found for this school.' } as const;
  }

  return { row: data as Pick<ClassRow, 'id' | 'grade' | 'section' | 'academic_year'> } as const;
}

async function normalizeStudentRecord(
  admin: MutationsAdmin,
  schoolId: string,
  record: Record<string, unknown>,
  schoolGradeContext: { grades: string[]; allowedSet: Set<string> }
) {
  const classId = typeof record.class_id === 'string' ? record.class_id : '';

  if (!classId) {
    return { error: 'class_id is required for student records.' } as const;
  }

  const classContext = await resolveClassContext(admin, schoolId, classId);

  if ('error' in classContext) {
    return classContext;
  }

  if (!gradeAllowed(classContext.row.grade, schoolGradeContext.allowedSet)) {
    return { error: gradeErrorMessage(classContext.row.grade, schoolGradeContext.grades) } as const;
  }

  const providedCode =
    typeof record.student_code === 'string' && record.student_code.trim().length > 0
      ? record.student_code.trim().toUpperCase()
      : null;
  const studentCode =
    providedCode ??
    (await generateStudentCode(admin, schoolId, {
      academicYear: classContext.row.academic_year,
      grade: classContext.row.grade,
      section: classContext.row.section
    }));

  return {
    record: {
      ...record,
      school_id: schoolId,
      class_id: classContext.row.id,
      grade: classContext.row.grade,
      section: classContext.row.section,
      academic_year: classContext.row.academic_year,
      student_code: studentCode
    }
  } as const;
}

function normalizeClassRecord(
  schoolId: string,
  record: Record<string, unknown>,
  schoolGradeContext: { grades: string[]; allowedSet: Set<string> }
) {
  const grade = normalizeGradeValue(record.grade);

  if (!grade) {
    return { error: 'grade is required for class records.' } as const;
  }

  if (!gradeAllowed(grade, schoolGradeContext.allowedSet)) {
    return { error: gradeErrorMessage(grade, schoolGradeContext.grades) } as const;
  }

  return {
    record: {
      ...record,
      school_id: schoolId,
      grade
    }
  } as const;
}

function normalizeSubjectRecord(
  schoolId: string,
  record: Record<string, unknown>,
  schoolGradeContext: { grades: string[]; allowedSet: Set<string> }
) {
  const grade = normalizeGradeValue(record.grade);

  if (grade && !gradeAllowed(grade, schoolGradeContext.allowedSet)) {
    return { error: gradeErrorMessage(grade, schoolGradeContext.grades) } as const;
  }

  return {
    record: {
      ...record,
      school_id: schoolId,
      grade
    }
  } as const;
}

function normalizeExamRecord(
  schoolId: string,
  record: Record<string, unknown>,
  schoolGradeContext: { grades: string[]; allowedSet: Set<string> }
) {
  const grade = normalizeGradeValue(record.grade);

  if (grade && !gradeAllowed(grade, schoolGradeContext.allowedSet)) {
    return { error: gradeErrorMessage(grade, schoolGradeContext.grades) } as const;
  }

  return {
    record: {
      ...record,
      school_id: schoolId,
      grade
    }
  } as const;
}

async function normalizeRecordByTable(
  admin: MutationsAdmin,
  schoolId: string,
  table: TableName,
  sourceRecord: Record<string, unknown>,
  schoolGradeContext: { grades: string[]; allowedSet: Set<string> }
) {
  if (table === 'students') {
    return normalizeStudentRecord(admin, schoolId, sourceRecord, schoolGradeContext);
  }

  if (table === 'teachers') {
    return normalizeTeacherRecord(admin, schoolId, sourceRecord);
  }

  if (table === 'classes') {
    return normalizeClassRecord(schoolId, sourceRecord, schoolGradeContext);
  }

  if (table === 'subjects') {
    return normalizeSubjectRecord(schoolId, sourceRecord, schoolGradeContext);
  }

  if (table === 'exams') {
    return normalizeExamRecord(schoolId, sourceRecord, schoolGradeContext);
  }

  return { record: normalizeSchoolRecord(sourceRecord, schoolId) } as const;
}

async function normalizeTeacherRecord(
  admin: MutationsAdmin,
  schoolId: string,
  record: Record<string, unknown>
) {
  const providedCode =
    typeof record.employee_id === 'string' && record.employee_id.trim().length > 0
      ? record.employee_id.trim().toUpperCase()
      : null;
  const joiningDate = typeof record.joining_date === 'string' && record.joining_date ? record.joining_date : null;
  const employeeId = providedCode ?? (await generateTeacherCode(admin, schoolId, { joiningDate }));

  return {
    record: {
      ...record,
      school_id: schoolId,
      employee_id: employeeId
    }
  } as const;
}

export async function POST(request: Request) {
  try {
    const guard = await requireSchoolRoles(request);

    if ('error' in guard) {
      return guard.error;
    }

    const parsed = payloadSchema.safeParse(await request.json());

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { admin, schoolId } = guard;
    const { table, operation, recordId, record, records } = parsed.data;
    const schoolGradeContext = await getSchoolGradesOffered(admin, schoolId);

    if ('error' in schoolGradeContext) {
      return NextResponse.json({ error: schoolGradeContext.error }, { status: 400 });
    }

    if (operation === 'insert') {
      const sourceRecord = record ?? {};
      const insertPayload = await normalizeRecordByTable(admin, schoolId, table, sourceRecord, schoolGradeContext);

      if ('error' in insertPayload) {
        return NextResponse.json({ error: insertPayload.error }, { status: 400 });
      }

      const { data: insertedRow, error } = await admin
        .from(table)
        .insert((insertPayload as { record: Record<string, unknown> }).record as never)
        .select('id')
        .maybeSingle<{ id: string }>();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      invalidateInsightCache(schoolId);
      return NextResponse.json({ ok: true, insertedId: insertedRow?.id ?? null });
    }

    if (operation === 'bulk-insert') {
      const inputBatch = records ?? [];

      if (inputBatch.length === 0) {
        return NextResponse.json({ error: 'records are required for bulk-insert' }, { status: 400 });
      }

      const batch: Record<string, unknown>[] = [];

      if (table === 'students') {
        for (const row of inputBatch) {
          const normalized = await normalizeRecordByTable(admin, schoolId, table, row, schoolGradeContext);
          if ('error' in normalized) {
            return NextResponse.json({ error: normalized.error }, { status: 400 });
          }
          batch.push((normalized as { record: Record<string, unknown> }).record);
        }
      } else if (table === 'teachers') {
        for (const row of inputBatch) {
          const normalized = await normalizeRecordByTable(admin, schoolId, table, row, schoolGradeContext);
          if ('error' in normalized) {
            return NextResponse.json({ error: normalized.error }, { status: 400 });
          }
          batch.push((normalized as { record: Record<string, unknown> }).record);
        }
      } else if (table === 'classes' || table === 'subjects' || table === 'exams') {
        for (const row of inputBatch) {
          const normalized = await normalizeRecordByTable(admin, schoolId, table, row, schoolGradeContext);
          if ('error' in normalized) {
            return NextResponse.json({ error: normalized.error }, { status: 400 });
          }
          batch.push((normalized as { record: Record<string, unknown> }).record);
        }
      } else {
        for (const row of inputBatch) {
          batch.push(normalizeSchoolRecord(row, schoolId));
        }
      }

      const { error } = await admin.from(table as TableName).insert(batch as never);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      invalidateInsightCache(schoolId);
      return NextResponse.json({ ok: true, inserted: batch.length });
    }

    if (operation === 'update') {
      if (!recordId) {
        return NextResponse.json({ error: 'recordId is required for update' }, { status: 400 });
      }

      const sourceRecord = record ?? {};
      const updatePayload = await normalizeRecordByTable(admin, schoolId, table, sourceRecord, schoolGradeContext);

      if ('error' in updatePayload) {
        return NextResponse.json({ error: updatePayload.error }, { status: 400 });
      }

      const { error } = await admin
        .from(table)
        .update((updatePayload as { record: Record<string, unknown> }).record as never)
        .eq('id', recordId)
        .eq('school_id', schoolId);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      invalidateInsightCache(schoolId);
      return NextResponse.json({ ok: true });
    }

    if (!recordId) {
      return NextResponse.json({ error: 'recordId is required for delete' }, { status: 400 });
    }

    const { error } = await admin.from(table).delete().eq('id', recordId).eq('school_id', schoolId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    invalidateInsightCache(schoolId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    console.error('API Error in mutations route:', error.message, error.stack);
    return NextResponse.json(
      { error: 'Internal server error', details: error.message },
      { status: 500 }
    );
  }
}
