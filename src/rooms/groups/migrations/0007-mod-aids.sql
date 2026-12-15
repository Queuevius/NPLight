-- Each group's mod aid (LNP27): the AI helper the people who run the group get. No row means
-- the starting choices: on, abusive comments hidden, no automatic replies, updates once a day.
-- Abuse: hide (hide at once), hold (every new comment waits until the mod aid read it) or
-- tell (leave it up, tell the admins). Replies: off, draft (an admin sends it) or send.
-- Updates: off, each (right away) or daily. Told_at is when the admins last got a daily notice.
create table if not exists groups_aids (
  group_id text primary key references groups_groups (id) on delete cascade,
  turned_on boolean not null default true,
  abuse text not null default 'hide' check (abuse in ('hide', 'hold', 'tell')),
  replies text not null default 'off' check (replies in ('off', 'draft', 'send')),
  updates text not null default 'daily' check (updates in ('off', 'each', 'daily')),
  guard_links boolean not null default true,
  guard_floods boolean not null default true,
  told_at timestamptz not null default now()
);

-- The group's own instructions for its mod aid, written by the people who run it.
create table if not exists groups_aid_rules (
  id text primary key,
  group_id text not null references groups_groups (id) on delete cascade,
  title text not null,
  body text not null,
  at timestamptz not null default now()
);
create index if not exists groups_aid_rules_group_idx on groups_aid_rules (group_id, at);

-- People a group blocked: its mod aid keeps their comments out of the group's space.
create table if not exists groups_aid_blocks (
  group_id text not null references groups_groups (id) on delete cascade,
  person_id text not null,
  at timestamptz not null default now(),
  primary key (group_id, person_id)
);

-- What a group's mod aid did and noticed. Kind: hidden, flagged (left up), released (let in),
-- put-back, reply (status waiting, sent or dropped) or note. Told: the admins heard of it.
create table if not exists groups_aid_log (
  id text primary key,
  group_id text not null references groups_groups (id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null,
  comment_id text,
  post_number text not null default '',
  person_id text,
  said text not null default '',
  reason text not null default '',
  reply text not null default '',
  status text not null default '',
  told boolean not null default false
);
create index if not exists groups_aid_log_group_idx on groups_aid_log (group_id, at desc);
create index if not exists groups_aid_log_untold_idx on groups_aid_log (group_id) where not told;

-- How much each group's mod aid read each day, and what it cost, so a flood of comments
-- cannot run up a big AI bill. Needpedia pays (Tony, LNP27).
create table if not exists groups_aid_usage (
  group_id text not null,
  day date not null,
  readings integer not null default 0,
  cost double precision not null default 0,
  primary key (group_id, day)
);

-- Where the mod aids have read up to.
create table if not exists groups_aid_state (
  name text primary key,
  value text not null
);

-- People who have seen the pop-up that tells them about mod aids.
create table if not exists groups_aid_greeted (
  person_id text primary key,
  at timestamptz not null default now()
);
