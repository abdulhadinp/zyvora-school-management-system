import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { getCurrentAcademicYearLabel } from '@/lib/school/date';

type SchoolRow = Pick<
  Database['public']['Tables']['schools']['Row'],
  'id' | 'grades_offered' | 'academic_year_start' | 'academic_year_end' | 'date_format'
>;
type ClassInsert = Database['public']['Tables']['classes']['Insert'];

export async function syncSchoolClassOfferings(
  admin: SupabaseClient<Database>,
  school: SchoolRow
): Promise<{ createdCount: number; academicYear: string }> {
  const gradesOffered = Array.from(
    new Set(
      (school.grades_offered ?? [])
        .map((grade) => grade.trim())
        .filter(Boolean)
    )
  );

  const academicYear = getCurrentAcademicYearLabel(school.date_format ?? 'ad');

  if (gradesOffered.length === 0) {
    return { createdCount: 0, academicYear };
  }

  const rows: ClassInsert[] = gradesOffered.map((grade) => ({
    school_id: school.id,
    grade,
    section: null,
    academic_year: academicYear,
    class_teacher_id: null,
    class_capacity: 40,
    warning_threshold_percent: 85
  }));

  const { error, data } = await admin
    .from('classes')
    .upsert(rows as never, {
      onConflict: 'school_id,grade,section,academic_year',
      ignoreDuplicates: true
    })
    .select('id');

  if (error) {
    throw new Error(error.message);
  }

  return { createdCount: data?.length ?? 0, academicYear };
}
