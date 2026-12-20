-- Paying once instead of monthly (LNP44b). Tony: "I guess we should give users an option to make
-- a 1 time payment too. Same tile." Server space paid once is raised until ends_at.
alter table assistants_subscriptions add column if not exists often text not null default 'monthly'
  check (often in ('monthly', 'once'));
alter table assistants_subscriptions add column if not exists ends_at timestamptz;
