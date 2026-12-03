create table discussion_comments (
  id uuid primary key,
  target text not null,
  author_id text not null references "user"(id) on delete cascade,
  request_id uuid not null,
  body text not null check (length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  hidden boolean not null default false,
  unique (author_id, target, request_id)
);
create index discussion_visible_order on discussion_comments (target, created_at desc, id desc)
  where deleted_at is null and not hidden;

create table discussion_target_likes (
  target text not null,
  user_id text not null references "user"(id) on delete cascade,
  primary key (target, user_id)
);
create table discussion_comment_likes (
  comment_id uuid not null references discussion_comments(id) on delete cascade,
  user_id text not null references "user"(id) on delete cascade,
  primary key (comment_id, user_id)
);
create table discussion_reports (
  id uuid primary key,
  comment_id uuid not null references discussion_comments(id) on delete cascade,
  reporter_id text not null references "user"(id) on delete cascade,
  reason text not null check (length(reason) between 1 and 300),
  created_at timestamptz not null default now(),
  unique (comment_id, reporter_id)
);
create table discussion_moderation_history (
  id bigint generated always as identity primary key,
  comment_id uuid not null references discussion_comments(id) on delete cascade,
  moderator_id text references "user"(id) on delete set null,
  hidden boolean not null,
  created_at timestamptz not null default now()
);
create table discussion_rate_limits (
  user_id text primary key references "user"(id) on delete cascade,
  minute_start timestamptz not null,
  attempts integer not null
);
