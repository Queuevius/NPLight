-- Checkback dates (LNP45d). Tony: "Anyone who made a post or group should get notifications when
-- these dates are expired without the task getting done, that link to the task card." The date
-- they were last told about, so each date is told once.
alter table task_cards_tasks add column if not exists checkback_told date;
