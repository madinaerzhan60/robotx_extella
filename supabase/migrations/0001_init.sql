begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  robot_name text not null default 'Robo',
  language text not null default 'ru' check (language in ('kk','ru','en')),
  voice_enabled boolean not null default true,
  text_size text not null default 'normal' check (text_size in ('normal','large')),
  high_contrast boolean not null default false,
  reduced_motion boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text,
  due_at timestamptz,
  remind_at timestamptz,
  priority text not null default 'medium' check (priority in ('low','medium','high')),
  status text not null default 'todo' check (status in ('todo','done')),
  source text not null default 'manual' check (source in ('manual','ai')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New conversation',
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  language text not null check (language in ('kk','ru','en')),
  emotion text check (emotion in ('happy','sleepy','listening','thinking','speaking','focus')),
  created_at timestamptz not null default now(),
  foreign key (conversation_id, user_id) references public.conversations(id, user_id) on delete cascade
);
create table public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 300),
  category text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.pomodoro_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_minutes integer not null check (duration_minutes between 1 and 120),
  type text not null check (type in ('work','break')),
  completed boolean not null default false,
  check (ended_at is null or ended_at >= started_at)
);
create table public.robot_commands (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  command jsonb not null,
  status text not null check (status in ('accepted','rejected','executed','stopped')),
  reason text,
  created_at timestamptz not null default now()
);

create index tasks_user_due_idx on public.tasks(user_id, status, due_at);
create index tasks_user_remind_idx on public.tasks(user_id, remind_at) where remind_at is not null;
create index conversations_user_created_idx on public.conversations(user_id, created_at desc);
create index messages_conversation_created_idx on public.messages(conversation_id, created_at);
create index messages_user_idx on public.messages(user_id);
create index memories_user_created_idx on public.memories(user_id, created_at desc, id desc);
create index pomodoro_user_started_idx on public.pomodoro_sessions(user_id, started_at desc);
create index robot_commands_user_created_idx on public.robot_commands(user_id, created_at desc);

alter table public.profiles enable row level security;
create policy own_profile on public.profiles for all to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

do $$
declare table_name text;
begin
  foreach table_name in array array['tasks','conversations','messages','memories','pomodoro_sessions','robot_commands']
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('create policy own_rows on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', table_name);
  end loop;
end $$;

create function public.set_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;
create trigger tasks_updated before update on public.tasks for each row execute function public.set_updated_at();
create trigger memories_updated before update on public.memories for each row execute function public.set_updated_at();

create function public.create_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, display_name) values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  return new;
end $$;
create trigger auth_user_created after insert on auth.users for each row execute function public.create_profile();
insert into public.profiles(id) select id from auth.users on conflict (id) do nothing;

create function public.prune_memories() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Serialize inserts for one account so concurrent writes cannot bypass the limit.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  delete from public.memories where id in (
    select id from public.memories where user_id = new.user_id
    order by created_at desc, id desc offset 50
  );
  return new;
end $$;
create trigger memories_limit after insert on public.memories for each row execute function public.prune_memories();
revoke execute on function public.create_profile() from public, anon, authenticated;
revoke execute on function public.prune_memories() from public, anon, authenticated;

commit;
