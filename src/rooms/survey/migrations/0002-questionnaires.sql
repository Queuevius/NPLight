-- Questionnaires, as the old master admin Questionnaires list: a title, whether it is active,
-- and the questions it holds. The old site kept these in its questionnaires and questions
-- tables; here they live in the survey room, whose tables all start with survey_.
create table if not exists survey_questionnaires (
  id text primary key,
  title text not null default '',
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table survey_questions add column if not exists questionnaire_id text
  references survey_questionnaires (id) on delete cascade;
