-- The User Survey, as on the old site: questions the admins write, each with answers to pick
-- from (if any) and a comment box. Each time someone saves the survey is one feedback.
create table if not exists survey_questions (
  id text primary key,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists survey_options (
  id text primary key,
  question_id text not null references survey_questions (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists survey_feedbacks (
  id text primary key,
  person_id text not null,
  created_at timestamptz not null default now()
);

create table if not exists survey_answers (
  id text primary key,
  feedback_id text not null references survey_feedbacks (id) on delete cascade,
  question_id text not null references survey_questions (id) on delete cascade,
  option_id text references survey_options (id) on delete set null,
  comment text not null default '',
  created_at timestamptz not null default now()
);
