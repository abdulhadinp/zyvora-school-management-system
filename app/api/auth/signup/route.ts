import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';

const signupPayloadSchema = z.object({
  schoolName: z.string().min(2),
  adminFullName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(6),
  password: z.string().min(8)
});

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = signupPayloadSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { schoolName, adminFullName, email, phone, password } = parsed.data;

  const { data: createdUser, error: createUserError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: adminFullName,
      phone
    }
  });

  if (createUserError || !createdUser.user) {
    return NextResponse.json(
      { error: createUserError?.message ?? 'Unable to create account.' },
      { status: 400 }
    );
  }

  const { data: school, error: schoolError } = await supabase
    .from('schools')
    .insert({
      name: schoolName,
      status: 'pending',
      onboarding_complete: false,
      grades_offered: []
    } as never)
    .select('id, name')
    .single<{ id: string; name: string }>();

  if (schoolError || !school) {
    await supabase.auth.admin.deleteUser(createdUser.user.id);
    return NextResponse.json(
      { error: schoolError?.message ?? 'Unable to create school record.' },
      { status: 400 }
    );
  }

  const { error: profileError } = await supabase
    .from('users')
    .upsert(
      {
        id: createdUser.user.id,
        school_id: school.id,
        role: 'school_admin',
        full_name: adminFullName,
        phone,
        is_active: false
      } as never,
      { onConflict: 'id' }
    );

  if (profileError) {
    return NextResponse.json(
      { error: profileError.message },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    schoolId: school.id
  });
}
