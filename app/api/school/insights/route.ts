import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireSchoolRoles } from '@/lib/school/auth';
import {
  buildDashboardInsightsPayload,
  buildSchoolOverview,
  buildStudentManagementPayload,
  buildTeacherManagementPayload,
  fetchSchoolInsightDatasets
} from '@/lib/school/insights';

const resourceSchema = z.enum(['dashboard', 'students', 'teachers', 'analytics']);

export async function GET(request: Request) {
  const guard = await requireSchoolRoles(request);

  if ('error' in guard) {
    return guard.error;
  }

  const url = new URL(request.url);
  const classId = url.searchParams.get('classId')?.trim() ?? '';
  const academicYear = url.searchParams.get('academicYear')?.trim() ?? '';
  const parsedResource = resourceSchema.safeParse(url.searchParams.get('resource'));

  if (!parsedResource.success) {
    return NextResponse.json({ error: 'Invalid resource.' }, { status: 400 });
  }

  try {
    const datasets = await fetchSchoolInsightDatasets(guard.admin, guard.schoolId);
    const scopedDatasets =
      parsedResource.data === 'students' && (classId || academicYear)
        ? {
            ...datasets,
            students: datasets.students.filter(
              (student) =>
                (!classId || student.class_id === classId) &&
                (!academicYear || student.academic_year === academicYear)
            ),
            attendance: datasets.attendance.filter((attendance) => {
              const matchedStudent = datasets.students.find((student) => student.id === attendance.student_id);
              return (
                !!matchedStudent &&
                (!classId || matchedStudent.class_id === classId) &&
                (!academicYear || matchedStudent.academic_year === academicYear)
              );
            }),
            results: datasets.results.filter((result) => {
              const matchedStudent = datasets.students.find((student) => student.id === result.student_id);
              return (
                !!matchedStudent &&
                (!classId || matchedStudent.class_id === classId) &&
                (!academicYear || matchedStudent.academic_year === academicYear)
              );
            }),
            fees: datasets.fees.filter((fee) => {
              const matchedStudent = datasets.students.find((student) => student.id === fee.student_id);
              return (
                !!matchedStudent &&
                (!classId || matchedStudent.class_id === classId) &&
                (!academicYear || matchedStudent.academic_year === academicYear)
              );
            })
          }
        : datasets;

    switch (parsedResource.data) {
      case 'dashboard':
        return NextResponse.json(buildDashboardInsightsPayload(scopedDatasets));
      case 'students':
        return NextResponse.json(buildStudentManagementPayload(scopedDatasets));
      case 'teachers':
        return NextResponse.json(buildTeacherManagementPayload(scopedDatasets));
      case 'analytics':
        return NextResponse.json({ overview: buildSchoolOverview(scopedDatasets) });
      default:
        return NextResponse.json({ error: 'Unsupported resource.' }, { status: 400 });
    }
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to build school insights.' },
      { status: 500 }
    );
  }
}
