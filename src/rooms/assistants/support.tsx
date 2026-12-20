// Supporting Needpedia (LNP42e), at /support (also /donate). Tony: "we should also give users an
// option to subscribe for 1 or 5 dollars a month and I'll get an alert so I can set that system
// up for them." "Instead of giving them an email and hopin they use it, I wanna provide the
// email and a box that let's them just notify us directly." Each press becomes a phone alert.
// LNP43, redone. Tony: "/Subscription could look nicer, let's redo the whole thing." Every
// tile is a full-width row. LNP43c: one Subscribe tile where people pick what (server space, AI
// credits, or simply a monthly donation) and how much; their subscriptions are listed there and
// in Settings. Tony: "If they buy anything, their subscription should be listed there and in
// their /settings section."
import type { Kit } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { Icon, STAMP } from "../../theme/offers.tsx";
import { DONATE_LINKS } from "../../core/adapters/offers.ts";
import { openTasks } from "../task-cards/offers.tsx";

export const SUPPORT_ADDRESS = "/support";
const CONTACT = "Info@Needpedia.org";
// No flood: a few a person each hour, and a ceiling for everyone together.
const EACH_HOUR = 3;
const ALL_HOUR = 30;
// A subscription is whole dollars a month, up to this much; a person has at most this many.
const MOST_DOLLARS = 500;
const MOST_SUBS = 20;

// What each dollar a month adds (LNP43, Tony: "We need to workout how much they should get.
// Remember to estimate a bit high."). Our costs guessed high: after the payment fee, about half
// of each dollar goes to the resource. An AI credit is about one words-piece an answer writes; a
// quick answer costs us roughly 1 to 3 cents. Disk with backups is guessed at 20 cents a
// gigabyte a month. Tony can change these numbers here.
export const PER_DOLLAR = { spaceGb: 1, aiCredits: 5000 } as const;

export type SubWhat = "space" | "ai" | "donate";
export const SUB_WORDS: Record<SubWhat, string> = {
  space: "Server space",
  ai: "AI credits",
  donate: "Monthly donation",
};

// What a subscription adds, in words: "3 GB more server space each month".
export function subGets(what: SubWhat, dollars: number): string {
  // A space limit, not disk bought for each person: we add disk in blocks as subscriptions grow
  // (Tony, LNP43c: "for now there's a few jumps even if I buy server space elsewhere").
  if (what === "space")
    return `your server space limit raised by ${dollars * PER_DOLLAR.spaceGb} GB`;
  if (what === "ai")
    return `${(dollars * PER_DOLLAR.aiCredits).toLocaleString("en-US")} more AI credits each month`;
  return "a monthly donation to Needpedia";
}

const KIND_WORDS: Record<string, string> = {
  subscribe: "subscribed",
  question: "has a question",
  idea: "has an idea for Needpedia",
  partner: "would like to work together",
  other: "wrote to us",
};

function emailOk(e: string): boolean {
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e);
}

export type Subscription = {
  id: string;
  what: SubWhat;
  dollars: number;
  status: "asked" | "active" | "stopped";
  at: Date;
};

// A person's subscriptions that aren't stopped, newest first.
export async function subscriptionsOf(db: Database, personId: string): Promise<Subscription[]> {
  return db.sql<Subscription[]>`
    select id, what, dollars, status, at from assistants_subscriptions
    where person_id = ${personId} and status <> 'stopped' order by at desc limit ${MOST_SUBS}`;
}

// Saves what they asked and alerts Tony. The words back to them, or a problem.
export async function supportAsked(
  kit: Kit,
  holder: string,
  personId: string | null,
  name: string,
  accountEmail: string,
  form: { kind: string; email: string; said: string; what?: string; dollars?: string },
): Promise<string> {
  const kind = form.kind in KIND_WORDS ? form.kind : "other";
  const email = (form.email.trim() || accountEmail).slice(0, 254);
  let sub: { what: SubWhat; dollars: number } | null = null;
  if (kind === "subscribe") {
    if (personId === null) return "Please sign in first to subscribe.";
    const what = form.what === "ai" || form.what === "donate" ? form.what : "space";
    const dollars = Math.floor(Number(form.dollars ?? ""));
    if (!Number.isFinite(dollars) || dollars < 1 || dollars > MOST_DOLLARS)
      return `Please pick a whole number of dollars, from 1 to ${MOST_DOLLARS}.`;
    if ((await subscriptionsOf(kit.db, personId)).length >= MOST_SUBS)
      return `You have ${MOST_SUBS} subscriptions already. Write to ${CONTACT} for more.`;
    sub = { what, dollars };
  } else {
    if (personId === null && !emailOk(email)) return "Please add your email so we can write back.";
    if (form.said.trim() === "") return "Please write a few words for us.";
  }
  if (email !== "" && !emailOk(email)) return "That email doesn't look right.";
  const recent = await kit.db.sql<{ mine: number; all: number }[]>`
    select count(*) filter (where holder = ${holder})::int as mine, count(*)::int as all
    from assistants_support where at > now() - interval '1 hour'`;
  if ((recent[0]?.mine ?? 0) >= EACH_HOUR || (recent[0]?.all ?? 0) >= ALL_HOUR)
    return `We already have your note. Thank you! Anything more: ${CONTACT}.`;
  const said = form.said.trim().slice(0, 2000);
  const plan = sub === null ? "" : `$${sub.dollars} a month, ${subGets(sub.what, sub.dollars)}`;
  await kit.db.sql`
    insert into assistants_support (id, holder, kind, email, said)
    values (${newId()}, ${holder}, ${kind}, ${email}, ${plan === "" ? said : `[${plan}] ${said}`.trim()})`;
  if (sub !== null && personId !== null)
    await kit.db.sql`
      insert into assistants_subscriptions (id, person_id, what, dollars)
      values (${newId()}, ${personId}, ${sub.what}, ${sub.dollars})`;
  const who = personId === null ? `A visitor (${email})` : `${name} (${email || "no email"})`;
  const what = (KIND_WORDS[kind] ?? "wrote to us") + (plan === "" ? "" : `: ${plan}`);
  const words = `Support: ${who} ${what}.`;
  await kit.events.emit("assistants.support", { personId, throughAssistant: false }, null, {
    said: said === "" ? words : `${words} They said: ${said.slice(0, 300)}`,
    link: "/phone-alerts/activity",
  });
  return sub !== null
    ? "Thank you! Your subscription is listed below. We'll email you soon to finish setting it up."
    : "Thank you! We got your note and will write back soon.";
}

// A person stops one of their subscriptions; Tony is told.
export async function stopSubscription(
  kit: Kit,
  personId: string,
  name: string,
  id: string,
): Promise<string> {
  if (!isId(id)) return "That subscription wasn't found.";
  const rows = await kit.db.sql<{ what: SubWhat; dollars: number }[]>`
    update assistants_subscriptions set status = 'stopped', stopped_at = now()
    where id = ${id} and person_id = ${personId} and status <> 'stopped'
    returning what, dollars`;
  const r = rows[0];
  if (r === undefined) return "That subscription wasn't found.";
  await kit.events.emit("assistants.support", { personId, throughAssistant: false }, null, {
    said: `Support: ${name} stopped a subscription: $${r.dollars} a month, ${subGets(r.what, r.dollars)}.`,
    link: "/phone-alerts/activity",
  });
  return "Your subscription is stopped.";
}

// Subscriptions Yvonne put together (LNP43, Tony: "It would be cool if Yvonne could facilitate
// thransactions too"). Once the person says yes she writes [[subscribe: space=3; ai=2]], dollars
// a month for each; each becomes a subscription, as from the page.
const SUB_MARK = /\[\[\s*subscribe\s*:([^\]]*)\]\]/gi;

export async function actOnSubscribe(
  kit: Kit,
  holder: string,
  personId: string | null,
  name: string,
  email: string,
  answer: string,
): Promise<string> {
  let out = answer;
  for (const m of [...answer.matchAll(SUB_MARK)]) {
    if (personId === null) {
      out = out.replace(
        m[0],
        "\n(Please sign in first to subscribe: needpedia.org/accounts/sign-in)\n",
      );
      continue;
    }
    const done: string[] = [];
    for (const bit of (m[1] ?? "").split(/[;,]/)) {
      const f = /^\s*(space|ai|donate|donation)\s*=\s*\$?(\d{1,3})\s*$/i.exec(bit);
      if (f === null) continue;
      const w = (f[1] ?? "").toLowerCase();
      const what: SubWhat = w === "ai" ? "ai" : w === "space" ? "space" : "donate";
      const said = await supportAsked(kit, holder, personId, name, email, {
        kind: "subscribe",
        email: "",
        said: "Asked through Yvonne",
        what,
        dollars: f[2] ?? "",
      });
      done.push(
        said.startsWith("Thank you")
          ? `$${f[2] ?? ""} a month, ${subGets(what, Number(f[2]))}`
          : `not added (${said})`,
      );
    }
    out = out.replace(
      m[0],
      done.length === 0
        ? ""
        : `\n(Subscriptions added: ${done.join("; ")}. They're listed at needpedia.org/support ` +
            "and in Settings. We'll email you soon to finish setting them up.)\n",
    );
  }
  return out;
}

// What Yvonne is told about supporting Needpedia, with the open tasks when the person's message
// is about helping (LNP43c).
export async function supportHow(db: Database, said: string): Promise<string> {
  const lines = [
    "\n\nSupporting Needpedia (needpedia.org/support). Subscriptions are whole dollars a month,",
    `added one at a time: server space (their space limit up ${PER_DOLLAR.spaceGb} GB for each dollar),`,
    `AI credits (${PER_DOLLAR.aiCredits.toLocaleString("en-US")} more a month for each dollar), or`,
    "simply a monthly donation. Every subscription also gets full access to our videos and other",
    "content on Patreon. You can put subscriptions together for a signed-in person: once they say",
    "yes to what you offered, add one line like [[subscribe: space=3; ai=2; donate=5]] (dollars a",
    "month for each) and they're added and listed on that page and in Settings; we email them to",
    "finish setting up. Also: donating through PayPal, tax-deductibly or on Patreon (links on the",
    "page), supporting an idea by making an Idea post (needpedia.org/posts/new?type=idea), or",
    "volunteering on tasks groups post.",
  ];
  if (!/\b(tasks?|volunteer\w*|help\s+out|gigs?|donate\s+time|pitch\s+in)\b/i.test(said))
    return lines.join(" ");
  const tasks = await openTasks(db, 8);
  const list =
    tasks.length === 0
      ? " No groups have open tasks posted right now; suggest they check back, or ask a group" +
        " they care about what it needs."
      : " Open tasks posted right now (offer the ones that fit them, with links):" +
        tasks
          .map(
            (t) =>
              `\n- ${t.title}${t.group === "" ? "" : ` (group: ${t.group})`}, ${t.priority}, about ` +
              `${t.hours} hours: needpedia.org/task-cards/${t.id}`,
          )
          .join("");
  return lines.join(" ") + list;
}

// A round choice drawn as a pill; the real round button stays for keyboards and screen readers.
function Pill(props: { name: string; value: string; label: string; checked?: boolean }) {
  return (
    <label class="support-pill">
      <input type="radio" name={props.name} value={props.value} checked={props.checked === true} />
      <span>{props.label}</span>
    </label>
  );
}

// One company mark in the "we accept" row, with its name for screen readers and on hover.
function Mark(props: { icon: string; label: string }) {
  return (
    <span class={`support-mark support-mark-${props.icon}`} title={props.label}>
      <Icon name={props.icon} label={props.label} />
    </span>
  );
}

// A big link out to a giving page. Addresses come only from DONATE_LINKS.
function GoButton(props: { href: string; label: string; icon?: string }) {
  return (
    <a class="button button-main support-go" href={props.href} rel="noopener">
      {props.icon === undefined ? null : <Icon name={props.icon} />}
      <span>{props.label}</span>
    </a>
  );
}

// One tile, a full-width row: icon, words, then what to press (LNP43, Tony: "Let's make all
// these tiles horizontal").
function Tile(props: {
  id: string;
  icon: string;
  title: string;
  action?: unknown;
  children?: unknown;
}) {
  return (
    <section class="support-card" id={props.id}>
      <span class="support-card-icon">
        <Icon name={props.icon} />
      </span>
      <div class="support-card-body">
        <h2>{props.title}</h2>
        {props.children}
      </div>
      {props.action === undefined ? null : <div class="support-card-act">{props.action}</div>}
    </section>
  );
}

const STATUS_WORDS: Record<string, string> = { asked: "Starting soon", active: "Active" };

// A person's subscriptions with a Stop button each; on the Support page and in Settings.
export function SubscriptionList(props: { subs: Subscription[]; back: string }) {
  if (props.subs.length === 0) return <p class="support-small">No subscriptions right now.</p>;
  const total = props.subs.reduce((n, s) => n + s.dollars, 0);
  return (
    <div class="support-subs">
      <ul>
        {props.subs.map((s) => (
          <li>
            <span class="support-sub-what">
              <strong>${s.dollars} a month</strong> {SUB_WORDS[s.what]}:{" "}
              {subGets(s.what, s.dollars)}
            </span>
            <span class={`support-chip support-chip-${s.status}`}>
              {STATUS_WORDS[s.status] ?? ""}
            </span>
            <form method="post" action="/assistants/support/stop" class="support-stop">
              <input type="hidden" name="id" value={s.id} />
              <input type="hidden" name="back" value={props.back} />
              <button type="submit" class="button button-plain small">
                Stop
              </button>
            </form>
          </li>
        ))}
      </ul>
      <p class="support-small">Total: ${total} a month.</p>
    </div>
  );
}

// The Settings card (LNP43c).
export function SubscriptionsCard(props: { subs: Subscription[] }) {
  return (
    <details class="card settings-card" id="subscriptions" open={props.subs.length > 0}>
      <summary>
        <h2>Your Subscriptions</h2>
      </summary>
      <SubscriptionList subs={props.subs} back="/Settings#subscriptions" />
      <p>
        <a class="button button-plain" href="/support#subscribe">
          Add a subscription
        </a>
      </p>
    </details>
  );
}

export function SupportPage(props: {
  signedIn: boolean;
  email: string;
  note: string;
  subs: Subscription[];
}) {
  return (
    <div class="support-page">
      <div class="support-hero">
        <img class="support-logo" src="/site-pages/picture/support-logo" alt="" />
        <h1>Support Needpedia</h1>
        <p class="support-lead">
          Good ideas are everywhere, but people often lack the connections, resources, and support
          to bring them to life. Needpedia aims to change that by creating a shared archive of ideas
          and a collection of tools that make it easy for anyone to find the best ideas on Earth and
          help make them a reality.
        </p>
        <p class="support-sub">
          Every bit helps keep it fast, free and independent. We&#39;re very grateful for any
          support you can give.
        </p>
      </div>
      {props.note === "" ? null : <p class="notice support-note">{props.note}</p>}

      <div class="support-ways">
        <Tile
          id="subscribe"
          icon="bulb-globe"
          title="Subscribe to Needpedia"
          action={
            props.signedIn ? (
              <button type="submit" class="button button-main" form="support-sub-form">
                Subscribe
              </button>
            ) : (
              <a class="button button-main" href="/accounts/sign-in">
                Sign in to subscribe
              </a>
            )
          }
        >
          <p>
            We provide users as much as we can, but with our limited resources they can run out
            pretty quickly. If you or your community needs more resources, feel free to subscribe
            for more. Every subscription also gets you full access to our videos and other content
            on Patreon.
          </p>
          <ul class="support-rates">
            <li>
              <strong>Server space:</strong> your space limit goes up {PER_DOLLAR.spaceGb} GB for
              every $1 a month
            </li>
            <li>
              <strong>AI credits:</strong> {PER_DOLLAR.aiCredits.toLocaleString("en-US")} more each
              month for every $1
            </li>
            <li>
              <strong>Monthly donation:</strong> any amount, simply to support Needpedia
            </li>
          </ul>
          {props.signedIn ? (
            <form
              class="support-sub-form"
              id="support-sub-form"
              method="post"
              action="/assistants/support"
            >
              <input type="hidden" name="kind" value="subscribe" />
              <div class="support-pills" role="radiogroup" aria-label="Subscribe for">
                <Pill name="what" value="space" label="Server space" checked />
                <Pill name="what" value="ai" label="AI credits" />
                <Pill name="what" value="donate" label="Monthly donation" />
              </div>
              <label class="support-dollars">
                <span>$</span>
                <input
                  type="number"
                  name="dollars"
                  value="5"
                  min="1"
                  max={String(MOST_DOLLARS)}
                  step="1"
                  inputmode="numeric"
                  aria-label="Dollars a month"
                />
                <span>a month</span>
              </label>
              <p
                class="support-small support-gets"
                data-space={String(PER_DOLLAR.spaceGb)}
                data-ai={String(PER_DOLLAR.aiCredits)}
                aria-live="polite"
              >
                You get {subGets("space", 5)}.
              </p>
            </form>
          ) : null}
          {props.subs.length === 0 ? null : (
            <div class="support-yours">
              <h3>Your subscriptions</h3>
              <SubscriptionList subs={props.subs} back="/support#subscribe" />
            </div>
          )}
        </Tile>

        <Tile
          id="donate"
          icon="fa-paypal"
          title="Donate with PayPal"
          action={<GoButton href={DONATE_LINKS.paypal} label="Donate with PayPal" />}
        >
          <p>Quick and simple. No PayPal account needed.</p>
          <div class="support-accept">
            <span class="support-accept-label">We accept</span>
            <Mark icon="fa-paypal" label="PayPal" />
            <Mark icon="fa-cc-visa" label="Visa" />
            <Mark icon="fa-cc-mastercard" label="Mastercard" />
            <Mark icon="fa-cc-amex" label="American Express" />
            <Mark icon="fa-cc-discover" label="Discover" />
            <Mark icon="fa-cc-apple-pay" label="Apple Pay" />
          </div>
        </Tile>

        <Tile
          id="tax-deductible"
          icon="university"
          title="Give tax-deductibly"
          action={<GoButton href={DONATE_LINKS.taxfree} label="Make a tax-deductible donation" />}
        >
          <p>
            Give through our fiscal sponsor, The Know Agenda Foundation, a 501(c)(3) that helps
            young nonprofits and innovators in humanitarian tech. A portion of every donation made
            through their page also supports their work.
          </p>
        </Tile>

        <Tile
          id="patreon"
          icon="fa-patreon"
          title="Join us on Patreon"
          action={<GoButton href={DONATE_LINKS.patreon} label="Support us on Patreon" />}
        >
          <p>
            See our videos and other content on Patreon, and help us raise funding while you&#39;re
            there. Subscribing here directly gets you full access to all of it too.
          </p>
        </Tile>

        <Tile
          id="idea"
          icon="lightbulb"
          title="Want to support an idea?"
          action={
            <a class="button button-main" href="/posts/new?type=idea">
              Make an Idea post
            </a>
          }
        >
          <p>
            Our Idea posts are made for it. Instead of all the money going to Needpedia and hoping
            it makes its way to the various projects you like, the funding is decentralized and can
            go to anyone you want. This is why we&#39;ve also created a variety of tools for
            building trust, such as the <a href="/impacts">Impact section</a> and the Layer System.
            If no one has yet, just make an Idea post for it and start sharing it with people. Our
            AI can help you with that too.
          </p>
          <p>
            Just be careful about potential scams. We also welcome any ideas you have for improving
            our platform further.
          </p>
        </Tile>

        <Tile
          id="help"
          icon="users"
          title="Volunteer"
          action={
            <a class="button button-main" href="/AI" data-open-helper="yes">
              Ask Yvonne about tasks
            </a>
          }
        >
          <p>
            We make it extremely easy to help us by listing what specific tasks we need help with
            online, right here on our own site. Each group account is dedicated to different things
            but our AI can see all of them. So really it&#39;s as easy as letting us know you wanna
            help and mentioning a thing or two about how, or what skills you have. Many hands make
            light work, so our goal is to create a community of people who can simply sign up to
            help with the individual tasks or roles they&#39;d like to help with, and if any gaps
            remain the community has countless options for handling that too.
          </p>
        </Tile>

        <Tile
          id="tell-us"
          icon="comment-dots"
          title="Questions or ideas?"
          action={
            <button type="submit" class="button button-main" form="support-tell-form">
              Let us know
            </button>
          }
        >
          <p>
            Write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>, or send us a message here.
          </p>
          <form
            class="support-form"
            id="support-tell-form"
            method="post"
            action="/assistants/support"
          >
            <input type="hidden" name="kind" value="question" />
            <label class="field">
              <span>Your email</span>
              <input type="email" name="email" value={props.email} autocomplete="email" />
            </label>
            <label class="field">
              <span>Your message</span>
              <textarea name="said" rows={4} maxlength={2000}></textarea>
            </label>
          </form>
        </Tile>
      </div>
      <script src={`/browser/support-page.js?v=${STAMP}`} defer></script>
    </div>
  );
}
