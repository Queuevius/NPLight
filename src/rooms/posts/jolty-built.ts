// What Tony built on NP Light, one item a build session (LNP1 on), from the commit history.
// Jolty covers these one a day. Each new session adds its own line here (docs/jolty.md).
export type Built = { key: string; day: string; words: string };

export const BUILT: Built[] = [
  {
    key: "LNP1",
    day: "2026-12-06",
    words: "Have and Want pages as on needpedia.org",
  },
  {
    key: "LNP2",
    day: "2026-12-06",
    words: "Wall, Feed and Social media posts as on needpedia.org",
  },
  {
    key: "LNP3",
    day: "2026-12-06",
    words: "Geomaxing posts and the maps as on needpedia.org",
  },
  {
    key: "LNP4",
    day: "2026-12-06",
    words: "admin Flags and Deletion Requests pages as on needpedia.org",
  },
  {
    key: "LNP5",
    day: "2026-12-06",
    words:
      "friends, Block and messages as on needpedia.org; person pages open for names copied from needpedia.org",
  },
  {
    key: "LNP6",
    day: "2026-12-06",
    words:
      "profile pictures as on needpedia.org; About page as on needpedia.org; needpedia.org's own addresses open the" +
      " same pages here",
  },
  {
    key: "LNP7",
    day: "2026-12-07",
    words:
      "Pictures, Impacts, Tracking, token lists and Tutorials as on needpedia.org; Settings, with a choice for every" +
      " kind of notice; Delete account, and Settings' Your Updates; time zones, keep devices signed in, delete page" +
      " buttons; Settings' Back to my account, and a check nobody reaches another's",
  },
  {
    key: "LNP8",
    day: "2026-12-07",
    words:
      "Sign Up as on needpedia.org, Settings changes name, email and password, groups can be flagged; tutorial" +
      " pop-ups once on each page, and the admin Tutorials pages; tours, tutorials as a series of pages with the AI" +
      " helper explaining, made by admins or the AI; tours carry on in the usual AI helper chat;" +
      " /master_admin/tours; /tutorials shows only posted tutorials; /admin/tutorials with AI drafts; /admin/pop-ups",
  },
  {
    key: "LNP9",
    day: "2026-12-07",
    words:
      "group pages redone: header with join button, tabs, what's new, AI helper buttons, admins; Group List search" +
      " and cards; task maps: Map or Text place on a task's edit page, map on the task's page",
  },
  {
    key: "LNP10",
    day: "2026-12-07",
    words:
      "picture import: old site's post, gig, task, group logo, profile and album pictures copied from Amazon" +
      " storage; emails through Mailjet as needpedia.org: Forgot your password, Password Changed, new email" +
      " confirmed from its inbox, notice emails right away or daily",
  },
  {
    key: "LNP11",
    day: "2026-12-07",
    words:
      "rebuild kit: page list of every needpedia.org page, tools/rebuild.ts writes AI tasks and runs helpers," +
      " automation guide; one-time emailed code before a person's first Have, Want or Time Bank post, then verified" +
      " for good; the one-time check texts a code to the person's phone, and phones can fill it in; texts say they" +
      " come from Needpedia, whatever the Twilio service is named",
  },
  {
    key: "LNP12",
    day: "2026-12-08",
    words:
      "example people go in only on a copy's very first start, so the wipe keeps them out; old Search results and" +
      " Layers list addresses open here; Problems and Ideas lists marked done (built earlier); Contact Us, About Us," +
      " Terms of Service, Privacy and Careers pages with the old words, footer links to them; All Subjects," +
      " Problems, Ideas and Layers lists; About Us pictures (logo, founder, lead engineer, the two AI helpers)," +
      " copied into the copy's files by tools/site-pictures.ts; FAQs page and its master admin list (new, edit," +
      " destroy), FAQs imported from the old site",
  },
  {
    key: "LNP13",
    day: "2026-12-08",
    words:
      "people copied from needpedia.org sign in with their old password; a Show button inside every password box, so" +
      " people can see what they typed (Tony's choice; the old site has none); accounts lock after five wrong" +
      " passwords (unlock page and emailed link), Invite Friend (Send invitation, Set your password)",
  },
  {
    key: "LNP14",
    day: "2026-12-08",
    words:
      "autobots can write notes on pages (run --prep), the all-pages status page is made from the page list (page)," +
      " admin tasks carry Tony's looks rule, Resend confirmation not needed; side-by-side autobots (--lane), the run" +
      " formats every page before its check, scratch files go in /tmp",
  },
  {
    key: "LNP15",
    day: "2026-12-12",
    words:
      "the autobots' 35 overnight admin pages joined in, Token Ans Debates loop fixed, autobot --retry",
  },
  {
    key: "LNP16",
    day: "2026-12-12",
    words:
      "the last 16 admin pages (New and Edit user with Invite Friend, Blocked IPs, the old dashboards), the full" +
      " roadmap made from the page list, two-step sign-in pages not needed",
  },
  {
    key: "LNP17",
    day: "2026-12-12",
    words:
      "the last regular pages (token pages at their old addresses, Find a friend, Search results, Your Connections," +
      " Connection Requests, Nuclear Note, What's New, Fediverse Inbox), four old addresses answered, the roadmap's" +
      " post types table back; Activities and My Gigs (accepted) built as their old code meant (the old pages show" +
      " an error), a thumbs-up icon; the front page at / with the Home icon leading to it, the New task page, the" +
      " write form takes the old ?post_type=, Activities headed Recent; Recent shows only what is new, one line" +
      " each, linked to the new comment or entry; Recent shows the words someone added or edited, and which part" +
      " they belong to",
  },
  {
    key: "LNP18",
    day: "2026-12-12",
    words:
      "final check round 1: pages that need an account say so on Log in, Search only for people signed in, FAQs in" +
      " the footer, the Fediverse feed sends visitors to Log in; old Area posts copied as Subjects, the FAQs in" +
      " their old order, example How to Section entries, the AI helper reuses and saves tours; the How to Section in" +
      " Tony's words, with a fourth entry on giving marginalized people a voice",
  },
  {
    key: "LNP19",
    day: "2026-12-12",
    words:
      "the Master Admin Area of its own at /master_admin, with Admin History (needpedia.org's and NP Light's) on" +
      " each admin's page; the Master Admin Area laid out like the Admin Area, what only master admins have first" +
      " (Tony's way)",
  },
  {
    key: "LNP20",
    day: "2026-12-12",
    words:
      "final check round 2 (signed-in pages): new tasks get the old Location part, and a README linking the roadmap" +
      " sheet, the page list and the feature sheet",
  },
  {
    key: "LNP22",
    day: "2026-12-14",
    words:
      "the Activity page in the Master Admin Area and the phone alerts feed: people on the site right now, Tony's" +
      " levels, the server's load and the old site's visitors; checks for trouble: the AI reads new posts and" +
      " comments for illegal, copied or harmful writing, unusual activity alerts, and every threshold in the phone" +
      " feed (now with a key)",
  },
  {
    key: "LNP23",
    day: "2026-12-14",
    words:
      "needpedia.org becomes NP Light: the public address and other addresses (www., l.) set by files in the data" +
      " folder, pages on the other addresses open on needpedia.org; the bridge to the old site: o.needpedia.org's" +
      " public posts and comments show here as another instance's posts, and the fediverse follows the old site as" +
      " the group account @o.needpedia.org",
  },
  {
    key: "LNP24",
    day: "2026-12-14",
    words:
      "every public post federates: people's outboxes, new, changed and gone posts sent to followers, a site group" +
      " account (@needpedia.org@needpedia.org) sharing every public post, post addresses answer other servers, and a" +
      " working fediverse name for everyone; reading other servers is signed, so servers that only show accounts to" +
      " known servers (mastodon.social) can be followed; failed lookups say why in the log",
  },
  {
    key: "LNP25",
    day: "2026-12-14",
    words:
      "Yvonne: one AI for every chat with her parts and knowledge, quick model first and the deep one for hard" +
      " questions, reading everything (private messages too) by Tony's rules with reminders, a log and alerts, a" +
      " one-time notice with the 16+ question, and the short rules at /rules; the one-time pop-up is shelved for" +
      " now, admins never run out of AI credits, and Yvonne answers with DeepSeek V4.1 Flash and hands bigger tasks" +
      " to V4 Pro 0813",
  },
  {
    key: "LNP26",
    day: "2026-12-14",
    words:
      "the Vyybe Meter (each person picks their own vyybes with the gear) on every post people write and every time" +
      " bank gig, tokens anyone can add to them, and feed choices for length, pictures, tags and vyybes; posts show" +
      " every vyybe they got with counts above your own meter, and Yvonne changes your feed choices and Vyybe Meter" +
      " when asked, reloading the page at the same spot; chat-style send boxes for Yvonne and comments (Enter sends," +
      " Shift+Enter new line, arrow in the corner, grows), tidier post lists, token buttons on new posts, and" +
      " Yvonne's feed undo fixed; feed lengths like '200 letters' filter for real, a post's length is its text, no" +
      " reload loop in Firefox, safer vyybe buttons, feed choices go with a deleted account",
  },
  {
    key: "LNP27",
    day: "2026-12-14",
    words:
      "mod aids, every group's own AI helper: hides abusive comments on the group's posts (or holds them, or tells" +
      " the admins), writes replies from the group's own instructions (drafts or straight out), sends updates, keeps" +
      " out blocked people, link spam and floods; Needpedia's rules come first; robot pop-up the first time someone" +
      " runs a group",
  },
  {
    key: "LNP28",
    day: "2026-12-14",
    words:
      "mod aid follow-ups: anyone can read a group's mod aid instructions (mods only can change them, now with" +
      " dates), NVC Gleaning keeps the useful part of an abusive comment for the mods with a link to it, a new" +
      " picture of the robot swatting an abusive comment away from the mod, and the pop-up opens only after a person" +
      " creates their first group; pictures for Yvonne: a picture button in her box (JPEG or PNG, up to 4, 5 MB" +
      " each), pictures kept and shown in the chat, read by the AI (DeepSeek Flash; the words-only deep model never" +
      " gets a picture question), 300 credits a picture, the same safety reading as words; Yvonne's page at /AI" +
      " (links, See All and New Chat go there), and it opens the last chat only when it was used in the last two" +
      " hours, otherwise an empty chat beside the past ones",
  },
  {
    key: "LNP29",
    day: "2026-12-14",
    words:
      "Fediverse likes and replies: likes (with the vyybe's emoji), boosts and replies from Mastodon show on posts" +
      " here (replies as comments mod aids read), vyybes and a reply box on Fediverse feed posts go back as likes" +
      " and replies, pictures go out and come in, a deleted account says goodbye; /AI keeps past chats on the left",
  },
  {
    key: "LNP30",
    day: "2026-12-14",
    words:
      "Project Leapfrog teacher spaces: /leapfrog agreement and sign-up, a return link that signs teachers in with" +
      " no password, a teacher space on /AI with a $10 AI money meter (warnings at $8, $9, $9.50, stops at $10)," +
      " ready-made chats and one-click examples, public teachers' chats, and a master admin list with Add $10",
  },
  {
    key: "LNP31",
    day: "2026-12-15",
    words:
      "everyone's BCB at /BCB, their own personal AI with Your Interests, What Needpedia and its tech are, and" +
      " Running your own systems pinned on the side; what they say in Your Interests goes with every BCB chat; it" +
      " writes posts they can put on their Wall with one button; Leapfrog teachers start in their BCB; Project" +
      " Leapfrog in every AI's knowledge",
  },
  {
    key: "LNP32",
    day: "2026-12-15",
    words:
      "the BCB's own moves: it switches threads by itself (Auto-Switched bar with Undo), greys out messages that" +
      " aren't needed anymore (they fold away and stop being sent to it, Un-grey brings them back), and offers Task" +
      " done - Start New Session?; a red Stop button after Send in every AI chat that works on phones (no answer" +
      " saved or charged); Give Feedback under every chat, read on the master admin's AI feedback page; Stop now" +
      " really cuts off the AI while it writes (it stops writing and stops costing, on phones too); the BCB" +
      " switching threads by itself is off unless a person turns it on beside their chats (Auto-switch threads: Off" +
      " / Turn on); a down button in every AI chat; a new answer longer than the screen opens at its start, with the" +
      " down button glowing until they've read to the bottom",
  },
  {
    key: "LNP33",
    day: "2026-12-15",
    words:
      "under every BCB answer, What I read: the notes it was given, opened to read (find-in-page works); it greys" +
      " reads it won't need with a short note, and the person can grey or un-grey them; greyed messages show its" +
      " note and how many words; it can peek back at greyed messages or reads; switching threads only when an old" +
      " thread is an ideal fit (teachers); the older BCB journey reads the brief as the BCB gets it (purpose plus" +
      " its reads)",
  },
  {
    key: "LNP34",
    day: "2026-12-15",
    words:
      "the BCB reads files people attach (text, saved web pages, Word, LibreOffice Writer, PDF) as lettered reads" +
      " under What I read that grey like the rest; it can give greyed messages and reads a new note; a short thanks" +
      " counts as the task done, and it's told how to spot a finished task itself; the BCB reads web links in a" +
      " person's message (public pages only, through a new page reader in the core adapters, Tony's yes in LNP34);" +
      " each page is kept and greyed like a file, and a link it can't read is named to the BCB",
  },
  {
    key: "LNP35",
    day: "2026-12-15",
    words:
      "the BCB reads a long file part by part (it asks for the next or any part with read-on, and stays on it in" +
      " that chat, each new part billed like a file), and reads older Word files (.doc), rich text (.rtf) and slides" +
      " (PowerPoint and LibreOffice); looks per person: Tony's 13 looks made into whole-site looks, picked in" +
      " Settings (Your Look) with a sample of each, or a person's own look (four colors, letters, corners); Yvonne" +
      " and the BCB change it with a look mark; every page loads the person's look after the site's; Your Look shows" +
      " a live example post for each look (click for full size, with Use this look), Custom takes an uploaded or" +
      " dropped style sheet (checked: nothing from other sites), a public guide to hand an AI (/look-guide)," +
      " stronger lines, and /look-reset back to the usual look; Yvonne can turn on stronger lines or use the" +
      " uploaded sheet",
  },
  {
    key: "LNP36",
    day: "2026-12-15",
    words:
      "the BCB copied from the Nexus BCB: its dark three-part page (New Chat, Keyword Search, Ask Assistant and the" +
      " chats with a rename or delete menu on the left; Your Threads on the right; tabs that fold each side away;" +
      " sides that cover a phone's screen with <<Back to Chat; the settings gear), its messages (round pictures," +
      " boxes, the BCB's name, code boxes with Copy, files with Download, headings), its tall typing box (buttons in" +
      " a column, a line to drag it taller, files dropped on it), a Thinking bubble whose red stop sign stops the" +
      " AI, and Task done as strict as the Nexus one (ten messages first, no thanks, pressing it opens a new chat" +
      " that carries the old one over); chat types as in the Nexus BCB: Thread (each thread's sessions, later" +
      " sessions get what earlier ones said, New Thread), Normal (threads side folded away), and Symposium (Composer" +
      " asks copies of your threads, copies answer and hold side talks, Wrap up writes a note per thread, Save puts" +
      " them in the threads); the effort button with four levels (its menu shows on phones and computers), the" +
      " feedback button always there, the resize line above the typing box, and Stop only on the round picture; BCB" +
      " tidy-up: feedback only from the thumbs button, no back link or Symposium Mode button, a Thread picker under" +
      " Chat type, and the effort menu says each level's rounds (2, 4, 8, 15)",
  },
  {
    key: "LNP37",
    day: "2026-12-17",
    words:
      "people's own spaces: a BCB writes a page or file between [[file: NAME]] and [[/file]] and it's saved at once" +
      " in its person's space (100 MB each, 5 MB a file, 5 GB for everyone), shown as a card with its link; the" +
      " space address (u. in front of the copy's own, from the core adapters) answers only those files, each in a" +
      " sandbox so it can never reach a sign-in; Your space at /BCB/space lists them with Delete; a full space (100" +
      " MB, or 5 GB for everyone) sends the master admin a phone alert (space-full, at most once an hour per" +
      " person); Your BCB posts at /BCB/posts (each file's link, size, Rename and Delete; /BCB/space goes there)," +
      " the BCB renames a file with [[rename-file: OLD | NEW]] and is told every post's full link; the BCB changes" +
      " part of a post ([[edit-file: NAME]] with [[old]] and [[new]]) and deletes one ([[delete-file: NAME]]), each" +
      " with a card; answers mixing marks are done in order; the BCB is called the BCB harness (saved notes and" +
      " prompts too)",
  },
  {
    key: "LNP38",
    day: "2026-12-17",
    words:
      "sent words leave the box at once (a waiting bubble in Yvonne's chat); BCB edits find text written with extra" +
      " spaces, [[old: every]] changes each place, [[read-file: NAME]] and a person's own space link give the file's" +
      " exact text; an answer cut off mid-file saves nothing and says why; the AI has room for whole pages (16000);" +
      " an empty deeper answer keeps the first; failed answers are logged; receptionists: the part of a person's BCB" +
      " other people can ask, at /ask/NAME (off until they turn it on at /BCB/receptionist with their instruction" +
      " sheet); it reads their BCB, told to keep sensitive things to itself (passwords, keys and long codes never" +
      " sent); it takes messages and flags suspicious questions (both to its person, with an alert); its person sees" +
      " every conversation; each asker gets 4000 a day with a warning when low, all receptionists $5 a day; links" +
      " from /AI and the BCB; receptionist page at /receptionist: Tony's opening words, a big Activate My" +
      " Receptionist switch, Try it (a chat with it that passes nothing on, works while off, and it explains" +
      " itself), every part folds; only people signed in can ask; a Receptionist button on people's pages (your own" +
      " setup, or theirs when it's on); links say Receptionist",
  },
  {
    key: "LNP39",
    day: "2026-12-17",
    words:
      "receptionist alerts and shut-off: for each situation (a message taken, a suspicious question, someone new" +
      " asking, 30 or more questions in an hour) its person picks off, notification, notification plus email right" +
      " away or daily, the phone app (master admins for now) and whether it turns itself off until they check; it" +
      " reads its person's public posts, Wall, About, Impacts and the links in their sheet when it asks to, and" +
      " gives only real addresses; each person gets their own phone alerts address for when the phone app reads it;" +
      " receptionist chats start fresh after 3 hours with past chats to pick again, its person can delete test chats" +
      " and people's chats, a Copy box for the ask page address above Back to your BCB, a black and white switch," +
      " its instructions on the master admin AI Prompts page (AI type Receptionist) with new rules (no abusive," +
      " threatening or sexual messages passed on; pages written for AIs explained for people), and DeepSeek's Pro" +
      " for hard questions; receptionist chats laid out like other AI chats (chat list down the side with + New chat" +
      " and a bin on each, the open chat beside it, stacked on a phone); deleting keeps your place; it may share" +
      " what's about its person's public work (names and short forms included) where the instruction sheet says" +
      " nothing, asks when unsure what's meant, and gets Needpedia's own notes that fit the question; receptionists" +
      " share openly from ",
  },
  {
    key: "LNP40",
    day: "2026-12-18",
    words:
      "the BCB gives two or more files in one answer as one zip too (Download all, made on the person's device," +
      " named by a line === ZIP: name.zip ===), and its always-told moves say how to write files and that commands" +
      " unpack the zip with python3 -m zipfile -e; zips both ways in the BCB: a zip sent to it is read file by file" +
      " (up to 50 files, zips inside not opened), and commands it gives work whether the person pressed Download all" +
      " or Download on each file (unpack the zip if it's there, move each named file if it's there; no dragging);" +
      " the BCB page's Thread picker reads as plain text (no box or arrow, long names cut to fit with the whole name" +
      " on hover, still opens the list); only that control, Chat type keeps its arrow; BCB page: Your BCB Posts, no" +
      " Receptionist link (it's on /AI), Sessions: with each thread session numbered by its thread's code oldest" +
      " first (GARDENCLUB1, GARDENCLUB2), Chat type dropdown with no box, just its text and arrow; the receptionist" +
      " journey looks for its link on /AI only",
  },
  {
    key: "LNP41",
    day: "2026-12-19",
    words:
      "people's own AI key at /AI/key: safety steps for spending limits (at the company and Needpedia's own monthly" +
      " limit), the key checked before it's saved and never shown, OpenRouter's limit on it read and a warning when" +
      " none is set; while saved and under the limit, Yvonne, the BCB and receptionists they ask run on it with no" +
      " credits taken; out of credits and the receptionist's low and out notes offer contacting Tony or adding a" +
      " key; own AI keys from 11 companies (OpenRouter, Anthropic, OpenAI, Google, DeepSeek, Mistral, xAI, Groq," +
      " Together AI, Fireworks AI, Cerebras) with a model to pick; a Group Symposiums switch on /AI/key and Settings" +
      " that share one choice; /settings opens Settings; Deactivate Account is gone from the wall (Settings has" +
      " Delete my account); xAI removed from own keys (and Grok models blocked through OpenRouter); Settings at" +
      " /Settings with every section folded to start; Yvonne and the BCB can change the rest of Settings (updates," +
      " daily email time, time zone, group symposiums, own key limit and model); group symposium words sell it more",
  },
  {
    key: "LNP42",
    day: "2026-12-19",
    words:
      "people's own servers at /AI/servers (a key Needpedia makes for each, a line to paste on the server, Check" +
      " connection); the BCB writes commands as [[run: NAME]] blocks that run on their server only when they press" +
      " Run, risky steps (deleting many files, stopping the server) also ask for their Needpedia password, and what" +
      " came back shows under the command and goes to the BCB; a Run button can't be pressed twice while its command" +
      " runs (it says Running, up to a minute); Your servers shows one line to paste on your own computer (signs in" +
      " to the server once and adds the key); help page at /AI/servers/help; Yvonne and the BCB can add a server and" +
      " check it for people ([[add-server: ...]], [[check-server: NAME]]) and know the help page; in Yvonne's" +
      " drop-down, Give Feedback sits top left on the same line as See All (top right); Yvonne's drop-down top is" +
      " one tiny line (Give Feedback left; New Chat and See All right); Yvonne is told she's on NP Light, who she's" +
      " talking with, what she can and can't see, and that Lotte and Florence are her old names; Support Needpedia" +
      " at /support (subscribe $1 or $5 a month, or say you'd like to donate through PayPal or tax-deductibly; each" +
      " one alerts Tony's phone), offered when AI credits run out and in the footer; Yvonne's answers show code in" +
      " Copy boxes; Yvonne and the BCB follow the box rules from Tony's all-people and terminal skill posts; the" +
      " drop-down ",
  },
  {
    key: "LNP43",
    day: "2026-12-19",
    words:
      "/support redone: four cards (subscribe for AI credits or server resources, PayPal with the company marks" +
      " under We accept, tax-deductible through our fiscal sponsor, Patreon), a part for people who can't give money" +
      " (ask Yvonne about tasks), and a nicer Let us know box; /support tiles are full-width rows; subscribe picks" +
      " server space (first) or AI credits, with amounts shown; Yvonne can put subscriptions together ([[subscribe:" +
      " space1=1; ai1=2]]); Patreon in blue and black; Donate time instead opens Yvonne's drop-down; the thank-you" +
      " note goes away on reload; top section no longer sticks; Subscribe picks what (server space, AI credits or" +
      " simply a monthly donation) and how much, with the rate for each dollar; subscriptions listed on /support and" +
      " in Settings, each can be stopped; Yvonne adds subscriptions and is told the open tasks when someone asks" +
      " about helping; Want to support an idea? and Volunteer tiles; Patreon's current mark; light header with the" +
      " logo; Let us know redone; checked on phones; /support header on white with the logo centred and Tony's new" +
      " words; all tiles the same white; buttons text only, one width and lined up (Subscribe and Let us know too);" +
      " Subscribe shows the bulb-and-globe icon, no list until someone subscribes, server space described as a" +
      " raised limit, a warmer monthly donation line; new Idea and Volunteer words; Questions or ideas? box trimmed",
  },
  {
    key: "LNP44",
    day: "2026-12-19",
    words:
      "real monthly payments through PayPal: Subscribe saves it, then PayPal's own button starts it (a $1 a month" +
      " plan bought in quantity, made by the code with Tony's app keys from the data folder file paypal-key);" +
      " checked with PayPal, Active once running, AI credits added each month paid, server space limit raised while" +
      " active; Pay link for unpaid ones; Stop also cancels at PayPal; PayPal asked every few hours; Subscribe tile" +
      " can pay once too (Monthly or One time): PayPal's pay button for the whole amount, taken and checked here; AI" +
      " credits added once, server space raised for a month, a donation once; Tony's support alerts also email" +
      " Info@Needpedia.org; a filter takes tricks aimed at AIs (prompt injections: 'ignore previous instructions'," +
      " fake chat markers, hidden characters) out of what AIs read from outside: pages a BCB or receptionist reads," +
      " and writing Yvonne checks; the AI is told when something was taken out; posts can be up to 5 million letters" +
      " long (other writing keeps the 100,000 limit), so long old posts can be edited again",
  },
  {
    key: "LNP45",
    day: "2026-12-19",
    words:
      "the fact sheet hunt: Yvonne's two old instruction sets (Florence for signed-in people, Lotte for visitors)" +
      " get new active versions, up to date and less than half as long (old ones stay on the AI Prompts page); three" +
      " notes every AI here can use: what Needpedia is, where things are on needpedia.org, and a map of Needpedia's" +
      " projects and documents; Yvonne takes people to pages instead of giving them links: she adds [[go: /address |" +
      " words]] and they get a Take me there button; signed in, it opens the page with her beside it saying those" +
      " words (a one-step tour that ends where they are with Close); a visitor's button just opens the page; tasks" +
      " on Idea and Subject posts: a Tasks section where anyone signed in adds a task (a title and a few words;" +
      " place, map pin, hours, how pressing, skills, done-by date and pictures folded under Advanced features)," +
      " takes it on (I'll do this), lets it go or marks it done; the task's writer and the post's writer can change" +
      " it; a new look, one line per task with a coloured dot for open, taken or done; Yvonne sees the tasks of the" +
      " post someone is on, adds and changes them as that person, and takes them to a task she added; open post" +
      " tasks are listed for volunteers too; the Tasks section matches the others (the same fold arrow, no number on" +
      " its title) and has three folds with counts: Available, Under Progress, Completed; Checkback Date (was Done" +
      " by) and Pi",
  },
  {
    key: "LNP46",
    day: "2026-12-20",
    words:
      "Yvonne takes people to pages by herself: when they ask to go somewhere (take me to, show me, yes) her answer" +
      " moves the whole window there, with her words beside the page (short numbered steps when they're new or" +
      " unsure); when she's only suggesting a page, the Take me there button stays so they choose; addresses written" +
      " with needpedia.org in front work again (they had been dropped silently); on a tour she still takes them" +
      " elsewhere when asked; the tour panel folds down to its title bar (Hide / Show) so it stops covering the" +
      " page, shows a bar for how far along the tour is, and a one-page trip (Yvonne's Take me there) has just" +
      " Close, without a step count or End tour; group tasks get the post tasks' look: one line each that opens" +
      " (what, where, hours, checkback, who's on it, pictures), in three folds with counts, Add a task at the end" +
      " with the same short form (Advanced features folded); members press I'll do this (others are told to join the" +
      " group), whoever has it presses Mark done or Let it go, the task's writer and the group's runners can also" +
      " give it to a member or open it again; the edit and old New task pages use the same form; the group page" +
      " loads its tasks in a few look-ups instead of several per task; the old card styles are gone; task cards look" +
      " like game cards, on groups and posts: the frame's color is the priority (blue Casual, amber Pressing, red" +
      " Urgent), hours in the to",
  },
  {
    key: "LNP47",
    day: "2026-12-20",
    words:
      "Also post to on new posts (master admin for now): a tick for each place in the server's social-keys file;" +
      " Mastodon and Bluesky are posted right away from the server (keys made in their own settings), Facebook," +
      " Instagram and LinkedIn wait for a night program on Tony's computer; a post that fits goes whole with the" +
      " link back, a long one becomes a marked thread of up to 4 on Mastodon and Bluesky or a short version the" +
      " quick AI writes; private posts never go out; the post's page shows its writer where it went (a link, waiting" +
      " for tonight, or why it did not go); no X; task card titles are light on the dark cards again (a heading took" +
      " the site's dark heading color, so titles were black on black); a Bluesky key may name the account by its" +
      " email, and the link to a Bluesky post no longer needs the handle; Also post to starts with the same ticks as" +
      " the person's last post that went out (taken from where posts went, nothing more kept)",
  },
  {
    key: "LNP48",
    day: "2026-12-20",
    words:
      "addresses for the night program on Tony's computer: it asks for the Facebook, Instagram and LinkedIn posts" +
      " waiting (GET /posts/night/waiting) and says what happened to each (POST /posts/night/done), with the key" +
      " from a nightkey line in the server's social-keys file; a post made private or deleted since is not handed out",
  },
  {
    key: "LNP49",
    day: "2026-12-20",
    words:
      "pictures go out with posts: the first 4 of a post's own pictures go to Mastodon and Bluesky with the first" +
      " piece (Bluesky leaves out any over 1 MB and the post's page says so); the post form shrinks pictures over" +
      " about 1 MB in the browser before sending (at most 2048 across, JPEG), so they upload and load faster; the" +
      " night program's waiting list gives each post's picture addresses, fetched with its key from" +
      " /posts/night/picture/ID; the night program is in the repo (docs/night-program.md: what it does, how to set" +
      " it up, and the program in full), linked from the README; it now attaches a post's pictures on Facebook and" +
      " LinkedIn, and posts each Facebook post to the Needpedia Facebook group too; the night program posts the text" +
      " on LinkedIn when the pictures will not go on (and keeps the page outline to fix the picture steps); it looks" +
      " for the file box in frames too",
  },
  {
    key: "LNP50",
    day: "2026-12-20",
    words:
      "Jolty, Needpedia's mascot, came back as an automated account: once a day it posts about " +
      "something people did that it has not covered yet, on its Wall and on every place posts " +
      "go (Mastodon, Bluesky, Facebook and LinkedIn); people can send Jolty a message and it " +
      "answers; with nothing new to cover, it writes from a Nexus article about something " +
      "Needpedia could be used to do.",
  },
];
