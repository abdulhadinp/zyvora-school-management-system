import { NextResponse } from 'next/server';
import type { Database } from '@/types/database.types';
import { createAdminClient } from '@/lib/supabase/admin';

type UserRow = Database['public']['Tables']['users']['Row'];
type UserRole = Database['public']['Enums']['user_role'];

export type SchoolAccessContext = {
  admin: ReturnType<typeof createAdminClient>;
  profile: Pick<UserRow, 'id' | 'full_name' | 'role' | 'school_id'>;
  schoolId: string;
};

export async function requireSchoolRoles(
  request: Request,
  allowedRoles: UserRole[] = ['school_admin', 'super_admin']
) {
  try {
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

    const { data: profile, error } = await admin
      .from('users')
      .select('id, full_name, role, school_id')
      .eq('id', user.id)
      .maybeSingle<Pick<UserRow, 'id' | 'full_name' | 'role' | 'school_id'>>();

    if (error || !profile) {
      return { error: NextResponse.json({ error: 'Unable to resolve account context.' }, { status: 403 }) };
    }

    if (!allowedRoles.includes(profile.role)) {
      return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
    }

    if (!profile.school_id) {
      return { error: NextResponse.json({ error: 'No school linked to account' }, { status: 400 }) };
    }

    return {
      admin,
      profile,
      schoolId: profile.school_id
    } satisfies SchoolAccessContext;
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    console.error('Auth Error in requireSchoolRoles:', error.message, error.stack);
    return { error: NextResponse.json({ error: 'Authentication error', details: error.message }, { status: 500 }) };
  }
}
