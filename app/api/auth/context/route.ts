import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/types/database.types';
import { isConfiguredSuperAdminEmail } from '@/lib/auth/superAdmin';
import { resolveLinkedSchoolId } from '@/lib/school/auth';

type UserRow = Database['public']['Tables']['users']['Row'];
type SchoolRow = Database['public']['Tables']['schools']['Row'];

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization') ?? '';
  const accessToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7) : '';

  if (!accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: authData, error: authError } = await admin.auth.getUser(accessToken);
  const user = authData.user;
  const isEnvSuperAdmin = isConfiguredSuperAdminEmail(user?.email);

  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: profile } = await admin
    .from('users')
    .select('id, school_id, role, is_active')
    .eq('id', user.id)
    .maybeSingle<UserRow>();

  if (!profile && isEnvSuperAdmin) {
    await admin.from('users').upsert(
      {
        id: user.id,
        full_name: user.user_metadata?.full_name?.toString() ?? user.email ?? 'Super Admin',
        role: 'super_admin',
        school_id: null,
        is_active: true
      } as never,
      { onConflict: 'id' }
    );

    return NextResponse.json({ role: 'super_admin', isActive: true, school: null }, { status: 200 });
  }

  if (!profile) {
    return NextResponse.json({ role: null, isActive: false, school: null }, { status: 200 });
  }

  if (isEnvSuperAdmin && profile.role !== 'super_admin') {
    await admin
      .from('users')
      .update({ role: 'super_admin', is_active: true, school_id: null } as never)
      .eq('id', user.id);

    return NextResponse.json({ role: 'super_admin', isActive: true, school: null }, { status: 200 });
  }

  const schoolId = await resolveLinkedSchoolId(admin, profile, user.id);
  const { data: school } = schoolId
    ? await admin
        .from('schools')
        .select('id, name, logo_url, date_format, status, type, address, district, province, onboarding_complete, grades_offered, academic_year_start, academic_year_end, grading_system, created_at')
        .eq('id', schoolId)
        .maybeSingle<SchoolRow>()
    : { data: null };

  return NextResponse.json({
    role: profile.role,
    isActive: profile.is_active,
    school: school ?? null
  });
}
