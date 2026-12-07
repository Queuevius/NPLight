-- Each person's time zone for their daily email. Empty until they save Settings once.
alter table notifications_daily add column if not exists tz text;
