// Project Leapfrog teacher spaces (LNP30), part of the AI assistants room. A teacher signs the
// Leapfrog agreement at /leapfrog and gets a Needpedia account (or uses theirs), a private return
// link that signs them in with no password, and a teacher space on /AI: Yvonne with the teacher
// part of her instructions, ready-made chats, one-click examples, and a money meter. Needpedia
// pays: $10 of AI credit to start (Tony, BC37 and BC38), warnings at $8, $9 and $9.50 to the
// teacher in the chat and to Tony as an alert, and at $10 the space stops until he adds more.
// Teachers' chats are public (decided 3 Nov 2026) at /leapfrog/chats, pictures left out.
import type { Context, Hono } from "hono";
import type { Kit } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { newSecret, whoIs } from "../../core/auth/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { OLD_SITE } from "../../core/adapters/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Check, Field, Hidden, TextArea } from "../../theme/offers.tsx";
import { adminMakePerson, nameOf, screen } from "../accounts/offers.tsx";

// What a teacher's space starts with, and when the teacher (and Tony) are told.
export const LEAPFROG_BUDGET = 10;
const WARN_AT = [0.8, 0.9, 0.95];
const IDEA_POST = `${OLD_SITE}/posts/686`;
const GROUP = `${OLD_SITE}/groups/18`;

// The teacher part of Yvonne's instructions, until the master admin saves a version on the AI
// Prompts page (helper "Teacher"). A first version to adjust.
export const TEACHER_DEFAULT = [
  "This person is a teacher in Project Leapfrog: Needpedia's free project giving teachers AI",
  "teaching spaces, starting in Nigeria. The goal is to enable people everywhere to use next",
  "level tech, leapfrogging old systems. Help with whatever they teach: lesson plans, stories,",
  "quizzes, worksheets, and coursework fitted to each student's interests and to the national",
  "exams, in English and in their own language (Igbo, Yoruba, Hausa, Pidgin or any other) when",
  "they ask. Many teachers use a phone: keep answers short and easy to read on a small screen,",
  "and offer a printable version when it helps. Ask what you need to know, one question at a",
  "time.",
  "",
  "Kid codes: never ask for students' names or personal details. If a teacher writes a child's",
  "name or personal details, kindly remind them once to use kid codes instead (a first name or",
  "a number for each child), unless the students and their parents have given permission.",
  "Anything that slipped in can be removed from Needpedia by writing to Info@Needpedia.org; it",
  "can't be removed from the AI companies.",
  "Never help treat students differently because of their gender, ethnicity, religion or",
  "sexual orientation, or use AI to find out which students are different in those ways.",
  "",
  "Stories: Africans can start being the ones to tell their own stories, instead of being",
  "depicted by others. Help teachers and their students do that.",
  "Their chats here are public, so funders and helpers can see the work. Their space has an",
  "amount of AI credit Needpedia pays for; Needpedia is happy to add more for something",
  "positive or especially cool: they can ask Anthony. When the program ends, a teacher who gave",
  "it a good effort can get their own complete setup on their own AI key, as a thank you.",
].join("\n");

// The one-click examples in a teacher's space: each starts a new chat with these words.
export const EXAMPLES = [
  "Help me plan tomorrow's lesson. Ask me what subject and class it is for.",
  "Write a short story for my class in English and in my own language. Ask me the topic.",
  "Make a 5-question quiz with answers for my class. Ask me the subject and level.",
  "Turn a lesson into a one-page sheet I can print or show on a phone.",
  "Help me fit a lesson to each student's interests, using kid codes instead of names.",
];

// The chats every new teacher space starts with, Yvonne speaking first.
function startingChats(name: string): { title: string; words: string }[] {
  return [
    {
      title: "Start here: your Project Leapfrog space",
      words: [
        `Welcome to Project Leapfrog, ${name}, and thank you for joining!`,
        "",
        "This is your own AI teaching space. I can help you plan lessons, write stories in",
        "English and your own language, make quizzes and printable sheets, and fit lessons to",
        "each student's interests. Try one of the example buttons above this chat, or just tell",
        "me what you're teaching this week.",
        "",
        "Needpedia pays for your AI use: the meter at the top shows how much is left. We're",
        "happy to add more for something positive or especially cool: just ask Anthony.",
        "",
        `More about Project Leapfrog: ${IDEA_POST}`,
        `The group where it's organized: ${GROUP}`,
      ].join("\n"),
    },
    {
      title: "Kid codes: keeping students' names out",
      words: [
        "Please keep students' names and personal details out of your chats, unless the",
        "students and their parents have said yes.",
        "",
        "Kid codes make that easy: give each child a first name only, or a number (for example",
        "numbering your class in alphabetical order). I can still keep track of what each",
        "child likes and how they're doing, by their code.",
        "",
        "If a name slips in, tell us at Info@Needpedia.org and we'll remove it from Needpedia",
        "(we can't remove it from the AI companies). Want help setting up codes for your class?",
      ].join("\n"),
    },
    {
      title: "Stories in English and your own language",
      words: [
        "Africans can start being the ones to tell their own stories, instead of being depicted",
        "by others. I'd love to help you and your students do that.",
        "",
        "Tell me your students' age, a topic or a place, and which language you'd like next to",
        "English, and I'll write a short story you can read aloud or print.",
      ].join("\n"),
    },
    {
      title: "Your own AI setup, later",
      words: [
        "When the program ends, if you gave it a good effort, Needpedia will give you your own",
        "complete setup on your own AI key, as a thank you. Ask me any time how that works.",
      ].join("\n"),
    },
  ];
}

export type Teacher = {
  person_id: string;
  school: string;
  place: string;
  subjects: string;
  contact: string;
  screencast: boolean;
  note: string;
  return_code: string;
  budget: number;
  spent: number;
  warned: number;
  joined_at: Date;
};

export async function teacherOf(db: Database, personId: string): Promise<Teacher | null> {
  const rows = await db.sql<Teacher[]>`
    select * from assistants_leapfrog_teachers where person_id = ${personId}`;
  return rows[0] ?? null;
}

export function money(n: number): string {
  const v = Math.max(0, n);
  return Number.isInteger(v) ? `$${v}` : `$${v.toFixed(2)}`;
}

// What the AI is told about this teacher, after the teacher part of her instructions.
export function teacherBrief(t: Teacher): string {
  const said = [
    t.school === "" ? "" : `school: ${t.school}`,
    t.place === "" ? "" : `place: ${t.place}`,
    t.subjects === "" ? "" : `teaches: ${t.subjects}`,
  ].filter((s) => s !== "");
  return said.length === 0 ? "" : `\n\nAbout this teacher (${said.join("; ")}).`;
}

// The words shown when a teacher's space has used all its credit (Tony's words, BC38).
export function emptyWords(t: Teacher): string {
  return `This space has used its ${money(t.budget)} of AI credit. Please ask Anthony to add more.`;
}

// Takes one answer's cost off a teacher's meter. Gives back words to add to the answer (a
// warning or the stop), and tells Tony through an event the phone alerts room turns into an
// alert.
export async function chargeTeacher(kit: Kit, t: Teacher, cost: number): Promise<string> {
  const rows = await kit.db.sql<{ spent: number }[]>`
    update assistants_leapfrog_teachers set spent = spent + ${Math.max(0, cost)}
    where person_id = ${t.person_id} returning spent`;
  const spent = rows[0]?.spent ?? t.spent;
  const level = WARN_AT.filter((f) => spent >= t.budget * f).length;
  const name = (await nameOf(kit.db, t.person_id)) ?? "A teacher";
  const tell = (said: string) =>
    kit.events.emit(
      "assistants.leapfrog",
      { personId: t.person_id, throughAssistant: true },
      null,
      {
        said,
        link: "/leapfrog/admin",
      },
    );
  if (spent >= t.budget) {
    if (t.warned < WARN_AT.length + 1) {
      await kit.db.sql`
        update assistants_leapfrog_teachers set warned = ${WARN_AT.length + 1}
        where person_id = ${t.person_id}`;
      await tell(`Leapfrog: ${name}'s space used all its ${money(t.budget)} of AI credit.`);
    }
    return `\n\n${emptyWords(t)}`;
  }
  if (level <= t.warned) return "";
  await kit.db.sql`
    update assistants_leapfrog_teachers set warned = ${level} where person_id = ${t.person_id}`;
  await tell(`Leapfrog: ${name}'s space has used ${money(spent)} of ${money(t.budget)}.`);
  return (
    `\n\nHeads up: this space has used ${money(spent)} of its ${money(t.budget)} of AI ` +
    "credit. Needpedia is happy to add more for something positive or especially cool: just " +
    "ask Anthony."
  );
}

// The box at the top of a teacher's /AI page: the meter, their return link, the reminders and
// the one-click examples.
export function TeacherPanel(props: { t: Teacher; home: string }) {
  const t = props.t;
  const left = t.budget - t.spent;
  return (
    <section class="notice leapfrog-panel">
      <h2>Your Project Leapfrog teacher space</h2>
      <p>
        AI credit left: <strong>{money(left)}</strong> of {money(t.budget)}. Needpedia pays, and is
        happy to add more for something positive or especially cool.
      </p>
      <p>
        Your return link signs you in here with no password. Keep it to yourself:{" "}
        <a href={`/leapfrog/${t.return_code}`}>{`${props.home}/leapfrog/${t.return_code}`}</a>
      </p>
      <p>
        Kid codes, not names. <a href="/leapfrog#agreement">The agreement</a>
        {" | "}
        <a href="/leapfrog/chats">Teachers' chats (public)</a>
      </p>
      <div class="leapfrog-examples">
        {EXAMPLES.map((words) => (
          <form method="post" action="/assistants/send">
            <Hidden name="thread" value="" />
            <Hidden name="body" value={words} />
            <button class="button button-plain" type="submit">
              {words.split(". ")[0]}
            </button>
          </form>
        ))}
      </div>
    </section>
  );
}

function text(form: Record<string, unknown>, key: string, most = 300): string {
  const v = form[key];
  return typeof v === "string" ? v.trim().slice(0, most) : "";
}

function short(s: string, n: number): string {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 3)}...` : one;
}

// A password nobody needs to know: teachers come back with their return link (or reset it).
function unknownPassword(): string {
  return `Lf!9${newSecret()}a`;
}

// The agreement, in Tony's words where he gave them (6 Nov, 12 Dec 2026).
function Agreement() {
  return (
    <div id="agreement">
      <h2>What we ask</h2>
      <ul>
        <li>
          Keep students' names and personal details out of the AI, unless the students and their
          parents have said yes. Use kid codes instead: a first name or a number for each child. If
          something slips in, tell us at Info@Needpedia.org and we'll remove it from Needpedia (we
          can't remove it from the AI companies).
        </li>
        <li>
          Our tools cannot be used to persecute anyone on the basis of their race, gender, religion,
          or orientation. Please don't use them to treat students differently because of their
          gender, ethnicity or sexual orientation, or to find out which students are different in
          those ways.
        </li>
        <li>
          Your chats in this space are public, so funders and helpers can see what's going on. Of
          course we need data to improve our educational systems; for a copy of yours, write to
          Info@Needpedia.org.
        </li>
      </ul>
      <p>
        That's all. Needpedia pays for your AI use ({money(LEAPFROG_BUDGET)} of AI credit to start,
        and we're happy to add more for something positive or especially cool). When the program
        ends, if you gave it a good effort, you can have your own complete setup on your own AI key,
        as a thank you.
      </p>
    </div>
  );
}

async function joinPage(c: Context, kit: Kit, problem = "") {
  const who = whoIs(c);
  const mine = who === null ? null : await teacherOf(kit.db, who.personId);
  const body = (
    <div class="leapfrog">
      <h1>Project Leapfrog</h1>
      <p>
        A free project giving teachers their own AI teaching space, starting in Nigeria. The goal is
        to enable people everywhere to use next level tech, leapfrogging old systems. Read more on
        the idea post, <a href={IDEA_POST}>{IDEA_POST}</a>, and the group where it's organized,{" "}
        <a href={GROUP}>{GROUP}</a>.
      </p>
      {mine === null ? (
        <>
          <Agreement />
          <h2>Join as a teacher</h2>
          {problem === "" ? null : (
            <p class="notice warning" role="alert">
              {problem}
            </p>
          )}
          <form method="post" action="/assistants/leapfrog/join">
            {who === null ? (
              <>
                <Field label="Your name" name="name" />
                <Field
                  label="Email (it's how you get back in if you lose your link)"
                  name="email"
                  type="email"
                />
              </>
            ) : null}
            <Field label="Your school" name="school" />
            <Field label="Town and country" name="place" />
            <Field label="What you teach (subjects and ages)" name="subjects" />
            <Field label="Phone or WhatsApp (optional)" name="contact" />
            <TextArea label="Anything you'd like us to know (optional)" name="note" />
            <Check
              label="I'd like a screencast session where Anthony shows me around"
              name="screencast"
            />
            <Check
              label="I accept a place in Project Leapfrog and agree to the points above"
              name="agree"
            />
            <button class="button button-main" type="submit">
              Join and open my space
            </button>
          </form>
        </>
      ) : (
        <>
          <p>You're in. Your teacher space is on your AI page.</p>
          <p>
            <a class="button button-main" href="/AI">
              Open my teacher space
            </a>
          </p>
          <Agreement />
        </>
      )}
      <p>
        <a href="/leapfrog/chats">Read teachers' chats (public)</a>
      </p>
    </div>
  );
  return screen(c, kit, "Project Leapfrog", body);
}

type ChatRow = {
  id: string;
  person_id: string;
  title: string;
  last_message: string;
  updated_at: Date;
  school: string;
  place: string;
};

export function mountLeapfrog(router: Hono, kit: Kit): void {
  // Delete account: the teacher row goes too.
  kit.events.on("accounts.deleted", async (event) => {
    const p = event.data["person"];
    if (typeof p !== "string") return;
    await kit.db.sql`delete from assistants_leapfrog_teachers where person_id = ${p}`;
  });

  router.get("/leapfrog", (c) => joinPage(c, kit));

  // Signing the agreement: an account if they have none (signed in at once), the teacher row,
  // the starting chats, their return link by email, and Tony told.
  router.post("/leapfrog/join", async (c) => {
    const form = await c.req.parseBody();
    if (text(form, "agree") !== "yes")
      return joinPage(c, kit, "Please tick the box to accept the points above.");
    const school = text(form, "school");
    const place = text(form, "place");
    const subjects = text(form, "subjects");
    if (school === "" || place === "" || subjects === "")
      return joinPage(c, kit, "Please fill in your school, town and country, and what you teach.");
    const contact = text(form, "contact");
    const note = text(form, "note", 2000);
    for (const words of [school, place, subjects, contact, note]) {
      if (words === "") continue;
      const checked = await kit.doorIn.takeIn(words, "site");
      if (!checked.ok) return joinPage(c, kit, "Some of those words aren't allowed here.");
    }
    let personId = whoIs(c)?.personId ?? null;
    if (personId === null) {
      const email = text(form, "email");
      if (email === "") return joinPage(c, kit, "Please give your name and email.");
      if (await kit.auth.emailTaken(email))
        return joinPage(
          c,
          kit,
          "That email already has a Needpedia account. Please sign in, then open this page again.",
        );
      const password = unknownPassword();
      const made = await adminMakePerson(kit, { name: text(form, "name"), email, password });
      if ("problem" in made) return joinPage(c, kit, made.problem);
      personId = made.personId;
      await kit.auth.signIn(c, email, password);
    }
    const code = newSecret().slice(0, 22);
    await kit.db.sql`
      insert into assistants_leapfrog_teachers
        (person_id, school, place, subjects, contact, screencast, note, return_code, budget)
      values (${personId}, ${school}, ${place}, ${subjects}, ${contact},
        ${text(form, "screencast") === "yes"}, ${note}, ${code}, ${LEAPFROG_BUDGET})
      on conflict (person_id) do nothing`;
    const t = await teacherOf(kit.db, personId);
    if (t === null) return c.redirect("/AI", 303);
    const name = (await nameOf(kit.db, personId)) ?? "teacher";
    // The starting chats, oldest first, so "Start here" is the newest and opens first.
    let first = "";
    for (const s of startingChats(name).reverse()) {
      const id = newId();
      await kit.db.sql`
        insert into assistants_threads (id, person_id, visitor_id, assistant, title, last_message)
        values (${id}, ${personId}, ${null}, 'Yvonne', ${s.title}, ${short(s.words, 250)})`;
      await kit.db.sql`
        insert into assistants_messages (id, thread_id, role, body)
        values (${newId()}, ${id}, 'assistant', ${s.words})`;
      first = id;
    }
    const link = `${kit.home}/leapfrog/${t.return_code}`;
    const email = await kit.auth.emailOfPerson(personId);
    if (email !== null) {
      try {
        await kit.email.send({
          to: email,
          subject: "Your Project Leapfrog teacher space",
          text: [
            `Hi ${name},`,
            "",
            "Thank you for joining Project Leapfrog! This link opens your teacher space and signs",
            "you in, with no password. Keep it to yourself:",
            "",
            link,
            "",
            "Needpedia",
          ].join("\n"),
        });
      } catch {
        // The link is on their page too.
      }
    }
    await kit.events.emit("assistants.leapfrog", { personId, throughAssistant: false }, null, {
      said: `Leapfrog: ${name} joined as a teacher (${school}, ${place}).`,
      link: "/leapfrog/admin",
    });
    return c.redirect(`/AI?thread=${first}#end`, 303);
  });

  // A teacher's return link: signs them in and opens their space.
  router.get("/leapfrog/back/:code", async (c) => {
    const code = c.req.param("code");
    const rows = /^[0-9A-Za-z_-]{20,60}$/.test(code)
      ? await kit.db.sql<{ person_id: string }[]>`
          select person_id from assistants_leapfrog_teachers where return_code = ${code}`
      : [];
    const p = rows[0]?.person_id;
    if (p === undefined) {
      const body = (
        <div class="leapfrog">
          <h1>Project Leapfrog</h1>
          <p>That link doesn't open a teacher space. Please write to Info@Needpedia.org.</p>
        </div>
      );
      return screen(c, kit, "Project Leapfrog", body);
    }
    if (whoIs(c)?.personId !== p) {
      const once = await kit.auth.makeSignInCode(p);
      await kit.auth.signInWithCode(c, once);
    }
    return c.redirect("/AI", 303);
  });

  // Teachers' chats, for anyone to read: chats started since they joined, newest first.
  router.get("/leapfrog/chats", async (c) => {
    const rows = await kit.db.sql<ChatRow[]>`
      select t.id, t.person_id, t.title, t.last_message, t.updated_at, l.school, l.place
      from assistants_threads t
        inner join assistants_leapfrog_teachers l on l.person_id = t.person_id
      where t.created_at >= l.joined_at
      order by t.updated_at desc limit 100`;
    const names = new Map<string, string>();
    for (const r of rows)
      if (!names.has(r.person_id))
        names.set(r.person_id, (await nameOf(kit.db, r.person_id)) ?? "A teacher");
    const body = (
      <div class="leapfrog">
        <h1>Project Leapfrog: teachers' chats</h1>
        <p>
          Teachers' chats with Yvonne, public so funders and helpers can see what's going on.
          Pictures are left out. <a href="/leapfrog">About Project Leapfrog</a>
        </p>
        {rows.length === 0 ? <p>No chats yet.</p> : null}
        <ul class="leapfrog-chats">
          {rows.map((r) => (
            <li>
              <a href={`/leapfrog/chats/${r.id}`}>{short(r.title || "A chat", 100)}</a>
              <div class="meta">
                {names.get(r.person_id)}, {r.school}, {r.place}
              </div>
              <div class="meta">{short(r.last_message, 160)}</div>
            </li>
          ))}
        </ul>
      </div>
    );
    return screen(c, kit, "Teachers' chats", body);
  });

  router.get("/leapfrog/chats/:id", async (c) => {
    const id = c.req.param("id");
    if (!isId(id)) return c.notFound();
    const rows = await kit.db.sql<ChatRow[]>`
      select t.id, t.person_id, t.title, t.last_message, t.updated_at, l.school, l.place
      from assistants_threads t
        inner join assistants_leapfrog_teachers l on l.person_id = t.person_id
      where t.id = ${id} and t.created_at >= l.joined_at`;
    const r = rows[0];
    if (r === undefined) return c.notFound();
    const said = await kit.db.sql<{ id: string; role: string; body: string }[]>`
      select id, role, body from assistants_messages where thread_id = ${id} order by at, n`;
    const pictured = await kit.db.sql<{ message_id: string }[]>`
      select distinct message_id from assistants_pictures where thread_id = ${id}`;
    const withPictures = new Set(pictured.map((p) => p.message_id));
    const name = (await nameOf(kit.db, r.person_id)) ?? "A teacher";
    const body = (
      <div class="leapfrog">
        <p>
          <a href="/leapfrog/chats">All teachers' chats</a>
        </p>
        <h1>{r.title || "A chat"}</h1>
        <p class="meta">
          {name}, {r.school}, {r.place}
        </p>
        <div class="chat">
          <div class="chat-log">
            {said.map((m) => (
              <p
                class={m.role === "user" ? "chat-message chat-user" : "chat-message chat-assistant"}
              >
                {withPictures.has(m.id) ? "(A picture, not shown here.) " : ""}
                {m.body.replace(/\[\[[^\]]*\]\]/g, "").trim()}
              </p>
            ))}
          </div>
        </div>
      </div>
    );
    return screen(c, kit, "Teachers' chats", body);
  });

  // Master admin: every teacher, their details and meter, and a button to add $10.
  router.get("/leapfrog/admin", async (c) => {
    if (!allowed(await actorOf(kit.db, c), "assistants.read-all-chats")) return c.notFound();
    const rows = await kit.db.sql<Teacher[]>`
      select * from assistants_leapfrog_teachers order by joined_at desc limit 500`;
    const people: { t: Teacher; name: string; email: string }[] = [];
    for (const t of rows)
      people.push({
        t,
        name: (await nameOf(kit.db, t.person_id)) ?? t.person_id,
        email: (await kit.auth.emailOfPerson(t.person_id)) ?? "",
      });
    const body = (
      <div class="leapfrog">
        <p>
          <a href="/master_admin">Master Admin Area</a>
        </p>
        <h1>Project Leapfrog teachers</h1>
        <p>
          Sign-up page for teachers: <a href="/leapfrog">{`${kit.home}/leapfrog`}</a>
        </p>
        {people.length === 0 ? <p>No teachers yet.</p> : null}
        <table class="old-table">
          <thead>
            <tr>
              <th>Teacher</th>
              <th>School and place</th>
              <th>Teaches</th>
              <th>Contact</th>
              <th>Screencast</th>
              <th>Note</th>
              <th>AI credit</th>
              <th>Return link</th>
            </tr>
          </thead>
          <tbody>
            {people.map(({ t, name, email }) => (
              <tr>
                <td>
                  <a href={`/assistants/ai-histories?user_id=${t.person_id}`}>{name}</a>
                  <div class="meta">Joined {t.joined_at.toISOString().slice(0, 10)}</div>
                </td>
                <td>
                  {t.school}, {t.place}
                </td>
                <td>{t.subjects}</td>
                <td>
                  {email}
                  {t.contact === "" ? null : <div>{t.contact}</div>}
                </td>
                <td>{t.screencast ? "Yes" : "No"}</td>
                <td>{t.note}</td>
                <td>
                  {money(t.spent)} used of {money(t.budget)}
                  <form method="post" action={`/assistants/leapfrog/admin/${t.person_id}/add`}>
                    <button class="button button-plain" type="submit">
                      Add $10
                    </button>
                  </form>
                </td>
                <td>{`${kit.home}/leapfrog/${t.return_code}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
    return screen(c, kit, "Project Leapfrog teachers", body);
  });

  // Adds $10 to a teacher's space; their warnings start again. Kept in the admin record.
  router.post("/leapfrog/admin/:person/add", async (c) => {
    const actor = await actorOf(kit.db, c);
    if (!allowed(actor, "assistants.read-all-chats")) return c.notFound();
    const p = c.req.param("person");
    const t = await teacherOf(kit.db, p);
    if (t !== null) {
      await kit.db.sql`
        update assistants_leapfrog_teachers set budget = budget + 10, warned = 0
        where person_id = ${p}`;
      if (actor.personId !== null && (actor.level === "admin" || actor.level === "master_admin"))
        await kit.adminRecord.add({
          personId: actor.personId,
          level: actor.level,
          action: "leapfrog-add-credit",
          note: `Added $10 of AI credit to the Leapfrog space of ${p}.`,
        });
    }
    return c.redirect("/leapfrog/admin", 303);
  });
}
