-- Running summary of long conversations (see lib/ai/context.ts planHistory).
-- /api/chat still works without it, but then re-summarizes long conversations on every turn (one extra AI call).
alter table public.conversations
  add column if not exists summary text check (summary is null or char_length(summary) <= 2000),
  add column if not exists summary_upto integer not null default 0 check (summary_upto >= 0);
