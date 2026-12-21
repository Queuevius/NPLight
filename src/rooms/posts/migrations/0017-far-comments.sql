-- The instance a comment was made on (LNP53): its address, or null when it was made here.
-- Comments made here go to the instance that keeps their post; ones made elsewhere never go
-- back there. Comments the old site sent before this existed are marked by markOldComments.
alter table posts_comments add column if not exists from_far text;
