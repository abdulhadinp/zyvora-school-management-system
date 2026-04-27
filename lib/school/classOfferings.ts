import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { getCurrentAcademicYearLabel } from '@/lib/school/date';

type SchoolRow = Pick<
  Database['public']['Tables']['schools']['Row'],
  'id' | 'grades_offered' | 'academic_year_start' | 'academic_year_end' | 'date_format'
>;
type ClassInsert = Database['public']['Tables']['classes']['Insert'];

/**
 * Syncs class offerings for a school.
 * ONLY inserts new class rows for grades that do NOT already have a class
 * in the current academic year. Existing classes are never touched/deleted.
 * This prevents re-adding the entire class list every time settings are saved.
 */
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

  // Fetch existing classes for the current academic year to avoid duplicates
  const { data: existingClasses, error: fetchError } = await admin
    .from('classes')
    .select('grade, section')
    .eq('school_id', school.id)
    .eq('academic_year', academicYear);

  if (fetchError) {
    throw new Error(fetchError.message);
  }

  // Build a set of grades that already have a class row (section = null)
  const existingRows = (existingClasses ?? []) as { grade: string; section: string | null }[];
  const existingGrades = new Set(
    existingRows
      .filter((row) => !row.section) // only match null-section (default) rows
      .map((row) => row.grade.trim().toLowerCase())
  );

  // Only insert grades that don't already have a class
  const newGrades = gradesOffered.filter(
    (grade) => !existingGrades.has(grade.trim().toLowerCase())
  );

  if (newGrades.length === 0) {
    return { createdCount: 0, academicYear };
  }

  const rows: ClassInsert[] = newGrades.map((grade) => ({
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
