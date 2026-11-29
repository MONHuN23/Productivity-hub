-- 0001_initial_schema.sql — ProductivityHub Phase 1 (9 tables, RLS on all).
-- No auth.users triggers, no Storage buckets, no custom RPCs (only a plain
-- updated_at trigger function). Needs Postgres 15+ for the column list in
-- "on delete set null (col)"; the hosted project runs 17.
--
-- Cross-tenant guard: every parent table has unique (id, user_id), and every
-- link points at its parent through a composite (parent_id, user_id) FK, with
-- user_id NOT NULL so the FK is always checked. With the RLS check
-- user_id = auth.uid(), a row can only link to rows of the same user. FK checks
-- ignore RLS, so the guard holds although the policies never read the parent.
--
-- Unique keys on child tables lead with user_id, so a unique violation can
-- never reveal another user's rows, and they double as the FK indexes.
--
-- Grants: on this project, tables created by postgres give anon and
-- authenticated no select/insert/update/delete by default (only truncate,
-- references, trigger, maintain). Each table revokes everything from both
-- roles and grants authenticated exactly the four DML privileges. A later
-- migration that adds a table must do the same.

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

create table public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  week_starts_on smallint not null default 1 check (week_starts_on in (0,1)),
  ai_provider text not null default 'gemini' check (ai_provider in ('gemini','openai')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.life_areas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  color text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name),
  unique (id, user_id)
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  life_area_id uuid not null,
  title text not null check (char_length(title) between 1 and 200),
  status text not null default 'active' check (status in ('active','completed','archived')),
  target_date date,
  progress_mode text not null default 'auto' check (progress_mode in ('auto','manual')),
  manual_progress smallint check (manual_progress between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (life_area_id, user_id) references public.life_areas(id, user_id) on delete restrict
);

-- days_of_week: 0 = Sunday … 6 = Saturday (JavaScript / date-fns getDay).
create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  schedule_type text not null check (schedule_type in ('fixed_days','weekly_target')),
  days_of_week smallint[] check (days_of_week <@ array[0,1,2,3,4,5,6]::smallint[]),
  target_per_week smallint check (target_per_week between 1 and 7),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  -- Each schedule type needs its own field, so streak math never sees a habit
  -- without a schedule. The other field is ignored, not forbidden.
  check (
    (schedule_type = 'fixed_days' and days_of_week is not null and cardinality(days_of_week) > 0)
    or (schedule_type = 'weekly_target' and target_per_week is not null)
  )
);

create table public.habit_goals (
  habit_id uuid not null,
  goal_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, habit_id, goal_id),
  foreign key (habit_id, user_id) references public.habits(id, user_id) on delete cascade,
  foreign key (goal_id, user_id) references public.goals(id, user_id) on delete cascade
);

create table public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  habit_id uuid not null,
  completed_date date not null,
  created_at timestamptz not null default now(),
  unique (user_id, habit_id, completed_date),
  foreign key (habit_id, user_id) references public.habits(id, user_id) on delete cascade
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  goal_id uuid,
  life_area_id uuid,
  title text not null check (char_length(title) between 1 and 200),
  status text not null default 'active' check (status in ('active','completed','archived')),
  target_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (goal_id, user_id) references public.goals(id, user_id) on delete set null (goal_id),
  foreign key (life_area_id, user_id) references public.life_areas(id, user_id) on delete set null (life_area_id)
);

create table public.project_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid not null,
  filename text not null check (char_length(filename) between 1 and 255),
  file_type text not null check (file_type in ('md','txt','pdf')),
  -- SHA-256 of the uploaded file, lowercase hex (the unchanged short-circuit key).
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  -- Same 10 MB cap as the upload limit.
  raw_text text not null check (octet_length(raw_text) <= 10485760),
  last_summary text,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, project_id, filename),
  unique (id, user_id),
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete cascade
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  status text not null default 'todo' check (status in ('todo','in_progress','done','archived')),
  priority text not null default 'medium' check (priority in ('low','medium','high')),
  due_date date,
  completed_at timestamptz,
  goal_id uuid,
  project_id uuid,
  milestone_label text,
  source_document_id uuid,
  source_fingerprint text,
  source_excerpt text,
  source_location text,
  last_synced_status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (goal_id, user_id) references public.goals(id, user_id) on delete set null (goal_id),
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete set null (project_id),
  foreign key (source_document_id, user_id) references public.project_documents(id, user_id) on delete set null (source_document_id)
);

-- Indexes. Every FK is covered by an index whose leading columns are the FK
-- columns (some by the unique keys above): habit_goals, habit_logs and
-- project_documents need no extra index for their (parent_id, user_id) FKs.
create index life_areas_user_sort_idx on public.life_areas (user_id, sort_order);
create index goals_user_status_idx on public.goals (user_id, status);
create index goals_life_area_idx on public.goals (life_area_id, user_id);
create index habits_user_idx on public.habits (user_id);
create index habit_goals_goal_idx on public.habit_goals (goal_id, user_id);
create index habit_logs_user_date_idx on public.habit_logs (user_id, completed_date);
create index projects_user_status_idx on public.projects (user_id, status);
create index projects_goal_idx on public.projects (goal_id, user_id);
create index projects_life_area_idx on public.projects (life_area_id, user_id);
create index tasks_user_status_due_idx on public.tasks (user_id, status, due_date);
create index tasks_goal_idx on public.tasks (goal_id, user_id);
create index tasks_project_fingerprint_idx on public.tasks (project_id, user_id, source_fingerprint);
create index tasks_source_document_idx on public.tasks (source_document_id, user_id);

-- updated_at triggers (habit_goals and habit_logs are insert/delete rows without updated_at)
do $$
declare t text;
begin
  foreach t in array array['user_settings','life_areas','goals','habits','projects','project_documents','tasks'] loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- Grants and RLS: owner-only CRUD for authenticated on every table, nothing for anon.
do $$
declare t text;
begin
  foreach t in array array['user_settings','life_areas','goals','habits','habit_goals','habit_logs','projects','project_documents','tasks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', t || '_delete_own', t);
  end loop;
end $$;
