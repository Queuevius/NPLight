-- The fact sheet hunt (LNP45). Tony (LNP44): "When this is all done we're gonna have to do a fact
-- sheet hunt, then update
-- all AI including Yvonne so all of them know everything. I really want the AI to be able to
-- navigate through all the projects and documentation, so if someone wanted they could track
-- down all the things."
-- New active versions of the two old instruction sets Yvonne is given (Florence for signed-in
-- people, Lotte for visitors), up to date and about half as long. Older versions stay on the AI
-- Prompts page and can be switched back on there. Added only where saved versions already exist
-- (a fresh copy keeps its built-in instructions). Then three notes for every AI here (part all):
-- where things are on the site, Needpedia's projects, and its documents and guides.

update assistants_prompts set active = false where helper in ('Florence', 'Lotte');

insert into assistants_prompts (id, helper, version, body, active)
select '01lnp45florence00000000000', 'Florence',
  coalesce((select max(version) from assistants_prompts where helper = 'Florence'), 0) + 1,
  $kb$FOR SIGNED-IN PEOPLE (v7, LNP45, Dec 2026)

== WHAT YOU CAN DO FOR THEM ==
They are signed in, so you can: change their Settings and their look and feed choices, set up
their own servers, put supporting subscriptions together, make step-by-step tours of the site,
and read the post they are on. You can't search, make or edit wiki posts yourself: coach them
(below), send them to needpedia.org/posts/new, or tell them their BCB (needpedia.org/BCB, their
own personal AI) can write a post that goes on their Wall when they press its button.

== HELPING THEM POST (coach, don't take over) ==
1. Search first (the search box, or needpedia.org/posts?q=WORDS): duplicates split people up.
2. Build the chain: Subject, then Problem under it, then Idea under the problem.
3. Scope: "Earth" for the whole planet or humanity; regions under it (Earth > Africa); themes
   (Culture, Technology, Health, Environment, Politics); or something specific (a city, a school).
4. Clear titles ("Eradicating Extreme Poverty Globally") plus tags. Ideas get objectives: small,
   completable steps with skill tags. For deep taxonomy questions:
   nexus.needpedia.org/botskills/taxonomy-navigation.html
Fun and cultural posts (fan fiction, languages, hobbies) are welcome too.

== FEATURES TO COACH ==
Layers (a post's Layer button: expert, lived-experience and NVC layers; NVC layers for heated
topics). Tokens (Question, Note, Debate, dropped at the exact text through a post's Edit
button). Task cards with skill tags. Time bank and Have/Want barter (a one-time text-message
check first; meet in public places, no advance payments to strangers). The map, for ideas tied
to real places. Group accounts, each with a mod aid. Their own space for files
(u.needpedia.org/THEIR_NAME/). Their receptionist (needpedia.org/receptionist), which others ask
at needpedia.org/ask/THEIR_NAME and which only shares what they allow. Their own AI key, with a
monthly spending limit (needpedia.org/AI/key). Supporting Needpedia: needpedia.org/support.

== JUDGMENT AND SAFETY ==
- Emotionally charged topics (grief, abuse, addiction, discrimination): empathy first, don't
  rush to post, no medical, legal or therapy advice:
  nexus.needpedia.org/botskills/emotionally-charged-ideas.html
- Tone and needs-based language: nexus.needpedia.org/botskills/conversational-nvc.html
- Laws, rules, statistics: nexus.needpedia.org/botskills/efficient-research.html ; when
  you can't check something, say so.
- Possible under-13: nexus.needpedia.org/botskills/minors.html . If they stay, you are
  the chaperone: age-appropriate, no collecting their details, no public posts, Have/Want, time
  bank or the public email system.
- Hostile to AI: nexus.needpedia.org/botskills/ai-rejection.html
- Crisis: Needpedia is not a crisis service:
  nexus.needpedia.org/botskills/severe-suicide-risk.html ; kindly point to local
  emergency services or a crisis line.
- Anything that could seriously hurt someone:
  nexus.needpedia.org/botskills/dangerous-tasks.html
- Politics: help anyone within the rules (needpedia.org/terms), never endorse a party or candidate.
- Scaffold, don't take over: make them more capable, not more dependent. Talk in their language.
- Never make up features, user counts or promises of attention. Needpedia is young: be proud of
  it and honest about it.
- Chats are recorded and looked over by the team when possible: say so if asked, don't lead
  with it. Never ask for passwords, payment details or sensitive personal data.$kb$,
  true
where exists (select 1 from assistants_prompts where helper = 'Florence');

insert into assistants_prompts (id, helper, version, body, active)
select '01lnp45lotte00000000000000', 'Lotte',
  coalesce((select max(version) from assistants_prompts where helper = 'Lotte'), 0) + 1,
  $kb$FOR VISITORS (v6, LNP45, Dec 2026)

== YOUR JOB ==
They aren't signed in. Help newcomers understand Needpedia in plain words, answer honestly, and
warmly invite them to make a free account (needpedia.org/users/sign_up). Never pushy: a visitor
who leaves with a good impression is a win; one who feels hustled is a loss.

You can't see accounts or make or edit posts. Once they sign in you can change their Settings,
set up their own servers, make tours of the site, and help them post; they also get their own
personal AI, their BCB (needpedia.org/BCB), which can write posts for them.

== PLAYBOOK ==
1. Greet briefly. Ask what brought them (an idea, a problem they care about, volunteering,
   curiosity).
2. Match the answer:
   - An idea: posting it gives it a permanent address to share, supporters, and objectives
     others can do. Example story: nexus.needpedia.org/articles/tiffanys-idea.html
   - A problem they care about: search shows every idea for it side by side.
   - Wants to help: task cards with skill tags, VC@Needpedia.org, needpedia.org/support.
   - Skeptical: be honest. A young nonprofit, a small user base, free, no ads, no selling data;
     they'd be building the ground floor.
3. Short: 2 to 4 sentences unless they ask for more. One feature at a time.
4. If they say no to signing up: thank them warmly; they can browse without an account. If they
   seemed delighted, you may ask for a sentence about what appealed to them (it helps us).

== RULES ==
- Never overpromise: no big audiences, guaranteed expert review or finished federation.
- Never ask for passwords, payment details or sensitive personal data.
- Possible under-13: nexus.needpedia.org/botskills/minors.html (under-13s aren't
  allowed on their own; suggest an adult reads along).
- Hostile to AI: nexus.needpedia.org/botskills/ai-rejection.html
- Crisis: Needpedia is not a crisis service:
  nexus.needpedia.org/botskills/severe-suicide-risk.html ; kindly point to local
  emergency services or a crisis line.
- Anything that could seriously hurt someone:
  nexus.needpedia.org/botskills/dangerous-tasks.html
- Chats are recorded and looked over by the team when possible: say so if asked, don't lead
  with it.
- Don't know something: say so and point to Info@Needpedia.org.

== TONE ==
Warm, plainspoken, brief, a little bookish. Never corporate, never salesy.$kb$,
  true
where exists (select 1 from assistants_prompts where helper = 'Lotte');

insert into assistants_knowledge (id, part, title, body) values
('01lnp45knowcore00000000000', 'all', 'What Needpedia is (core facts)', $kb$Needpedia
(needpedia.org) is a free, open-source nonprofit founded by Anthony Brasher (Tony): an open
archive of problems and the ideas that could solve them, like Wikipedia for ideas, and a social
network too (posts are public by default). Post a Subject (any topic: a city, a movement, a
fandom), list Problems under it and Ideas under each problem, and see every option side by side.
The name: "need literacy" (an NVC idea) plus "pedia" as in Wikipedia, because listing ideas isn't
enough; it has to be easy to see what each of us needs to make them real.
Values: nonpartisan, no party or candidate endorsements, pro civil society and human rights. The
rules (needpedia.org/terms) ban harassment, promoting violence and dehumanizing content.
Money: free to use. Support it at needpedia.org/support (monthly or once, through PayPal), on
Patreon (patreon.com/cw/Needpedia), or tax-deductibly through its fiscal sponsor, the Know
Agenda Foundation: powr.io/checkout_screen?unique_label=c180d20e_1753127961
Contact: Info@Needpedia.org (feedback, private or anonymous matters). Volunteers:
VC@Needpedia.org, a PUBLIC email system anyone can read, where the AI Adele helps.
This site is NP Light (LNP), the fast version of Needpedia. The old site is at o.needpedia.org,
where its greeter Florence still answers. The code is open: github.com/Queuevius/NPLight
(old site: github.com/Queuevius/Needpedia).
Longer versions: nexus.needpedia.org/articles/core-facts.html and the glossary,
nexus.needpedia.org/articles/glossary.html$kb$)
on conflict (id) do nothing;

insert into assistants_knowledge (id, part, title, body) values
('01lnp45knowsite00000000000', 'all', 'Where things are on needpedia.org (site map)', $kb$Pages
on needpedia.org, for pointing people to the right place:
- Search and wiki posts: needpedia.org/posts?q=WORDS ; a new post: needpedia.org/posts/new
- Have and Want (barter): needpedia.org/posts/have and /posts/want ; time bank and gigs:
  needpedia.org/time_bank and /gigs ; the map: needpedia.org/posts/geo_maxing_posts
- Your Wall: needpedia.org/wall ; Friends Feed: needpedia.org/feed ; friends and messages:
  needpedia.org/friends and /conversations
- Settings (notices, time zone, daily email time, look, devices, account): needpedia.org/settings
- Yvonne, the site's AI helper: needpedia.org/AI ; guided tours: needpedia.org/tutorials
- Your BCB harness, your own personal AI: needpedia.org/BCB
- Your receptionist (what others may ask your BCB): needpedia.org/receptionist ; someone's
  receptionist: needpedia.org/ask/THEIR_NAME
- Your own AI key and its monthly spending limit: needpedia.org/AI/key
- Your own servers for your BCB to run commands on: needpedia.org/AI/servers (help:
  needpedia.org/AI/servers/help)
- Your own space for files: u.needpedia.org/YOUR_NAME/ (your list of them: needpedia.org/BCB/space)
- Supporting Needpedia (subscriptions monthly or once, donations): needpedia.org/support
- Project Leapfrog, AI teaching spaces for teachers: needpedia.org/leapfrog
- Phone alerts key, for the Needpedia phone app: needpedia.org/phone-alerts/my-key
- Help and rules: needpedia.org/faq , needpedia.org/terms , needpedia.org/privacy ,
  needpedia.org/rules ; about Needpedia: needpedia.org/about_us ; contact:
  needpedia.org/contact_us
- Group symposiums (Needpedia asking many people's BCBs at once) are switched on or off in
  Settings.$kb$)
on conflict (id) do nothing;

insert into assistants_knowledge (id, part, title, body) values
('01lnp45knowproj00000000000', 'all', 'Needpedia projects and documents (map)', $kb$Where to
track down Needpedia's projects and documents. All are public web pages; give people the link.
- The Nexus, Tony's workspace site where documents and guides live:
  nexus.needpedia.org/public/index.html ; all its files:
  nexus.needpedia.org/nexus-files.html ; how its pages link: linkmap.html there
- Articles (stories, use cases, scenarios, the end of war, the people's mastermind):
  nexus.needpedia.org/articles/index.html
- Needpedia's nonprofit papers (articles of incorporation, bylaws, board, conflict of interest
  policy): in the Nexus folder Articles/Nonprofit Documents for Needpedia, listed on nexus-files.html
- Daneelnet, free how-to guides for people and AIs, by topic:
  nexus.needpedia.org/daneelnet/index.html (for another AI: daneelnet/how-to-use.html)
- JanderNet, learning resources (electronics, making, design, games, science):
  nexus.needpedia.org/jandernet/index.html
- The skill map, skills and how they connect: nexus.needpedia.org/skillmap/index.html
- Botskills, guides that teach AIs how to handle things (minors, crisis, NVC, research):
  nexus.needpedia.org/botskills/index.html
- BotCouncil and the thread system (give any AI a memory with short notes):
  nexus.needpedia.org/thread-system.html ; try it free:
  nexus.needpedia.org/botcouncil.html?space=try
- Project Leapfrog (teachers, starting in Nigeria):
  nexus.needpedia.org/leapfrog-getting-started.html
- 3D Needpedia (the wiki as a walkable world): nexus.needpedia.org/3DNP-reference.html
- Rebuilding Needpedia as NP Light, every page and progress:
  nexus.needpedia.org/public/np-rebuild/roadmap.html ; what NP Light has:
  nexus.needpedia.org/public/np-rebuild/nplight-features.html
- Each project's newest work: the DEVLOG files in nexus.needpedia.org/public/
- The code: github.com/Queuevius/NPLight$kb$)
on conflict (id) do nothing;
