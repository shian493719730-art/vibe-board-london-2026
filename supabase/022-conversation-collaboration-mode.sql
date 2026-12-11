alter table public.vibe_threads add column if not exists collaboration_mode text not null default 'auto' check(collaboration_mode in ('auto','coordinator','review'));
