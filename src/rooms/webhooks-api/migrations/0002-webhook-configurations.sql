-- Webhook configurations: the outside addresses the old site's master admin Webhook
-- Configurations page listed, one row per webhook. The old site's webhook_configurations
-- rows are these; the master admin page lists them with their address and when they were made.
create table if not exists webhooks_api_configurations (
  id text primary key,
  url text not null,
  at timestamptz not null default now()
);
