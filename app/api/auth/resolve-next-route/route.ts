import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/types/database.types';
import { isConfiguredSuperAdminEmail } from '@/lib/auth/superAdmin';

type UserRow = Database['public']['Tables']['users']['Row'];
type SchoolRow = Database['public']['Tables']['schools']['Row'];

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization') ?? '';
  const accessToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7) : '';
  const admin = createAdminClient();
  const { data: authData } = accessToken ? await admin.auth.getUser(accessToken) : { data: { user: null } };
  const user = authData.user;
  const isEnvSuperAdmin = isConfiguredSuperAdminEmail(user?.email);

  if (!user) {
    return NextResponse.json({ nextRoute: '/pending-approval' }, { status: 200 });
  }

  const { data: profile } = await admin
    .from('users')
    .select('school_id, role, is_active')
    .eq('id', user.id)
    .maybeSingle<UserRow>();

  if (!profile && isEnvSuperAdmin) {
    await admin.from('users').upsert(
      {
        id: user.id,
        email: user.email ?? '',
        full_name: user.user_metadata?.full_name?.toString() ?? user.email ?? 'Super Admin',
        role: 'super_admin',
        school_id: null,
        is_active: true
      } as never,
      { onConflict: 'id' }
    );

    return NextResponse.json({ nextRoute: '/super-admin' }, { status: 200 });
  }

  if (!profile) {
    return NextResponse.json({ nextRoute: '/pending-approval' }, { status: 200 });
  }

  if (profile.role === 'super_admin' || isEnvSuperAdmin) {
    if (isEnvSuperAdmin && profile.role !== 'super_admin') {
      await admin
        .from('users')
        .update({ role: 'super_admin', is_active: true, school_id: null } as never)
        .eq('id', user.id);
    }

    return NextResponse.json({ nextRoute: '/super-admin' }, { status: 200 });
  }

  if (!profile.school_id) {
    return NextResponse.json({ nextRoute: '/pending-approval' }, { status: 200 });
  }

  const { data: school } = await admin
    .from('schools')
    .select('id, status, onboarding_complete')
    .eq('id', profile.school_id)
    .maybeSingle<SchoolRow>();

  const shouldBeActive = Boolean(school && school.status === 'active');
  if (profile.is_active !== shouldBeActive) {
    await admin
      .from('users')
      .update({ is_active: shouldBeActive } as never)
      .eq('id', user.id);
  }

  if (!school || school.status !== 'active') {
    return NextResponse.json({ nextRoute: '/pending-approval' }, { status: 200 });
  }

  if (!school.onboarding_complete) {
    return NextResponse.json({ nextRoute: '/onboarding' }, { status: 200 });
  }

  return NextResponse.json({ nextRoute: '/dashboard' }, { status: 200 });
}
