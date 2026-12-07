-- When a person deleted their account. Their wiki posts stay, shown as by "Deleted account".
alter table accounts_people add column if not exists deleted_at timestamptz;
