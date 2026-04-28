import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { syncSchoolClassOfferings } from '@/lib/school/classOfferings';
import type { Database } from '@/types/database.types';

type UserRow = Database['public']['Tables']['users']['Row'];
type SchoolRow = Database['public']['Tables']['schools']['Row'];

const updateSchema = z.object({
  schoolName: z.string().min(2).optional(),
  address: z.string().min(2).optional(),
  district: z.string().min(2).optional(),
  province: z.string().min(2).optional(),
  schoolType: z.enum(['public', 'private', 'community']).optional(),
  dateFormat: z.enum(['ad', 'bs']).optional(),
  gradesOffered: z.array(z.string().min(1)).optional(),
  academicYearStart: z.number().int().min(1).max(12).optional(),
  academicYearEnd: z.number().int().min(1).max(12).optional(),
  gradingSystem: z.enum(['percentage', 'gpa', 'letter_grade']).optional(),
  logoUrl: z.string().url().nullable().optional(),
  principalName: z.string().min(2).optional(),
  phone: z.string().min(6).optional(),
  onboardingComplete: z.boolean().optional(),
  forceActive: z.boolean().optional()
});

async function requireSchoolContext(request: Request) {
  const authHeader = request.headers.get('authorization') ?? '';
  const accessToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7) : '';

  if (!accessToken) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  const admin = createAdminClient();
  const { data: authData, error: authError } = await admin.auth.getUser(accessToken);
  const user = authData.user;

  if (authError || !user) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  const { data: profile, error: profileError } = await admin
    .from('users')
    .select('id, role, school_id, full_name, phone, is_active')
    .eq('id', user.id)
    .maybeSingle<UserRow>();

  if (profileError || !profile) {
    return { error: NextResponse.json({ error: 'Profile not found' }, { status: 404 }) };
  }

  if (profile.role !== 'school_admin' && profile.role !== 'super_admin') {
    return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }

  if (!profile.school_id) {
    return { error: NextResponse.json({ error: 'No school linked to account' }, { status: 400 }) };
  }

  const { data: school, error: schoolError } = await admin
    .from('schools')
    .select('id, name, logo_url, date_format, status, type, address, district, province, principal_name, phone, onboarding_complete, grades_offered, academic_year_start, academic_year_end, grading_system, created_at, updated_at')
    .eq('id', profile.school_id)
    .maybeSingle<SchoolRow>();

  if (schoolError || !school) {
    return { error: NextResponse.json({ error: 'School not found' }, { status: 404 }) };
  }

  return { admin, profile, school };
}

export async function GET(request: Request) {
  const guard = await requireSchoolContext(request);
  if ('error' in guard) {
    return guard.error;
  }

  const { school, profile } = guard;
  return NextResponse.json({
    school,
    profile: {
      id: profile.id,
      role: profile.role,
      fullName: profile.full_name,
      phone: profile.phone,
      isActive: profile.is_active
    }
  });
}

export async function PATCH(request: Request) {
  const guard = await requireSchoolContext(request);
  if ('error' in guard) {
    return guard.error;
  }

  const body = await request.json();
  const parsed = updateSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const payload = parsed.data;
  const schoolUpdate: Database['public']['Tables']['schools']['Update'] = {};
  const userUpdate: Database['public']['Tables']['users']['Update'] = {};

  if (payload.schoolName !== undefined) schoolUpdate.name = payload.schoolName;
  if (payload.address !== undefined) schoolUpdate.address = payload.address;
  if (payload.district !== undefined) schoolUpdate.district = payload.district;
  if (payload.province !== undefined) schoolUpdate.province = payload.province;
  if (payload.schoolType !== undefined) schoolUpdate.type = payload.schoolType;
  if (payload.dateFormat !== undefined) schoolUpdate.date_format = payload.dateFormat;
  if (payload.gradesOffered !== undefined) schoolUpdate.grades_offered = payload.gradesOffered;
  if (payload.academicYearStart !== undefined) schoolUpdate.academic_year_start = payload.academicYearStart;
  if (payload.academicYearEnd !== undefined) schoolUpdate.academic_year_end = payload.academicYearEnd;
  if (payload.gradingSystem !== undefined) schoolUpdate.grading_system = payload.gradingSystem;
  if (payload.logoUrl !== undefined) schoolUpdate.logo_url = payload.logoUrl;
  if (payload.onboardingComplete !== undefined) schoolUpdate.onboarding_complete = payload.onboardingComplete;

  if (payload.forceActive === true) {
    schoolUpdate.status = 'active';
    userUpdate.is_active = true;
  }

  if (payload.principalName !== undefined) userUpdate.full_name = payload.principalName;
  if (payload.phone !== undefined) userUpdate.phone = payload.phone;

  const hasSchoolChanges = Object.keys(schoolUpdate).length > 0;
  const hasUserChanges = Object.keys(userUpdate).length > 0;

  if (!hasSchoolChanges && !hasUserChanges) {
    return NextResponse.json({ ok: true });
  }

  if (hasSchoolChanges) {
    const { error: schoolUpdateError } = await guard.admin
      .from('schools')
      .update(schoolUpdate as never)
      .eq('id', guard.school.id);

    if (schoolUpdateError) {
      return NextResponse.json({ error: schoolUpdateError.message }, { status: 400 });
    }
  }

  if (hasUserChanges) {
    const { error: userUpdateError } = await guard.admin
      .from('users')
      .update(userUpdate as never)
      .eq('id', guard.profile.id);

    if (userUpdateError) {
      return NextResponse.json({ error: userUpdateError.message }, { status: 400 });
    }
  }

  if (payload.gradesOffered !== undefined || payload.academicYearStart !== undefined || payload.academicYearEnd !== undefined) {
    const { data: refreshedSchool, error: refreshedSchoolError } = await guard.admin
      .from('schools')
      .select('id, grades_offered, academic_year_start, academic_year_end, date_format')
      .eq('id', guard.school.id)
      .maybeSingle<Pick<Database['public']['Tables']['schools']['Row'], 'id' | 'grades_offered' | 'academic_year_start' | 'academic_year_end' | 'date_format'>>();

    if (refreshedSchoolError || !refreshedSchool) {
      return NextResponse.json({ error: 'Unable to refresh school class offerings.' }, { status: 400 });
    }

    try {
      await syncSchoolClassOfferings(guard.admin, refreshedSchool);
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'Unable to sync class offerings.' },
        { status: 400 }
      );
    }
  }

  return NextResponse.json({ ok: true });
}
