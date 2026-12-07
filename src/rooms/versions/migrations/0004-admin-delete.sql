-- When an admin destroyed an old version, on the Flags or Deletion Requests page. The row
-- stays, hidden for good, as the admin Destroy on posts does.
alter table versions_versions add column if not exists removed_at timestamptz;
