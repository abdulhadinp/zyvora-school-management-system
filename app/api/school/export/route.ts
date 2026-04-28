import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/types/database.types';

type UserRow = Database['public']['Tables']['users']['Row'];

const querySchema = z.object({
  scope: z.enum(['students', 'teachers', 'classes', 'fees', 'results', 'attendance', 'subjects', 'exams', 'notices', 'all']).default('all'),
  classId: z.string().uuid().optional(),
  academicYear: z.string().optional(),
  grade: z.string().optional(),
  format: z.enum(['json']).default('json')
});

async function requireSchoolAdmin(request: Request) {
  const authHeader = request.headers.get('authorization') ?? '';
  const accessToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7) : '';
  if (!accessToken) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };

  const admin = createAdminClient();
  const { data: authData } = await admin.auth.getUser(accessToken);
  const user = authData.user;
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };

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

  return { admin, profile, schoolId: profile.school_id };
}

async function fetchTable(
  admin: ReturnType<typeof createAdminClient>,
  table: string,
  schoolId: string,
  filters?: { classId?: string; academicYear?: string; grade?: string }
) {
  let query = admin.from(table as never).select('*').eq('school_id', schoolId);

  if (filters?.classId) {
    query = (query as ReturnType<typeof admin.from>).eq('class_id', filters.classId);
  }
  if (filters?.academicYear) {
    if (['students', 'classes', 'exams', 'results'].includes(table)) {
      query = (query as ReturnType<typeof admin.from>).eq('academic_year', filters.academicYear);
    }
  }
  if (filters?.grade) {
    if (['students', 'classes', 'subjects', 'exams'].includes(table)) {
      query = (query as ReturnType<typeof admin.from>).eq('grade', filters.grade);
    }
  }

  const { data, error } = await (query as ReturnType<typeof admin.from>).order('created_at', { ascending: true });
  if (error) throw new Error(`${table}: ${error.message}`);
  return data ?? [];
}

export async function GET(request: Request) {
  try {
    const guard = await requireSchoolAdmin(request);
    if ('error' in guard) return guard.error;

    const { admin, schoolId } = guard;
    const url = new URL(request.url);
    const params = Object.fromEntries(url.searchParams.entries());
    const parsed = querySchema.safeParse(params);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { scope, classId, academicYear, grade } = parsed.data;
    const filters = { classId, academicYear, grade };

    const tableMap: Record<string, string[]> = {
      students: ['students'],
      teachers: ['teachers'],
      classes: ['classes'],
      fees: ['fees'],
      results: ['results'],
      attendance: ['attendance'],
      subjects: ['subjects'],
      exams: ['exams'],
      notices: ['notices'],
      all: ['students', 'teachers', 'classes', 'subjects', 'exams', 'results', 'attendance', 'fees', 'notices']
    };

    const tables = tableMap[scope] ?? [];
    const exportData: Record<string, unknown[]> = {};
    const meta: Record<string, number> = {};

    // Fetch school info for the master export
    if (scope === 'all') {
      const { data: schoolData } = await admin
        .from('schools')
        .select('id, name, status, type, logo_url, address, district, province, phone, principal_name, date_format, grades_offered, academic_year_start, academic_year_end, grading_system, onboarding_complete, created_at, updated_at')
        .eq('id', schoolId)
        .maybeSingle();
      exportData['school'] = schoolData ? [schoolData] : [];
      meta['school'] = schoolData ? 1 : 0;
    }

    await Promise.all(
      tables.map(async (table) => {
        const rows = await fetchTable(admin, table, schoolId, filters);
        exportData[table] = rows;
        meta[table] = rows.length;
      })
    );

    return NextResponse.json({
      ok: true,
      schoolId,
      exportedAt: new Date().toISOString(),
      scope,
      filters: { classId, academicYear, grade },
      meta,
      data: exportData
    });
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    console.error('Export API error:', error.message);
    return NextResponse.json({ error: 'Export failed', details: error.message }, { status: 500 });
  }
}
