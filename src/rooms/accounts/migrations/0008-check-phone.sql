-- The one-time check is now a code texted to a phone: the number it went to. One number
-- passes the check for one account only.
alter table accounts_checks add column if not exists phone text;
