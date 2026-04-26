-- Advanced school operations: class capacity, year rollover tracking, and notifications/audit fallback

alter table public.classes
  add column if not exists class_capacity integer not null default 40,
  add column if not exists warning_threshold_percent integer not null default 85;

alter table public.classes
  drop constraint if exists classes_class_capacity_check,
  add constraint classes_class_capacity_check check (class_capacity between 1 and 200);

alter table public.classes
  drop constraint if exists classes_warning_threshold_check,
  add constraint classes_warning_threshold_check check (warning_threshold_percent between 50 and 100);

create index if not exists classes_school_academic_year_idx on public.classes (school_id, academic_year);

create table if not exists public.academic_year_rollovers (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  source_academic_year text not null,
  target_academic_year text not null,
  initiated_by uuid references public.users(id) on delete set null,
  promoted_classes_count integer not null default 0,
  promoted_students_count integer not null default 0,
  skipped_classes_count integer not null default 0,
  notes text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (school_id, source_academic_year, target_academic_year, created_at)
);

create index if not exists academic_year_rollovers_school_id_idx on public.academic_year_rollovers (school_id);
create index if not exists academic_year_rollovers_source_target_idx on public.academic_year_rollovers (school_id, source_academic_year, target_academic_year);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  action text not null,
  table_name text not null,
  record_id uuid,
  old_values jsonb,
  new_values jsonb,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  recipient_id uuid not null references public.users(id) on delete cascade,
  title text not null,
  message text,
  type text not null,
  related_id uuid,
  is_read boolean default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_school_id_idx on public.notifications (school_id);
create index if not exists notifications_recipient_id_idx on public.notifications (recipient_id);
create index if not exists notifications_is_read_idx on public.notifications (is_read);

alter table public.academic_year_rollovers enable row level security;
alter table public.audit_logs enable row level security;
alter table public.notifications enable row level security;

drop policy if exists academic_year_rollovers_select on public.academic_year_rollovers;
create policy academic_year_rollovers_select on public.academic_year_rollovers
for select
using (public.is_super_admin() or school_id = public.current_school_id());

drop policy if exists academic_year_rollovers_insert on public.academic_year_rollovers;
create policy academic_year_rollovers_insert on public.academic_year_rollovers
for insert
with check (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
);

drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
for select
using (public.is_super_admin() or school_id = public.current_school_id());

drop policy if exists audit_logs_insert on public.audit_logs;
create policy audit_logs_insert on public.audit_logs
for insert
with check (
  public.is_super_admin()
  or (public.current_role() in ('school_admin', 'teacher') and school_id = public.current_school_id())
);

drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
for select
using (
  public.is_super_admin()
  or school_id = public.current_school_id()
  or recipient_id = auth.uid()
);

drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications
for insert
with check (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
);

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
for update
using (
  public.is_super_admin()
  or recipient_id = auth.uid()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
)
with check (
  public.is_super_admin()
  or recipient_id = auth.uid()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
);

drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications
for delete
using (
  public.is_super_admin()
  or (public.current_role() = 'school_admin' and school_id = public.current_school_id())
);
