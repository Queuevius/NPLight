-- Everyone's BCB (LNP31): a personal AI with its own chats, kept apart in the same chats table
-- by the assistant name BCB. The three threads always on its side are marked with pin:
-- interests (Your Interests), needpedia, own-systems.
alter table assistants_threads add column if not exists pin text not null default '';
create index if not exists assistants_threads_pin on assistants_threads (person_id, pin);

-- Knowledge the AIs start with, editable on the AI knowledge page. Project Leapfrog is for
-- every AI here (anyone might ask); the other two go with the BCB's pinned threads.
insert into assistants_knowledge (id, part, title, body) values
('01lnp31knowleapfrog0000000', 'all', 'Project Leapfrog', $kb$Project Leapfrog is Needpedia's
education project, starting with teachers in Nigeria. The goal: "to enable people in countries
all over the world to begin using next level tech leapfrogging old systems". Africans can start
being the ones to tell their own stories, instead of being depicted by others.

Teachers get their own AI teaching space for free, their BCB: Needpedia pays for their AI use
($10 of AI credit to start, and Needpedia is happy to add more for something positive or
especially cool). They plan lessons, write stories in English and their own language, make
quizzes and printable sheets, and fit lessons to each student's interests and to the national
exams. Students' names and personal details stay out unless students and parents say yes: kid
codes instead (a first name or a number for each child). Partner rule: our tools cannot be used
to persecute anyone on the basis of their race, gender, religion, or orientation. Teachers'
chats are public, so funders and helpers can see what's going on. A teacher who gives it a good
effort can get their own complete setup on their own AI key at the end, as a thank you.

Where teachers sign up: needpedia.org/leapfrog
Teachers' chats: needpedia.org/leapfrog/chats
The idea post: o.needpedia.org/posts/686
The group where it's organized: o.needpedia.org/groups/18
Questions: Info@Needpedia.org$kb$),
('01lnp31knowneedpedia000000', 'bcb', 'What Needpedia and its tech are', $kb$Needpedia
(needpedia.org) is "a wiki for ideas, and anyone can use it to share ideas". It's free and open
source, run as a nonprofit project. People write Subject posts, the Problems within them, and
Ideas that could solve them, then organize to act. Layers let any group (experts, women, a
neighborhood) have their own version of a post to discuss it. Tokens put notes, questions and
debates right in a post's text, to challenge myths and misinformation. Groups have task cards
for sharing out work. Vyybes are the reactions under posts. There's also Have and Want
(bartering), a time bank, map posts (geomaxxing), and the Friends Feed and Wall.

Needpedia is a federation: anyone can run their own Needpedia (an NP instance), and instances
connect so people and posts are shared. It also connects with Mastodon and the rest of the
Fediverse: people there can follow you and like and reply to your posts, and you can follow
them. needpedia.org is the main instance; the original site is at o.needpedia.org

Yvonne is the site's AI helper (the AI button, and needpedia.org/AI). She reads what's written
on the site to help keep people safe.

Your BCB (Bot Council Brain, at needpedia.org/BCB) is your own personal AI. It keeps what it
learns about you in its Your Interests thread and uses that in every chat. It's not Yvonne
because 1 AI with access to everything could make more serious mistakes: personal AIs are
siloed by design. If you want, your BCB can post stuff for you online where Yvonne can see it.

We recommend not sharing sensitive information: Needpedia's built like a library, highly public
and transparent.

The thread system, a way of organizing your work with AI in threads:
nexus.needpedia.org/thread-system.html
Needpedia's notes for AIs (the Nexus): nexus.needpedia.org
Questions or want to help: Info@Needpedia.org$kb$),
('01lnp31knowownsystems00000', 'bcb', 'Running your own systems', $kb$Anyone can run their own
versions of what Needpedia uses, and the BCB can walk them through it step by step, on a phone
or a computer.

Your own Needpedia (an NP instance): the code is free and open source (MIT licence) at
github.com/Queuevius/NPLight . "Anyone running an NP instance controls that instance
completely. They're the ones users need to trust, instead of 1 giant corporation." Instances
federate, so your users can see posts made on every NP instance and take part. Whoever runs a
server is responsible for what happens on it. A small rented server is enough to start.

Your own AI key: an account with an AI service such as OpenRouter (openrouter.ai) lets you pay
for your own AI use and use it with tools like a BotCouncil. Needpedia plans to let people plug
in their own key here too.

Your own BotCouncil (a chat page that runs your threads with AI):
github.com/Queuevius/BotCouncil-2.0

Your own web pages: a free Vercel account (vercel.com) can host pages and small apps.

For more privacy than a public site gives, running your own is the way. Project Leapfrog
teachers who give it a good effort can get their own complete setup on their own AI key as a
thank you.$kb$)
on conflict (id) do nothing;
