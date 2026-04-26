import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/types/database.types';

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

  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: profile } = await admin
    .from('users')
    .select('school_id, role, is_active')
    .eq('id', user.id)
    .maybeSingle<UserRow>();

  if (!profile) {
    return NextResponse.json({ role: null, isActive: false, school: null }, { status: 200 });
  }

  const { data: school } = profile.school_id
    ? await admin
        .from('schools')
        .select('*')
        .eq('id', profile.school_id)
        .maybeSingle<SchoolRow>()
    : { data: null };

  return NextResponse.json({
    role: profile.role,
    isActive: profile.is_active,
    school: school ?? null
  });
}
