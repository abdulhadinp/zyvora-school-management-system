do $$ begin
  create type public.school_date_format as enum ('ad', 'bs');
exception
  when duplicate_object then null;
end $$;

alter table public.schools
  add column if not exists date_format public.school_date_format not null default 'ad';

update public.schools
set date_format = 'ad'
where date_format is null;