-- The bridge to the old Needpedia (o.needpedia.org): its key and when it last reported.
create table if not exists bridge_state (
  name text primary key,
  value text not null
);
