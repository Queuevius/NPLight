-- Locking an account after five wrong passwords in a row, as on the old site. It opens again
-- after an hour, or by the link emailed when it locked. The link's code is kept only as a hash.
alter table auth_logins add column if not exists failed_attempts integer not null default 0;
alter table auth_logins add column if not exists locked_at timestamptz;
alter table auth_logins add column if not exists unlock_hash text;
