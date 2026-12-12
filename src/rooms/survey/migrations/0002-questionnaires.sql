-- The questionnaires, as on the old site's master admin Questionnaires pages: a named set of
-- survey questions. Each row is one questionnaire an admin wrote.
create table if not exists survey_questionnaires (
  id text primary key,
  name text not null default '',
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
