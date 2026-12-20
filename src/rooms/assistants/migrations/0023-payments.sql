-- Monthly payments through PayPal (LNP44). Each subscription keeps its PayPal subscription ID,
-- when it was last paid, how many months were paid, and when PayPal was last asked about it.
alter table assistants_subscriptions add column if not exists paypal_id text;
alter table assistants_subscriptions add column if not exists paid_at timestamptz;
alter table assistants_subscriptions add column if not exists paid_months integer not null default 0;
alter table assistants_subscriptions add column if not exists checked_at timestamptz;
create unique index if not exists assistants_subscriptions_paypal
  on assistants_subscriptions (paypal_id) where paypal_id is not null;
-- The one PayPal plan people buy a quantity of ($1 a month each), made the first time.
create table if not exists assistants_pay_plans (
  name text primary key,
  plan_id text not null,
  at timestamptz not null default now()
);
