-- LNP35: a style sheet a person uploads for their own look (kept checked), and stronger lines.
alter table notifications_looks add column if not exists sheet text not null default '';
alter table notifications_looks add column if not exists lines boolean not null default false;
