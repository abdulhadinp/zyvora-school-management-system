import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/types/database.types';

type UserRow = Database['public']['Tables']['users']['Row'];
type SchoolRow = Database['public']['Tables']['schools']['Row'];
type ClassRow = Database['public']['Tables']['classes']['Row'];
type UserRole = Database['public']['Enums']['user_role'];

const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('promote-class'),
    classId: z.string().uuid(),
    targetAcademicYear: z.string().optional(),
    notifyRoles: z.array(z.enum(['school_admin', 'teacher', 'parent', 'student'])).optional()
  }),
  z.object({
    action: z.literal('promote-academic-year'),
    sourceAcademicYear: z.string().min(3),
    targetAcademicYear: z.string().min(3),
    notifyRoles: z.array(z.enum(['school_admin', 'teacher', 'parent', 'student'])).optional(),
    notes: z.string().max(1000).optional()
  })
]);

async function requireSchoolAdmin(request: Request) {
  const authHeader = request.headers.get('authorization') ?? '';
  const accessToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7) : '';

  if (!accessToken) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  const admin = createAdminClient();
  const { data: authData } = await admin.auth.getUser(accessToken);
  const user = authData.user;

  if (!user) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  const { data: profile } = await admin
    .from('users')
    .select('id, role, school_id')
    .eq('id', user.id)
    .maybeSingle<UserRow>();

  if (!profile || (profile.role !== 'school_admin' && profile.role !== 'super_admin')) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }

  if (!profile.school_id) {
    return { error: NextResponse.json({ error: 'No school linked to account' }, { status: 400 }) };
  }

  return { admin, profile };
}

function getNextGrade(grades: string[] | null | undefined, currentGrade: string) {
  const cleanedGrades = (grades ?? []).map((grade) => grade.trim()).filter(Boolean);
  const currentIndex = cleanedGrades.indexOf(currentGrade);

  if (currentIndex >= 0 && currentIndex < cleanedGrades.length - 1) {
    return cleanedGrades[currentIndex + 1];
  }

  const numericGrade = Number(currentGrade);
  if (Number.isFinite(numericGrade)) {
    return String(numericGrade + 1);
  }

  return null;
}

function getNextAcademicYear(academicYear: string) {
  const parsed = Number(academicYear);
  if (Number.isFinite(parsed)) {
    return String(parsed + 1);
  }

  const match = academicYear.match(/(\d{2,4})/);
  if (!match) {
    return `${academicYear} + 1`;
  }

  const next = String(Number(match[1]) + 1);
  return academicYear.replace(match[1], next);
}

async function tryInsertAudit(
  admin: ReturnType<typeof createAdminClient>,
  payload: {
    schoolId: string;
    userId: string;
    action: string;
    tableName: string;
    recordId?: string;
    newValues: Record<string, unknown>;
    request: Request;
  }
) {
  const { schoolId, userId, action, tableName, recordId, newValues, request } = payload;
  const { error } = await admin.from('audit_logs' as never).insert({
    school_id: schoolId,
    user_id: userId,
    action,
    table_name: tableName,
    record_id: recordId ?? null,
    new_values: newValues,
    ip_address: request.headers.get('x-forwarded-for') ?? null,
    user_agent: request.headers.get('user-agent') ?? null
  } as never);

  if (error && !error.message.toLowerCase().includes('does not exist')) {
    console.warn('Audit log insert warning:', error.message);
  }
}

async function resolveRoleRecipients(
  admin: ReturnType<typeof createAdminClient>,
  schoolId: string,
  roles: UserRole[]
) {
  if (roles.length === 0) {
    return [] as string[];
  }

  const { data, error } = await admin
    .from('users')
    .select('id')
    .eq('school_id', schoolId)
    .in('role', roles);

  if (error) {
    return [] as string[];
  }

  return ((data as { id: string }[]) ?? []).map((row) => row.id);
}

async function sendNotifications(
  admin: ReturnType<typeof createAdminClient>,
  payload: {
    schoolId: string;
    recipientIds: string[];
    title: string;
    message: string;
    type: string;
    relatedId?: string;
  }
) {
  const { schoolId, recipientIds, title, message, type, relatedId } = payload;
  const uniqueRecipients = Array.from(new Set(recipientIds.filter(Boolean)));

  if (uniqueRecipients.length === 0) {
    return;
  }

  const rows = uniqueRecipients.map((recipientId) => ({
    school_id: schoolId,
    recipient_id: recipientId,
    title,
    message,
    type,
    related_id: relatedId ?? null
  }));

  const { error } = await admin.from('notifications' as never).insert(rows as never);

  if (error && !error.message.toLowerCase().includes('does not exist')) {
    console.warn('Notification insert warning:', error.message);
  }
}

export async function POST(request: Request) {
  try {
    const guard = await requireSchoolAdmin(request);
    if ('error' in guard) {
      return guard.error;
    }

    const body = await request.json();
    const parsed = actionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { admin, profile } = guard;
    const schoolId = profile.school_id!;
    const notifyRoleDefaults: UserRole[] = ['school_admin', 'teacher', 'parent', 'student'];

    if (parsed.data.action === 'promote-class') {
      const { classId, targetAcademicYear } = parsed.data;
      const notifyRoles = parsed.data.notifyRoles ?? notifyRoleDefaults;

      const [{ data: classRow, error: classError }, { data: schoolRow, error: schoolError }] = await Promise.all([
        admin.from('classes').select('id, school_id, grade, section, academic_year, class_teacher_id, class_capacity, warning_threshold_percent, created_at').eq('id', classId).eq('school_id', schoolId).maybeSingle<ClassRow>(),
        admin.from('schools').select('grades_offered').eq('id', schoolId).maybeSingle<SchoolRow>()
      ]);

      if (classError || !classRow) {
        return NextResponse.json({ error: classError?.message ?? 'Class not found' }, { status: 404 });
      }

      if (schoolError) {
        return NextResponse.json({ error: schoolError.message }, { status: 400 });
      }

      const nextGrade = getNextGrade(schoolRow?.grades_offered, classRow.grade);
      if (!nextGrade) {
        return NextResponse.json({ error: 'No next grade is available for this class.' }, { status: 400 });
      }

      const nextAcademicYear = targetAcademicYear?.trim() || getNextAcademicYear(classRow.academic_year);

      const { data: nextClass, error: classInsertError } = await admin
        .from('classes')
        .upsert(
          {
            school_id: schoolId,
            grade: nextGrade,
            section: classRow.section,
            academic_year: nextAcademicYear,
            class_teacher_id: classRow.class_teacher_id ?? null,
            class_capacity: classRow.class_capacity,
            warning_threshold_percent: classRow.warning_threshold_percent
          } as never,
          { onConflict: 'school_id,grade,section,academic_year' }
        )
        .select('id')
        .single();

      if (classInsertError || !nextClass) {
        return NextResponse.json({ error: classInsertError?.message ?? 'Unable to prepare next class.' }, { status: 400 });
      }

      const studentUpdate = admin
        .from('students')
        .update(
          {
            class_id: (nextClass as { id: string }).id,
            grade: nextGrade,
            section: classRow.section,
            academic_year: nextAcademicYear
          } as never
        )
        .eq('school_id', schoolId)
        .eq('class_id', classId);

      const { data: promotedStudents, error: studentError } = await studentUpdate.select('id, parent_id');

      if (studentError) {
        return NextResponse.json({ error: studentError.message }, { status: 400 });
      }

      await tryInsertAudit(admin, {
        schoolId,
        userId: profile.id,
        action: 'PROMOTE_CLASS',
        tableName: 'classes',
        recordId: classRow.id,
        newValues: {
          from_class_id: classRow.id,
          to_class_id: (nextClass as { id: string }).id,
          from_grade: classRow.grade,
          to_grade: nextGrade,
          from_academic_year: classRow.academic_year,
          to_academic_year: nextAcademicYear,
          promoted_count: promotedStudents?.length ?? 0
        },
        request
      });

      const roleRecipients = await resolveRoleRecipients(admin, schoolId, notifyRoles);
      const parentRecipients = Array.from(new Set(((promotedStudents as { parent_id: string | null }[]) ?? []).map((row) => row.parent_id).filter(Boolean))) as string[];
      await sendNotifications(admin, {
        schoolId,
        recipientIds: [...roleRecipients, ...parentRecipients],
        title: `Class ${classRow.grade}${classRow.section ? `-${classRow.section}` : ''} promoted`,
        message: `Promoted ${(promotedStudents ?? []).length} students to grade ${nextGrade} for ${nextAcademicYear}.`,
        type: 'academic-year-rollover',
        relatedId: (nextClass as { id: string }).id
      });

      return NextResponse.json({
        ok: true,
        promotedCount: promotedStudents?.length ?? 0,
        nextGrade,
        nextAcademicYear
      });
    }

    const { sourceAcademicYear, targetAcademicYear, notifyRoles, notes } = parsed.data;
    const rolesToNotify = notifyRoles ?? notifyRoleDefaults;

    if (sourceAcademicYear === targetAcademicYear) {
      return NextResponse.json({ error: 'Source and target academic year must be different.' }, { status: 400 });
    }

    const [{ data: classesInYear, error: classYearError }, { data: schoolRow, error: schoolError }] = await Promise.all([
      admin
        .from('classes')
        .select('id, school_id, grade, section, academic_year, class_teacher_id, class_capacity, warning_threshold_percent, created_at')
        .eq('school_id', schoolId)
        .eq('academic_year', sourceAcademicYear)
        .order('grade', { ascending: true }),
      admin.from('schools').select('grades_offered').eq('id', schoolId).maybeSingle<SchoolRow>()
    ]);

    if (classYearError) {
      return NextResponse.json({ error: classYearError.message }, { status: 400 });
    }

    if (schoolError) {
      return NextResponse.json({ error: schoolError.message }, { status: 400 });
    }

    const classRows = (classesInYear ?? []) as ClassRow[];
    if (classRows.length === 0) {
      return NextResponse.json({ error: `No classes found for ${sourceAcademicYear}.` }, { status: 404 });
    }

    let promotedClassesCount = 0;
    let promotedStudentsCount = 0;
    const skipped: string[] = [];
    const promotedStudentParentIds: string[] = [];

    for (const classRow of classRows) {
      const nextGrade = getNextGrade(schoolRow?.grades_offered, classRow.grade);
      if (!nextGrade) {
        skipped.push(`${classRow.grade}${classRow.section ? `-${classRow.section}` : ''}`);
        continue;
      }

      const { data: nextClass, error: nextClassError } = await admin
        .from('classes')
        .upsert(
          {
            school_id: schoolId,
            grade: nextGrade,
            section: classRow.section,
            academic_year: targetAcademicYear,
            class_teacher_id: classRow.class_teacher_id ?? null,
            class_capacity: classRow.class_capacity,
            warning_threshold_percent: classRow.warning_threshold_percent
          } as never,
          { onConflict: 'school_id,grade,section,academic_year' }
        )
        .select('id')
        .single();

      if (nextClassError || !nextClass) {
        return NextResponse.json({ error: nextClassError?.message ?? 'Unable to create promoted class.' }, { status: 400 });
      }

      const { data: promotedStudents, error: promotedStudentError } = await admin
        .from('students')
        .update(
          {
            class_id: (nextClass as { id: string }).id,
            grade: nextGrade,
            section: classRow.section,
            academic_year: targetAcademicYear
          } as never
        )
        .eq('school_id', schoolId)
        .eq('class_id', classRow.id)
        .select('id, parent_id');

      if (promotedStudentError) {
        return NextResponse.json({ error: promotedStudentError.message }, { status: 400 });
      }

      promotedClassesCount += 1;
      promotedStudentsCount += promotedStudents?.length ?? 0;
      for (const row of (promotedStudents as { parent_id: string | null }[]) ?? []) {
        if (row.parent_id) {
          promotedStudentParentIds.push(row.parent_id);
        }
      }
    }

    const { data: rolloverRow, error: rolloverError } = await admin
      .from('academic_year_rollovers' as never)
      .insert({
        school_id: schoolId,
        source_academic_year: sourceAcademicYear,
        target_academic_year: targetAcademicYear,
        initiated_by: profile.id,
        promoted_classes_count: promotedClassesCount,
        promoted_students_count: promotedStudentsCount,
        skipped_classes_count: skipped.length,
        notes: notes ?? null,
        metadata: { skipped_classes: skipped }
      } as never)
      .select('id')
      .maybeSingle();

    if (rolloverError) {
      return NextResponse.json({ error: rolloverError.message }, { status: 400 });
    }

    await tryInsertAudit(admin, {
      schoolId,
      userId: profile.id,
      action: 'PROMOTE_ACADEMIC_YEAR',
      tableName: 'academic_year_rollovers',
      recordId: (rolloverRow as unknown as { id: string })?.id,
      newValues: {
        source_academic_year: sourceAcademicYear,
        target_academic_year: targetAcademicYear,
        promoted_classes_count: promotedClassesCount,
        promoted_students_count: promotedStudentsCount,
        skipped_classes: skipped
      },
      request
    });

    const roleRecipients = await resolveRoleRecipients(admin, schoolId, rolesToNotify);
    await sendNotifications(admin, {
      schoolId,
      recipientIds: [...roleRecipients, ...promotedStudentParentIds],
      title: `Academic year rollover ${sourceAcademicYear} to ${targetAcademicYear}`,
      message: `Promoted ${promotedStudentsCount} students across ${promotedClassesCount} classes. ${skipped.length} classes were skipped.`,
      type: 'academic-year-rollover',
      relatedId: (rolloverRow as unknown as { id: string })?.id
    });

    return NextResponse.json({
      ok: true,
      promotedClassesCount,
      promotedStudentsCount,
      skippedClasses: skipped,
      sourceAcademicYear,
      targetAcademicYear
    });
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    console.error('API Error in class-actions route:', error.message, error.stack);
    return NextResponse.json(
      { error: 'Internal server error', details: error.message },
      { status: 500 }
    );
  }
}
