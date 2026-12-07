-- Devices a person keeps signed in: their sessions never run out and never end with the browser.
alter table auth_devices add column if not exists keep boolean not null default false;
