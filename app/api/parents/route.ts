import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/types/database.types';

type UserRow = Database['public']['Tables']['users']['Row'];
type ParentDirectoryRow = Pick<UserRow, 'id' | 'full_name' | 'phone' | 'is_active' | 'created_at'>;
type StudentLinkRow = Pick<
  Database['public']['Tables']['students']['Row'],
  'id' | 'full_name' | 'grade' | 'section' | 'parent_id' | 'class_id' | 'academic_year'
>;

type ParentPayload = {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  studentIds?: string[];
};

const createParentSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2),
  phone: z.string().optional(),
  studentIds: z.array(z.string().uuid()).optional()
});

const updateParentSchema = z.object({
  parentId: z.string().uuid(),
  fullName: z.string().min(2),
  phone: z.string().optional(),
  isActive: z.boolean(),
  studentIds: z.array(z.string().uuid()).optional()
});

async function requireSchoolAdmin(request: Request) {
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
    .select('id, role, school_id')
    .eq('id', user.id)
    .maybeSingle<UserRow>();

  if (error || !profile) {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }

  if (profile.role !== 'school_admin' && profile.role !== 'super_admin') {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }

  if (!profile.school_id) {
    return { error: NextResponse.json({ error: 'No school context found' }, { status: 400 }) };
  }

  return { admin, schoolId: profile.school_id };
}

export async function GET(request: Request) {
  const guard = await requireSchoolAdmin(request);
  if ('error' in guard) {
    return guard.error;
  }

  const { admin, schoolId } = guard;

  const { data: parentsData, error: parentError } = await admin
    .from('users')
    .select('id, full_name, phone, is_active, created_at')
    .eq('school_id', schoolId)
    .eq('role', 'parent')
    .order('created_at', { ascending: false });

  if (parentError) {
    return NextResponse.json({ error: parentError.message }, { status: 400 });
  }

  const parents = (parentsData ?? []) as ParentDirectoryRow[];
  const parentIds = parents.map((parent) => parent.id);

  const { data: linkedStudentsData, error: studentError } = parentIds.length
    ? await admin
        .from('students')
        .select('id, full_name, grade, section, parent_id, class_id, academic_year')
        .eq('school_id', schoolId)
        .in('parent_id', parentIds)
    : { data: [], error: null };

  if (studentError) {
    return NextResponse.json({ error: studentError.message }, { status: 400 });
  }

  const { data: allStudentsData, error: allStudentError } = await admin
    .from('students')
    .select('id, full_name, grade, section, parent_id, class_id, academic_year')
    .eq('school_id', schoolId)
    .order('full_name', { ascending: true });

  if (allStudentError) {
    return NextResponse.json({ error: allStudentError.message }, { status: 400 });
  }

  const linkedStudents = (linkedStudentsData ?? []) as StudentLinkRow[];
  const allStudents = (allStudentsData ?? []) as StudentLinkRow[];

  return NextResponse.json({
    parents,
    linkedStudents,
    students: allStudents
  });
}

export async function POST(request: Request) {
  const guard = await requireSchoolAdmin(request);
  if ('error' in guard) {
    return guard.error;
  }

  const { admin, schoolId } = guard;
  const body = (await request.json()) as ParentPayload;
  const parsed = createParentSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { email, password, fullName, phone, studentIds } = parsed.data;

  const { data: createdUser, error: createUserError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      phone: phone ?? ''
    }
  });

  if (createUserError || !createdUser.user) {
    return NextResponse.json({ error: createUserError?.message ?? 'Unable to create parent account.' }, { status: 400 });
  }

  const parentId = createdUser.user.id;

  const { error: profileError } = await admin
    .from('users')
    .update({
      school_id: schoolId,
      role: 'parent',
      full_name: fullName,
      phone: phone ?? null,
      is_active: true
    } as never)
    .eq('id', parentId);

  if (profileError) {
    await admin.auth.admin.deleteUser(parentId);
    return NextResponse.json({ error: profileError.message }, { status: 400 });
  }

  if (studentIds?.length) {
    const { error: assignError } = await admin
      .from('students')
      .update({ parent_id: parentId } as never)
      .eq('school_id', schoolId)
      .in('id', studentIds);

    if (assignError) {
      return NextResponse.json({ error: assignError.message }, { status: 400 });
    }
  }

  return NextResponse.json({ ok: true, parentId });
}

export async function PATCH(request: Request) {
  const guard = await requireSchoolAdmin(request);
  if ('error' in guard) {
    return guard.error;
  }

  const { admin, schoolId } = guard;
  const body = (await request.json()) as {
    parentId: string;
    fullName: string;
    phone?: string;
    isActive: boolean;
    studentIds?: string[];
  };
  const parsed = updateParentSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { parentId, fullName, phone, isActive, studentIds } = parsed.data;

  const { data: existingParent, error: parentError } = await admin
    .from('users')
    .select('id, role, school_id')
    .eq('id', parentId)
    .eq('school_id', schoolId)
    .maybeSingle() as { data: { id: string; role: string; school_id: string } | null; error: any };

  if (parentError || !existingParent || existingParent.role !== 'parent') {
    return NextResponse.json({ error: 'Parent account not found in this school.' }, { status: 404 });
  }

  const { error: updateError } = await admin
    .from('users')
    .update({
      full_name: fullName,
      phone: phone ?? null,
      is_active: isActive
    } as never)
    .eq('id', parentId)
    .eq('school_id', schoolId);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 400 });
  }

  const { error: clearError } = await admin
    .from('students')
    .update({ parent_id: null } as never)
    .eq('school_id', schoolId)
    .eq('parent_id', parentId);

  if (clearError) {
    return NextResponse.json({ error: clearError.message }, { status: 400 });
  }

  if (studentIds && studentIds.length > 0) {
    const { error: assignError } = await admin
      .from('students')
      .update({ parent_id: parentId } as never)
      .eq('school_id', schoolId)
      .in('id', studentIds);

    if (assignError) {
      return NextResponse.json({ error: assignError.message }, { status: 400 });
    }
  }

  return NextResponse.json({ ok: true });
}
