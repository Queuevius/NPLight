-- What each person wants to hear about a post they track.
alter table notifications_tracks add column if not exists edits boolean not null default true;
alter table notifications_tracks add column if not exists layers boolean not null default true;
alter table notifications_tracks add column if not exists related boolean not null default true;
