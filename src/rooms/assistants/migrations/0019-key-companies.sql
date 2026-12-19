-- Own keys of many AI companies (LNP41b): which company, the model picked, and the models
-- the key can use (one a line). Keys saved before this are OpenRouter's or Anthropic's.
alter table assistants_own_keys add column if not exists company text not null default '';
alter table assistants_own_keys add column if not exists model text not null default '';
alter table assistants_own_keys add column if not exists models text not null default '';
update assistants_own_keys set company = 'anthropic' where company = '' and ai_key like 'sk-ant-%';
update assistants_own_keys set company = 'openrouter' where company = '';

-- Group symposiums (LNP41b): people who chose to stay out. Everyone else is in.
create table if not exists assistants_group_symposium_out (
  person_id text primary key,
  at timestamptz not null default now()
);
