create extension if not exists pgcrypto;

do $$
begin
  create type public.user_role as enum ('super_admin', 'school_admin', 'teacher', 'parent', 'student');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.school_status as enum ('pending', 'active', 'suspended', 'removed');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.school_type as enum ('public', 'private', 'community');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.grading_system as enum ('percentage', 'gpa', 'letter_grade');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.attendance_status as enum ('present', 'absent', 'late', 'excused');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.fee_status as enum ('paid', 'unpaid', 'partial');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.notice_target_role as enum ('all', 'super_admin', 'school_admin', 'teacher', 'parent', 'student');
exception
  when duplicate_object then null;
end $$;

create or replace function public.current_school_id()
returns uuid
language sql
stable
as $$
  select nullif(auth.jwt() ->> 'school_id', '')::uuid;
$$;

create or replace function public.current_role()
returns text
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'role', '');
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
as $$
  select public.current_role() = 'super_admin';
$$;

create or replace function public.has_school_access(target_school_id uuid)
returns boolean
language sql
stable
as $$
  select public.is_super_admin() or target_school_id = public.current_school_id();
$$;

create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  district text,
  province text,
  type public.school_type not null default 'private',
  logo_url text,
  onboarding_complete boolean not null default false,
  status public.school_status not null default 'pending',
  grades_offered text[] not null default '{}',
  academic_year_start smallint check (academic_year_start between 1 and 12),
  academic_year_end smallint check (academic_year_end between 1 and 12),
  grading_system public.grading_system not null default 'percentage',
  created_at timestamptz not null default now()
);

create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  school_id uuid references public.schools(id) on delete set null,
  role public.user_role not null default 'school_admin',
  full_name text,
  phone text,
  avatar_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.school_billing (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  paid_at timestamptz,
  amount numeric(12,2) not null default 0,
  student_count_at_payment integer not null default 0,
  valid_until date,
  payment_method text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  full_name text not null,
  roll_no text,
  grade text not null,
  section text,
  dob date,
  gender text,
  parent_id uuid references public.users(id) on delete set null,
  admission_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.teachers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  full_name text not null,
  subjects text[] not null default '{}',
  classes_assigned text[] not null default '{}',
  phone text,
  qualification text,
  created_at timestamptz not null default now()
);

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  grade text not null,
  section text,
  class_teacher_id uuid references public.users(id) on delete set null,
  academic_year text not null,
  created_at timestamptz not null default now(),
  unique (school_id, grade, section, academic_year)
);

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  code text,
  grade text,
  credit_hours numeric(6,2),
  created_at timestamptz not null default now(),
  unique (school_id, code)
);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  date date not null,
  status public.attendance_status not null default 'present',
  marked_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (student_id, class_id, date)
);

create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  name text not null,
  grade text,
  start_date date,
  end_date date,
  academic_year text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.results (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  exam_id uuid not null references public.exams(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  marks_obtained numeric(8,2) not null default 0,
  full_marks numeric(8,2) not null default 0,
  grade text,
  remarks text,
  created_at timestamptz not null default now(),
  unique (student_id, exam_id, subject_id)
);

create table if not exists public.timetable (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  teacher_id uuid references public.users(id) on delete set null,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  period_number smallint not null check (period_number > 0),
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now(),
  unique (class_id, day_of_week, period_number)
);

create table if not exists public.fees (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  fee_type text not null,
  amount numeric(12,2) not null default 0,
  due_date date,
  paid_date date,
  status public.fee_status not null default 'unpaid',
  payment_method text,
  created_at timestamptz not null default now()
);

create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  title text not null,
  content text not null,
  target_role public.notice_target_role not null default 'all',
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  is_pinned boolean not null default false
);

create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

insert into storage.buckets (id, name, public)
values ('school-logos', 'school-logos', true)
on conflict (id) do nothing;

create index if not exists schools_status_idx on public.schools (status);
create index if not exists schools_onboarding_complete_idx on public.schools (onboarding_complete);
create index if not exists schools_created_at_idx on public.schools (created_at);

create index if not exists users_school_id_idx on public.users (school_id);
create index if not exists users_created_at_idx on public.users (created_at);

create index if not exists school_billing_school_id_idx on public.school_billing (school_id);
create index if not exists school_billing_created_at_idx on public.school_billing (created_at);

create index if not exists students_school_id_idx on public.students (school_id);
create index if not exists students_parent_id_idx on public.students (parent_id);
create index if not exists students_created_at_idx on public.students (created_at);

create index if not exists teachers_school_id_idx on public.teachers (school_id);
create index if not exists teachers_user_id_idx on public.teachers (user_id);
create index if not exists teachers_created_at_idx on public.teachers (created_at);

create index if not exists classes_school_id_idx on public.classes (school_id);
create index if not exists classes_class_teacher_id_idx on public.classes (class_teacher_id);
create index if not exists classes_created_at_idx on public.classes (created_at);

create index if not exists subjects_school_id_idx on public.subjects (school_id);
create index if not exists subjects_created_at_idx on public.subjects (created_at);

create index if not exists attendance_school_id_idx on public.attendance (school_id);
create index if not exists attendance_student_id_idx on public.attendance (student_id);
create index if not exists attendance_class_id_idx on public.attendance (class_id);
create index if not exists attendance_created_at_idx on public.attendance (created_at);

create index if not exists exams_school_id_idx on public.exams (school_id);
create index if not exists exams_created_at_idx on public.exams (created_at);

create index if not exists results_school_id_idx on public.results (school_id);
create index if not exists results_student_id_idx on public.results (student_id);
create index if not exists results_exam_id_idx on public.results (exam_id);
create index if not exists results_created_at_idx on public.results (created_at);

create index if not exists timetable_school_id_idx on public.timetable (school_id);
create index if not exists timetable_class_id_idx on public.timetable (class_id);
create index if not exists timetable_created_at_idx on public.timetable (created_at);

create index if not exists fees_school_id_idx on public.fees (school_id);
create index if not exists fees_student_id_idx on public.fees (student_id);
create index if not exists fees_created_at_idx on public.fees (created_at);

create index if not exists notices_school_id_idx on public.notices (school_id);
create index if not exists notices_created_at_idx on public.notices (created_at);

create index if not exists ai_conversations_school_id_idx on public.ai_conversations (school_id);
create index if not exists ai_conversations_user_id_idx on public.ai_conversations (user_id);
create index if not exists ai_conversations_created_at_idx on public.ai_conversations (created_at);

drop policy if exists "School logo uploads are scoped to the school" on storage.objects;
create policy "School logo uploads are scoped to the school"
on storage.objects
for insert
with check (
  bucket_id = 'school-logos'
  and public.is_super_admin()
  or (
    bucket_id = 'school-logos'
    and auth.uid() is not null
  )
);

drop policy if exists "School logo reads are public" on storage.objects;
create policy "School logo reads are public"
on storage.objects
for select
using (bucket_id = 'school-logos');

drop policy if exists "School logo updates are scoped" on storage.objects;
create policy "School logo updates are scoped"
on storage.objects
for update
using (
  bucket_id = 'school-logos'
  and (public.is_super_admin() or auth.uid() is not null)
)
with check (
  bucket_id = 'school-logos'
  and (public.is_super_admin() or auth.uid() is not null)
);

drop policy if exists "School logo deletes are scoped" on storage.objects;
create policy "School logo deletes are scoped"
on storage.objects
for delete
using (
  bucket_id = 'school-logos'
  and (public.is_super_admin() or auth.uid() is not null)
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_role public.user_role;
begin
  new_role := case
    when lower(new.email) = lower('abdulhadi4172@gmail.com') then 'super_admin'::public.user_role
    else 'school_admin'::public.user_role
  end;

  insert into public.users (id, school_id, role, full_name, phone, is_active)
  values (
    new.id,
    null,
    new_role,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    nullif(new.raw_user_meta_data ->> 'phone', ''),
    true
  )
  on conflict (id) do update
    set role = excluded.role,
        full_name = excluded.full_name,
        phone = excluded.phone;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.schools enable row level security;
alter table public.users enable row level security;
alter table public.school_billing enable row level security;
alter table public.students enable row level security;
alter table public.teachers enable row level security;
alter table public.classes enable row level security;
alter table public.subjects enable row level security;
alter table public.attendance enable row level security;
alter table public.exams enable row level security;
alter table public.results enable row level security;
alter table public.timetable enable row level security;
alter table public.fees enable row level security;
alter table public.notices enable row level security;
alter table public.ai_conversations enable row level security;

drop policy if exists schools_select on public.schools;
create policy schools_select on public.schools
for select
using (public.is_super_admin() or id = public.current_school_id());

drop policy if exists schools_insert on public.schools;
create policy schools_insert on public.schools
for insert
with check (
  public.is_super_admin()
  or (
    auth.uid() is not null
    and status = 'pending'
  )
);

drop policy if exists schools_update on public.schools;
create policy schools_update on public.schools
for update
using (public.is_super_admin() or (public.current_role() = 'school_admin' and id = public.current_school_id()))
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and id = public.current_school_id()));

drop policy if exists schools_delete on public.schools;
create policy schools_delete on public.schools
for delete
using (public.is_super_admin());

drop policy if exists users_select on public.users;
create policy users_select on public.users
for select
using (
  public.is_super_admin()
  or id = auth.uid()
  or school_id = public.current_school_id()
);

drop policy if exists users_insert on public.users;
create policy users_insert on public.users
for insert
with check (
  public.is_super_admin()
  or id = auth.uid()
);

drop policy if exists users_update on public.users;
create policy users_update on public.users
for update
using (
  public.is_super_admin()
  or id = auth.uid()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
)
with check (
  public.is_super_admin()
  or id = auth.uid()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
);

drop policy if exists users_delete on public.users;
create policy users_delete on public.users
for delete
using (public.is_super_admin());

drop policy if exists school_billing_select on public.school_billing;
create policy school_billing_select on public.school_billing
for select
using (public.is_super_admin() or school_id = public.current_school_id());

drop policy if exists school_billing_write on public.school_billing;
create policy school_billing_write on public.school_billing
for insert
with check (public.is_super_admin());

drop policy if exists school_billing_update on public.school_billing;
create policy school_billing_update on public.school_billing
for update
using (public.is_super_admin())
with check (public.is_super_admin());

drop policy if exists school_billing_delete on public.school_billing;
create policy school_billing_delete on public.school_billing
for delete
using (public.is_super_admin());

drop policy if exists students_select_school on public.students;
create policy students_select_school on public.students
for select
using (
  public.is_super_admin()
  or school_id = public.current_school_id()
  or (public.current_role() = 'parent' and parent_id = auth.uid())
);

drop policy if exists students_insert on public.students;
create policy students_insert on public.students
for insert
with check (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
);

drop policy if exists students_update on public.students;
create policy students_update on public.students
for update
using (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
)
with check (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
);

drop policy if exists students_delete on public.students;
create policy students_delete on public.students
for delete
using (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
);

drop policy if exists teachers_select on public.teachers;
create policy teachers_select on public.teachers
for select
using (public.is_super_admin() or school_id = public.current_school_id());

drop policy if exists teachers_write on public.teachers;
create policy teachers_write on public.teachers
for insert
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists teachers_update on public.teachers;
create policy teachers_update on public.teachers
for update
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()))
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists teachers_delete on public.teachers;
create policy teachers_delete on public.teachers
for delete
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists classes_select on public.classes;
create policy classes_select on public.classes
for select
using (public.is_super_admin() or school_id = public.current_school_id());

drop policy if exists classes_write on public.classes;
create policy classes_write on public.classes
for insert
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists classes_update on public.classes;
create policy classes_update on public.classes
for update
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()))
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists classes_delete on public.classes;
create policy classes_delete on public.classes
for delete
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists subjects_select on public.subjects;
create policy subjects_select on public.subjects
for select
using (public.is_super_admin() or school_id = public.current_school_id());

drop policy if exists subjects_write on public.subjects;
create policy subjects_write on public.subjects
for insert
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists subjects_update on public.subjects;
create policy subjects_update on public.subjects
for update
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()))
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists subjects_delete on public.subjects;
create policy subjects_delete on public.subjects
for delete
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists attendance_select on public.attendance;
create policy attendance_select on public.attendance
for select
using (
  public.is_super_admin()
  or school_id = public.current_school_id()
  or (
    public.current_role() = 'parent'
    and exists (
      select 1
      from public.students s
      where s.id = attendance.student_id
        and s.parent_id = auth.uid()
    )
  )
);

drop policy if exists attendance_insert_teacher on public.attendance;
create policy attendance_insert_teacher on public.attendance
for insert
with check (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
  or (
    public.current_role() = 'teacher'
    and exists (
      select 1
      from public.classes c
      where c.id = attendance.class_id
        and c.school_id = attendance.school_id
        and c.class_teacher_id = auth.uid()
    )
  )
);

drop policy if exists attendance_update_teacher on public.attendance;
create policy attendance_update_teacher on public.attendance
for update
using (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
  or (
    public.current_role() = 'teacher'
    and exists (
      select 1
      from public.classes c
      where c.id = attendance.class_id
        and c.school_id = attendance.school_id
        and c.class_teacher_id = auth.uid()
    )
  )
)
with check (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
  or (
    public.current_role() = 'teacher'
    and exists (
      select 1
      from public.classes c
      where c.id = attendance.class_id
        and c.school_id = attendance.school_id
        and c.class_teacher_id = auth.uid()
    )
  )
);

drop policy if exists attendance_delete_teacher on public.attendance;
create policy attendance_delete_teacher on public.attendance
for delete
using (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
  or (
    public.current_role() = 'teacher'
    and exists (
      select 1
      from public.classes c
      where c.id = attendance.class_id
        and c.school_id = attendance.school_id
        and c.class_teacher_id = auth.uid()
    )
  )
);

drop policy if exists exams_select on public.exams;
create policy exams_select on public.exams
for select
using (public.is_super_admin() or school_id = public.current_school_id());

drop policy if exists exams_write on public.exams;
create policy exams_write on public.exams
for insert
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists exams_update on public.exams;
create policy exams_update on public.exams
for update
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()))
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists exams_delete on public.exams;
create policy exams_delete on public.exams
for delete
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists results_select on public.results;
create policy results_select on public.results
for select
using (
  public.is_super_admin()
  or school_id = public.current_school_id()
  or (
    public.current_role() = 'parent'
    and exists (
      select 1
      from public.students s
      where s.id = results.student_id
        and s.parent_id = auth.uid()
    )
  )
);

drop policy if exists results_insert_teacher on public.results;
create policy results_insert_teacher on public.results
for insert
with check (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
  or (
    public.current_role() = 'teacher'
    and exists (
      select 1
      from public.students s
      join public.classes c on c.school_id = results.school_id
        and c.grade = s.grade
        and coalesce(c.section, '') = coalesce(s.section, '')
      where s.id = results.student_id
        and c.class_teacher_id = auth.uid()
    )
  )
);

drop policy if exists results_update_teacher on public.results;
create policy results_update_teacher on public.results
for update
using (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
  or (
    public.current_role() = 'teacher'
    and exists (
      select 1
      from public.students s
      join public.classes c on c.school_id = results.school_id
        and c.grade = s.grade
        and coalesce(c.section, '') = coalesce(s.section, '')
      where s.id = results.student_id
        and c.class_teacher_id = auth.uid()
    )
  )
)
with check (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
  or (
    public.current_role() = 'teacher'
    and exists (
      select 1
      from public.students s
      join public.classes c on c.school_id = results.school_id
        and c.grade = s.grade
        and coalesce(c.section, '') = coalesce(s.section, '')
      where s.id = results.student_id
        and c.class_teacher_id = auth.uid()
    )
  )
);

drop policy if exists results_delete_teacher on public.results;
create policy results_delete_teacher on public.results
for delete
using (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
  or (
    public.current_role() = 'teacher'
    and exists (
      select 1
      from public.students s
      join public.classes c on c.school_id = results.school_id
        and c.grade = s.grade
        and coalesce(c.section, '') = coalesce(s.section, '')
      where s.id = results.student_id
        and c.class_teacher_id = auth.uid()
    )
  )
);

drop policy if exists timetable_select on public.timetable;
create policy timetable_select on public.timetable
for select
using (public.is_super_admin() or school_id = public.current_school_id());

drop policy if exists timetable_write on public.timetable;
create policy timetable_write on public.timetable
for insert
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists timetable_update on public.timetable;
create policy timetable_update on public.timetable
for update
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()))
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists timetable_delete on public.timetable;
create policy timetable_delete on public.timetable
for delete
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists fees_select on public.fees;
create policy fees_select on public.fees
for select
using (
  public.is_super_admin()
  or school_id = public.current_school_id()
  or (
    public.current_role() = 'parent'
    and exists (
      select 1
      from public.students s
      where s.id = fees.student_id
        and s.parent_id = auth.uid()
    )
  )
);

drop policy if exists fees_write on public.fees;
create policy fees_write on public.fees
for insert
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists fees_update on public.fees;
create policy fees_update on public.fees
for update
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()))
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists fees_delete on public.fees;
create policy fees_delete on public.fees
for delete
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists notices_select on public.notices;
create policy notices_select on public.notices
for select
using (public.is_super_admin() or school_id = public.current_school_id());

drop policy if exists notices_write on public.notices;
create policy notices_write on public.notices
for insert
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists notices_update on public.notices;
create policy notices_update on public.notices
for update
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()))
with check (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists notices_delete on public.notices;
create policy notices_delete on public.notices
for delete
using (public.is_super_admin() or (public.current_role() = 'school_admin' and school_id = public.current_school_id()));

drop policy if exists ai_conversations_select on public.ai_conversations;
create policy ai_conversations_select on public.ai_conversations
for select
using (public.is_super_admin() or school_id = public.current_school_id() or user_id = auth.uid());

drop policy if exists ai_conversations_write on public.ai_conversations;
create policy ai_conversations_write on public.ai_conversations
for insert
with check (public.is_super_admin() or school_id = public.current_school_id() or user_id = auth.uid());

drop policy if exists ai_conversations_update on public.ai_conversations;
create policy ai_conversations_update on public.ai_conversations
for update
using (public.is_super_admin() or school_id = public.current_school_id() or user_id = auth.uid())
with check (public.is_super_admin() or school_id = public.current_school_id() or user_id = auth.uid());

drop policy if exists ai_conversations_delete on public.ai_conversations;
create policy ai_conversations_delete on public.ai_conversations
for delete
using (public.is_super_admin() or school_id = public.current_school_id() or user_id = auth.uid());