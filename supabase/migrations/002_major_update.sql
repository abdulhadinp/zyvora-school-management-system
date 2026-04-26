-- Class-scoped student enrollment and year consistency
-- This migration is additive and RLS-safe.

alter table public.students
  add column if not exists class_id uuid references public.classes(id) on delete set null,
  add column if not exists academic_year text;

-- Backfill class_id / academic_year using existing grade+section data.
with candidate_classes as (
  select
    s.id as student_id,
    c.id as class_id,
    c.academic_year,
    row_number() over (
      partition by s.id
      order by c.created_at desc, c.academic_year desc
    ) as row_rank
  from public.students s
  join public.classes c
    on c.school_id = s.school_id
   and c.grade = s.grade
   and coalesce(c.section, '') = coalesce(s.section, '')
)
update public.students s
set
  class_id = cc.class_id,
  academic_year = cc.academic_year
from candidate_classes cc
where cc.row_rank = 1
  and cc.student_id = s.id
  and (s.class_id is null or s.academic_year is null);

create index if not exists students_class_id_idx on public.students (class_id);
create index if not exists students_academic_year_idx on public.students (school_id, academic_year);
create index if not exists students_school_class_year_idx on public.students (school_id, class_id, academic_year);

create or replace function public.sync_student_class_context()
returns trigger
language plpgsql
as $$
declare
  class_row public.classes%rowtype;
begin
  if new.class_id is null then
    return new;
  end if;

  select * into class_row
  from public.classes c
  where c.id = new.class_id;

  if class_row.id is null then
    raise exception 'Invalid class_id on students record';
  end if;

  if class_row.school_id <> new.school_id then
    raise exception 'Student school_id must match class school_id';
  end if;

  new.grade := class_row.grade;
  new.section := class_row.section;
  new.academic_year := class_row.academic_year;

  return new;
end;
$$;

drop trigger if exists students_sync_class_context on public.students;
create trigger students_sync_class_context
before insert or update on public.students
for each row execute procedure public.sync_student_class_context();

-- Optional uniqueness for roll numbers within class+year context.
create unique index if not exists students_roll_no_class_scope_idx
  on public.students (school_id, class_id, roll_no)
  where roll_no is not null and class_id is not null;
