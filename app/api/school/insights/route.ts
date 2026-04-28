import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireSchoolRoles } from '@/lib/school/auth';
import {
  buildDashboardInsightsPayload,
  buildSchoolOverview,
  buildStudentManagementPayload,
  buildTeacherManagementPayload
} from '@/lib/school/insights';
import { getCachedInsightDatasets } from '@/lib/school/insightCache';

const resourceSchema = z.enum(['dashboard', 'students', 'teachers', 'analytics']);
const detailSchema = z.enum(['compact', 'full']);

export async function GET(request: Request) {
  const guard = await requireSchoolRoles(request);

  if ('error' in guard) {
    return guard.error;
  }

  const url = new URL(request.url);
  const classId = url.searchParams.get('classId')?.trim() ?? '';
  const academicYear = url.searchParams.get('academicYear')?.trim() ?? '';
  const pageRaw = Number.parseInt(url.searchParams.get('page') ?? '1', 10);
  const pageSizeRaw = Number.parseInt(url.searchParams.get('pageSize') ?? '0', 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const pageSize = Number.isFinite(pageSizeRaw) && pageSizeRaw > 0 ? Math.min(pageSizeRaw, 200) : 0;
  const parsedResource = resourceSchema.safeParse(url.searchParams.get('resource'));
  const parsedDetail = detailSchema.safeParse(url.searchParams.get('detail'));

  if (!parsedResource.success) {
    return NextResponse.json({ error: 'Invalid resource.' }, { status: 400 });
  }

  try {
    // Use the server-side 2-minute cache — avoids 9 Supabase queries on every page hit.
    // After any mutation the mutations route calls invalidateInsightCache() so data stays fresh.
    const datasets = await getCachedInsightDatasets(guard.admin, guard.schoolId);

    const scopedDatasets =
      parsedResource.data === 'students' && (classId || academicYear)
        ? (() => {
            const scopedStudents = datasets.students.filter(
              (student) =>
                (!classId || student.class_id === classId) &&
                (!academicYear || student.academic_year === academicYear)
            );
            const scopedStudentIds = new Set(scopedStudents.map((student) => student.id));

            return {
              ...datasets,
              students: scopedStudents,
              attendance: datasets.attendance.filter((attendance) => scopedStudentIds.has(attendance.student_id)),
              results: datasets.results.filter((result) => scopedStudentIds.has(result.student_id)),
              fees: datasets.fees.filter((fee) => scopedStudentIds.has(fee.student_id))
            };
          })()
        : datasets;

    switch (parsedResource.data) {
      case 'dashboard':
        return NextResponse.json(
          buildDashboardInsightsPayload(scopedDatasets, {
            detail: parsedDetail.success ? parsedDetail.data : 'compact'
          })
        );
      case 'students': {
        const payload = buildStudentManagementPayload(scopedDatasets);

        if (!pageSize) {
          return NextResponse.json(payload);
        }

        const totalItems = payload.students.length;
        const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
        const safePage = Math.min(page, totalPages);
        const start = (safePage - 1) * pageSize;
        const end = start + pageSize;

        return NextResponse.json({
          ...payload,
          students: payload.students.slice(start, end),
          pagination: {
            page: safePage,
            pageSize,
            totalItems,
            totalPages,
            hasNextPage: safePage < totalPages,
            hasPreviousPage: safePage > 1
          }
        });
      }
      case 'teachers': {
        const payload = buildTeacherManagementPayload(scopedDatasets);

        if (!pageSize) {
          return NextResponse.json(payload);
        }

        const totalItems = payload.teachers.length;
        const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
        const safePage = Math.min(page, totalPages);
        const start = (safePage - 1) * pageSize;
        const end = start + pageSize;

        return NextResponse.json({
          ...payload,
          teachers: payload.teachers.slice(start, end),
          pagination: {
            page: safePage,
            pageSize,
            totalItems,
            totalPages,
            hasNextPage: safePage < totalPages,
            hasPreviousPage: safePage > 1
          }
        });
      }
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
