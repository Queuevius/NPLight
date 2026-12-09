-- Whether this copy takes in posts sent by other copies through a webhook. On by default,
-- as the old site's WebhookSetting.webhook_receiving_enabled? was.
create table if not exists webhooks_api_settings (
  key text primary key,
  value text not null
);
