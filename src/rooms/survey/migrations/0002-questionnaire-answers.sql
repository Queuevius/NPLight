-- The old site's sign-up questionnaire: a Questionnaire holds Questions, and each person's
-- Answer to a Question is kept here. The master admin's Answer page shows one of these.
create table if not exists survey_questionnaire_questions (
  id text primary key,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists survey_questionnaire_answers (
  id text primary key,
  person_id text not null,
  question_id text not null references survey_questionnaire_questions (id) on delete cascade,
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
