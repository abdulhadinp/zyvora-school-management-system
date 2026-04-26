import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/types/database.types';

type UserRow = Database['public']['Tables']['users']['Row'];

const updateSchema = z.object({
  schoolId: z.string().uuid(),
  status: z.enum(['pending', 'active', 'suspended', 'removed'])
});

async function requireSuperAdmin(request: Request) {
  const authHeader = request.headers.get('authorization') ?? '';
  const accessToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7) : '';
  const admin = createAdminClient();
  const { data: authData } = accessToken ? await admin.auth.getUser(accessToken) : { data: { user: null } };
  const user = authData.user;

  if (!user) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  const { data: profile, error } = await admin
    .from('users')
    .select('role')
    .eq('id', user.id)
    .maybeSingle<UserRow>();

  if (error || !profile || profile.role !== 'super_admin') {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }

  return { admin };
}

export async function GET(request: Request) {
  const guard = await requireSuperAdmin(request);
  if ('error' in guard) {
    return guard.error;
  }

  const { data, error } = await guard.admin
    .from('schools')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ schools: data ?? [] });
}

export async function PATCH(request: Request) {
  const guard = await requireSuperAdmin(request);
  if ('error' in guard) {
    return guard.error;
  }

  const body = await request.json();
  const parsed = updateSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { schoolId, status } = parsed.data;
  const shouldActivateUsers = status === 'active';

  const { error } = await guard.admin
    .from('schools')
    .update({ status } as never)
    .eq('id', schoolId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const { error: userUpdateError } = await guard.admin
    .from('users')
    .update({ is_active: shouldActivateUsers } as never)
    .eq('school_id', schoolId);

  if (userUpdateError) {
    return NextResponse.json({ error: userUpdateError.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
