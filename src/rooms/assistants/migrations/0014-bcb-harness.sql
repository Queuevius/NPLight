-- LNP37d: the BCB is called the BCB harness (Tony, LNP37: "no one is gonna understand anything
-- better hearing bot council brain"). Changes the words in the saved notes and saved prompts,
-- only where the old words are still there.
update assistants_knowledge
set body = replace(body, 'Your BCB (Bot Council Brain, at needpedia.org/BCB)',
  'Your BCB harness (at needpedia.org/BCB)')
where body like '%Bot Council Brain%';
update assistants_prompts
set body = replace(body, 'BCB (Bot Council Brain)', 'BCB harness (BCB for short)')
where body like '%Bot Council Brain%';
