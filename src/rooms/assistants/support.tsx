// Supporting Needpedia (LNP42e), at /support (also /donate). Tony: "we should also give users an
// option to subscribe for 1 or 5 dollars a month and I'll get an alert so I can set that system
// up for them." "Instead of giving them an email and hopin they use it, I wanna provide the
// email and a box that let's them just notify us directly." Each press becomes a phone alert.
// LNP43, redone. Tony: "/Subscription could look nicer, let's redo the whole thing." Every
// tile is a full-width row. LNP43c: one Subscribe tile where people pick what (server space, AI
// credits, or simply a monthly donation) and how much; their subscriptions are listed there and
// in Settings. Tony: "If they buy anything, their subscription should be listed there and in
// their /settings section."
// LNP44: real monthly payments through PayPal (see src/core/adapters/payments.ts). Subscribe
// saves the subscription, then PayPal's own button finishes it; once PayPal says it's paid it
// turns Active, AI credits are added each month it's paid, and server space is raised while
// it's active. Stop also cancels it at PayPal. PayPal is asked about each one every few hours.
import type { Kit } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { Icon, STAMP } from "../../theme/offers.tsx";
import { DONATE_LINKS } from "../../core/adapters/offers.ts";
import type { Actor } from "../../core/permissions/offers.ts";
import { openTasks } from "../task-cards/offers.tsx";
import { nameOf } from "../accounts/offers.tsx";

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

// Monthly, or paid once (LNP44b).
export type Often = "monthly" | "once";
// Server space paid once stays raised this long.
const ONCE_DAYS = 30;

// What a subscription adds, in words: "3 GB more server space each month".
export function subGets(what: SubWhat, dollars: number, often: Often = "monthly"): string {
  // A space limit, not disk bought for each person: we add disk in blocks as subscriptions grow
  // (Tony, LNP43c: "for now there's a few jumps even if I buy server space elsewhere").
  const once = often === "once";
  if (what === "space")
    return `your server space limit raised by ${dollars * PER_DOLLAR.spaceGb} GB${once ? " for a month" : ""}`;
  if (what === "ai")
    return `${(dollars * PER_DOLLAR.aiCredits).toLocaleString("en-US")} more AI credits${once ? "" : " each month"}`;
  return once ? "a one-time donation to Needpedia" : "a monthly donation to Needpedia";
}

// "$5 a month" or "$5 once".
export function priceWords(dollars: number, often: Often): string {
  return `$${dollars} ${often === "once" ? "once" : "a month"}`;
}

function whatWords(what: SubWhat, often: Often): string {
  return what === "donate" && often === "once" ? "Donation" : SUB_WORDS[what];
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
  often: Often;
  ends_at: Date | null;
};

// A person's subscriptions that aren't stopped, newest first.
export async function subscriptionsOf(db: Database, personId: string): Promise<Subscription[]> {
  return db.sql<Subscription[]>`
    select id, what, dollars, status, at, often, ends_at from assistants_subscriptions
    where person_id = ${personId} and status <> 'stopped' order by at desc limit ${MOST_SUBS}`;
}

// Gigabytes of server space active subscriptions add: one person's, or everyone's together.
export async function subscribedGb(db: Database, personId: string | null): Promise<number> {
  const rows = await db.sql<{ n: string }[]>`
    select coalesce(sum(dollars), 0)::text as n from assistants_subscriptions
    where what = 'space' and status = 'active'
      and (${personId}::text is null or person_id = ${personId})`;
  return Number(rows[0]?.n ?? "0") * PER_DOLLAR.spaceGb;
}

// The PayPal plan people buy a quantity of; made the first time it's needed. Empty when this
// copy has no PayPal keys or PayPal couldn't make it.
export async function planOf(kit: Kit): Promise<string> {
  if (!kit.payments.ready) return "";
  const rows = await kit.db.sql<{ plan_id: string }[]>`
    select plan_id from assistants_pay_plans where name = 'monthly'`;
  if (rows[0] !== undefined) return rows[0].plan_id;
  const made = await kit.payments.makePlan();
  if (made === null || !/^P-[A-Za-z0-9-]{2,60}$/.test(made)) return "";
  await kit.db.sql`
    insert into assistants_pay_plans (name, plan_id) values ('monthly', ${made})
    on conflict (name) do nothing`;
  const now = await kit.db.sql<{ plan_id: string }[]>`
    select plan_id from assistants_pay_plans where name = 'monthly'`;
  return now[0]?.plan_id ?? "";
}

// One subscription waiting for its PayPal button, for the Support page.
export type PayStart = {
  id: string;
  what: SubWhat;
  dollars: number;
  often: Often;
  plan: string;
  script: string;
};

export async function payStartOf(kit: Kit, personId: string, id: string): Promise<PayStart | null> {
  if (!isId(id) || !kit.payments.ready) return null;
  const rows = await kit.db.sql<{ what: SubWhat; dollars: number; often: Often }[]>`
    select what, dollars, often from assistants_subscriptions
    where id = ${id} and person_id = ${personId} and status = 'asked'`;
  const r = rows[0];
  if (r === undefined) return null;
  if (r.often === "once") return { ...r, id, plan: "", script: kit.payments.onceScript };
  const plan = await planOf(kit);
  if (plan === "") return null;
  return { ...r, id, plan, script: kit.payments.buttonScript };
}

// Adds AI credits to a person (given by the assistants room, which keeps the credits).
export type GiveCredits = (personId: string, credits: number) => Promise<void>;

type PayRow = {
  id: string;
  person_id: string;
  what: SubWhat;
  dollars: number;
  status: string;
  paypal_id: string | null;
  paid_at: Date | null;
};

// Tony hears of each one: an alert (his phone, the Activity page and the pop-ups on his
// computer) and an email to Needpedia's inbox (LNP44b, Tony: "Let us know didn't create a pop
// up or sound, or email").
async function alertTony(kit: Kit, personId: string | null, said: string): Promise<void> {
  await kit.events.emit("assistants.support", { personId, throughAssistant: false }, null, {
    said,
    link: "/phone-alerts/activity",
  });
  try {
    await kit.email.send({
      to: CONTACT,
      subject: said.replace(/\s+/g, " ").slice(0, 120),
      text: `${said}\n\nAll of them: ${kit.home}/phone-alerts/activity`,
    });
  } catch {
    // An email that can't go out still leaves the alert.
  }
}

// Paying once (LNP44b): PayPal's button finished and the person approved order orderId. It's
// taken here, and only counts when it's for this one, the full amount, in dollars.
export async function oncePaid(
  kit: Kit,
  personId: string,
  id: string,
  orderId: string,
  give: GiveCredits,
): Promise<string> {
  if (!isId(id)) return "That payment wasn't found.";
  const rows = await kit.db.sql<{ what: SubWhat; dollars: number }[]>`
    select what, dollars from assistants_subscriptions
    where id = ${id} and person_id = ${personId} and often = 'once' and status = 'asked'
      and paypal_id is null`;
  const row = rows[0];
  if (row === undefined) return "That payment wasn't found, or it's already paid.";
  const got = await kit.payments.capture(orderId);
  if (got === null) return "PayPal didn't take the payment. Nothing was charged; please try again.";
  if (got.ours !== id || got.dollars !== row.dollars)
    return "That payment doesn't match this one. Please write to us.";
  const space = row.what === "space";
  const saved = await kit.db.sql`
    update assistants_subscriptions
    set paypal_id = ${orderId}, paid_at = now(), paid_months = 1, checked_at = now(),
      status = ${space ? "active" : "stopped"},
      stopped_at = ${space ? null : new Date()},
      ends_at = ${space ? new Date(Date.now() + ONCE_DAYS * 86400000) : null}
    where id = ${id} and paypal_id is null
      and not exists (select 1 from assistants_subscriptions where paypal_id = ${orderId})
    returning id`;
  if (saved.length === 0) return "That payment is already used.";
  if (row.what === "ai") await give(personId, row.dollars * PER_DOLLAR.aiCredits);
  const name = (await nameOf(kit.db, personId)) ?? "Someone";
  await alertTony(
    kit,
    personId,
    `Support: ${name} paid once: $${row.dollars}, ${subGets(row.what, row.dollars, "once")}.`,
  );
  if (row.what === "ai")
    return `Thank you! ${(row.dollars * PER_DOLLAR.aiCredits).toLocaleString("en-US")} AI credits were added.`;
  if (space) return "Thank you! Your server space is raised for the next month.";
  return "Thank you so much for your donation!";
}

// Brings one subscription up to date with what PayPal says: Active once it's running, credits
// for each new payment, stopped when PayPal ended it. Gives back its words for the person.
async function settle(kit: Kit, row: PayRow, give: GiveCredits): Promise<string> {
  if (row.paypal_id === null) return "";
  const p = await kit.payments.check(row.paypal_id);
  await kit.db.sql`update assistants_subscriptions set checked_at = now() where id = ${row.id}`;
  if (p === null) return "We couldn't reach PayPal just now. We'll check again soon.";
  const name = (await nameOf(kit.db, row.person_id)) ?? "Someone";
  const plan = `$${row.dollars} a month, ${subGets(row.what, row.dollars)}`;
  if (p.status === "ended") {
    if (row.status !== "stopped") {
      await kit.db.sql`
        update assistants_subscriptions set status = 'stopped', stopped_at = now()
        where id = ${row.id}`;
      await alertTony(
        kit,
        row.person_id,
        `Support: ${name}'s subscription ended at PayPal: ${plan}.`,
      );
    }
    return "PayPal says this subscription has ended.";
  }
  if (p.status === "pending") return "PayPal is still starting your subscription.";
  if (row.status === "asked") {
    await kit.db.sql`update assistants_subscriptions set status = 'active' where id = ${row.id}`;
    await alertTony(kit, row.person_id, `Support: ${name} started paying: ${plan}.`);
  }
  const paid = p.lastPaid === null ? null : new Date(p.lastPaid);
  if (
    paid !== null &&
    !Number.isNaN(paid.getTime()) &&
    (row.paid_at === null || paid > row.paid_at)
  ) {
    const took = await kit.db.sql`
      update assistants_subscriptions set paid_at = ${paid}, paid_months = paid_months + 1
      where id = ${row.id} and (paid_at is null or paid_at < ${paid}) returning id`;
    if (took.length > 0 && row.what === "ai")
      await give(row.person_id, row.dollars * PER_DOLLAR.aiCredits);
  }
  return "Thank you! Your subscription is active.";
}

// PayPal's button finished: the person approved subscription paypalId for our subscription id.
// It must be theirs, for this plan and amount, before it counts.
export async function subscriptionPaid(
  kit: Kit,
  personId: string,
  id: string,
  paypalId: string,
  give: GiveCredits,
): Promise<string> {
  if (!isId(id)) return "That subscription wasn't found.";
  const rows = await kit.db.sql<PayRow[]>`
    select id, person_id, what, dollars, status, paypal_id, paid_at from assistants_subscriptions
    where id = ${id} and person_id = ${personId} and status <> 'stopped' and often = 'monthly'`;
  const row = rows[0];
  if (row === undefined) return "That subscription wasn't found.";
  if (row.paypal_id === null) {
    const p = await kit.payments.check(paypalId);
    if (p === null) return "We couldn't check that with PayPal. Please try again in a minute.";
    const plan = await planOf(kit);
    if (p.ours !== id || p.planId !== plan || p.quantity !== row.dollars)
      return "That PayPal subscription doesn't match this one. Please write to us.";
    const saved = await kit.db.sql`
      update assistants_subscriptions set paypal_id = ${p.id}
      where id = ${id} and paypal_id is null
        and not exists (select 1 from assistants_subscriptions where paypal_id = ${p.id})
      returning id`;
    if (saved.length === 0) return "That PayPal subscription is already used.";
    row.paypal_id = p.id;
  }
  return settle(kit, row, give);
}

// Asks PayPal about subscriptions that have a PayPal ID: waiting ones every run, running ones
// every few hours (a payment a month is enough to notice within hours).
export async function checkPayments(kit: Kit, give: GiveCredits): Promise<void> {
  // Server space paid once runs out after its month.
  await kit.db.sql`
    update assistants_subscriptions set status = 'stopped', stopped_at = now()
    where often = 'once' and status = 'active' and ends_at < now()`;
  if (!kit.payments.ready) return;
  const rows = await kit.db.sql<PayRow[]>`
    select id, person_id, what, dollars, status, paypal_id, paid_at from assistants_subscriptions
    where paypal_id is not null and status <> 'stopped' and often = 'monthly'
      and (checked_at is null
        or checked_at < now() - (case when status = 'asked' then interval '10 minutes'
          else interval '3 hours' end))
    order by checked_at nulls first limit 40`;
  for (const row of rows) await settle(kit, row, give);
}

// Saves what they asked and alerts Tony. The words back to them, or a problem.
type Form = {
  kind: string;
  email: string;
  said: string;
  what?: string;
  dollars?: string;
  often?: string;
};

export async function supportAsked(
  kit: Kit,
  holder: string,
  personId: string | null,
  name: string,
  accountEmail: string,
  form: Form,
): Promise<{ said: string; payId: string }> {
  const r = await asked(kit, holder, personId, name, accountEmail, form);
  return typeof r === "string" ? { said: r, payId: "" } : r;
}

async function asked(
  kit: Kit,
  holder: string,
  personId: string | null,
  name: string,
  accountEmail: string,
  form: Form,
): Promise<string | { said: string; payId: string }> {
  const kind = form.kind in KIND_WORDS ? form.kind : "other";
  const email = (form.email.trim() || accountEmail).slice(0, 254);
  let sub: { what: SubWhat; dollars: number; often: Often } | null = null;
  if (kind === "subscribe") {
    if (personId === null) return "Please sign in first to subscribe.";
    const what = form.what === "ai" || form.what === "donate" ? form.what : "space";
    const dollars = Math.floor(Number(form.dollars ?? ""));
    if (!Number.isFinite(dollars) || dollars < 1 || dollars > MOST_DOLLARS)
      return `Please pick a whole number of dollars, from 1 to ${MOST_DOLLARS}.`;
    if ((await subscriptionsOf(kit.db, personId)).length >= MOST_SUBS)
      return `You have ${MOST_SUBS} subscriptions already. Write to ${CONTACT} for more.`;
    sub = { what, dollars, often: form.often === "once" ? "once" : "monthly" };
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
  const plan =
    sub === null
      ? ""
      : `${priceWords(sub.dollars, sub.often)}, ${subGets(sub.what, sub.dollars, sub.often)}`;
  await kit.db.sql`
    insert into assistants_support (id, holder, kind, email, said)
    values (${newId()}, ${holder}, ${kind}, ${email}, ${plan === "" ? said : `[${plan}] ${said}`.trim()})`;
  const subId = newId();
  if (sub !== null && personId !== null)
    await kit.db.sql`
      insert into assistants_subscriptions (id, person_id, what, dollars, often)
      values (${subId}, ${personId}, ${sub.what}, ${sub.dollars}, ${sub.often})`;
  const who = personId === null ? `A visitor (${email})` : `${name} (${email || "no email"})`;
  const kindWords =
    sub?.often === "once" ? "wants to pay once" : (KIND_WORDS[kind] ?? "wrote to us");
  const what = kindWords + (plan === "" ? "" : `: ${plan}`);
  const words = `Support: ${who} ${what}.`;
  await alertTony(kit, personId, said === "" ? words : `${words} They said: ${said.slice(0, 300)}`);
  if (sub === null) return "Thank you! We got your note and will write back soon.";
  if (kit.payments.ready)
    return {
      said:
        sub.often === "once"
          ? "Almost done: press the PayPal button below to pay."
          : "Almost done: press the PayPal button below to start it.",
      payId: subId,
    };
  return "Thank you! Your subscription is listed below. We'll email you soon to finish setting it up.";
}

// A person stops one of their subscriptions; Tony is told.
export async function stopSubscription(
  kit: Kit,
  personId: string,
  name: string,
  id: string,
): Promise<string> {
  if (!isId(id)) return "That subscription wasn't found.";
  // A one-time payment already made has nothing left to stop.
  const rows = await kit.db.sql<{ what: SubWhat; dollars: number; paypal_id: string | null }[]>`
    update assistants_subscriptions set status = 'stopped', stopped_at = now()
    where id = ${id} and person_id = ${personId} and status <> 'stopped'
      and not (often = 'once' and status = 'active')
    returning what, dollars, paypal_id`;
  const r = rows[0];
  if (r === undefined) return "That subscription wasn't found.";
  // Cancelled at PayPal too, so no more payments are taken.
  const cancelled =
    r.paypal_id === null ? null : await kit.payments.cancel(r.paypal_id, "Stopped on Needpedia");
  const atPaypal =
    cancelled === null
      ? ""
      : cancelled
        ? " (cancelled at PayPal too)"
        : ` (PayPal didn't answer: please cancel ${r.paypal_id ?? ""} there by hand)`;
  await alertTony(
    kit,
    personId,
    `Support: ${name} stopped a subscription: $${r.dollars} a month, ${subGets(r.what, r.dollars)}${atPaypal}.`,
  );
  return cancelled === false
    ? "Your subscription is stopped. We'll make sure PayPal stops it too."
    : "Your subscription is stopped.";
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
        said.payId !== "" || said.said.startsWith("Thank you")
          ? `$${f[2] ?? ""} a month, ${subGets(what, Number(f[2]))}`
          : `not added (${said.said})`,
      );
    }
    out = out.replace(
      m[0],
      done.length === 0
        ? ""
        : `\n(Subscriptions added: ${done.join("; ")}. They're listed at needpedia.org/support ` +
            (kit.payments.ready
              ? "and in Settings. Press Pay next to each there to start it with PayPal.)\n"
              : "and in Settings. We'll email you soon to finish setting them up.)\n"),
    );
  }
  return out;
}

// What Yvonne is told about supporting Needpedia, with the open tasks when the person's message
// is about helping (LNP43c).
export async function supportHow(db: Database, said: string, actor: Actor): Promise<string> {
  const lines = [
    "\n\nSupporting Needpedia (needpedia.org/support). Subscriptions are whole dollars a month,",
    `added one at a time: server space (their space limit up ${PER_DOLLAR.spaceGb} GB for each dollar),`,
    `AI credits (${PER_DOLLAR.aiCredits.toLocaleString("en-US")} more a month for each dollar), or`,
    "simply a monthly donation. Every subscription also gets full access to our videos and other",
    "content on Patreon. You can put subscriptions together for a signed-in person: once they say",
    "yes to what you offered, add one line like [[subscribe: space=3; ai=2; donate=5]] (dollars a",
    "month for each) and they're added and listed on that page and in Settings; they finish",
    "setting up from that page, where people can also pay once instead. Also: donating through PayPal, tax-deductibly or on Patreon (links on the",
    "page), supporting an idea by making an Idea post (needpedia.org/posts/new?type=idea), or",
    "volunteering on tasks groups post.",
  ];
  if (!/\b(tasks?|volunteer\w*|help\s+out|gigs?|donate\s+time|pitch\s+in)\b/i.test(said))
    return lines.join(" ");
  // Only the kinds they asked about (LNP45d, to save tokens): Available unless they ask for
  // taken or finished ones.
  const kinds = ["Available Tasks"];
  if (/\b(under\s+progress|in\s+progress|being\s+(done|worked)|taken|underway)\b/i.test(said))
    kinds.push("Under Progress");
  if (/\b(completed?|finished|done)\b/i.test(said)) kinds.push("Completed Tasks");
  if (kinds.length > 1 && !/\b(available|open)\b/i.test(said)) kinds.shift();
  const tasks = await openTasks(db, 8, actor, kinds);
  const kindWords = kinds.map((k) => k.replace(" Tasks", "").toLowerCase()).join(" and ");
  const fresh =
    ` This list is looked up fresh for this very message, across every group and post, most` +
    ` pressing then newest first, so it includes anything posted since the chat began. It shows` +
    ` ${kindWords} tasks; if they want other kinds (under progress or completed), they can ask.`;
  const list =
    tasks.length === 0
      ? ` No ${kindWords} tasks are posted right now; suggest they check back, or ask a group` +
        " they care about what it needs." +
        fresh
      : ` ${kindWords[0]?.toUpperCase() ?? ""}${kindWords.slice(1)} tasks posted right now` +
        " (offer the ones that fit them, and take them to one with a Take me there line):" +
        fresh +
        tasks
          .map(
            (t) =>
              `\n- ${t.title}${t.group === "" ? "" : ` (group: ${t.group})`}` +
              `${t.post === "" ? "" : ` (on the post: ${t.post})`}, ${t.priority}, about ` +
              `${t.hours} hours${kinds.length > 1 ? `, ${t.status}` : ""}: /task-cards/${t.id}`,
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

// Without PayPal keys on this copy, an unpaid one is only waiting for us to set it up.
function statusWords(s: Subscription, payReady: boolean): string {
  if (s.status === "active")
    return s.often === "once" && s.ends_at !== null
      ? `Paid, until ${s.ends_at.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
      : "Active";
  return payReady ? "Not paid yet" : "Starting soon";
}

// A person's subscriptions with a Stop button each; on the Support page and in Settings.
export function SubscriptionList(props: { subs: Subscription[]; back: string; payReady: boolean }) {
  if (props.subs.length === 0) return <p class="support-small">No subscriptions right now.</p>;
  const total = props.subs.reduce((n, s) => n + (s.often === "once" ? 0 : s.dollars), 0);
  return (
    <div class="support-subs">
      <ul>
        {props.subs.map((s) => (
          <li>
            <span class="support-sub-what">
              <strong>{priceWords(s.dollars, s.often)}</strong> {whatWords(s.what, s.often)}:{" "}
              {subGets(s.what, s.dollars, s.often)}
            </span>
            <span class={`support-chip support-chip-${s.status}`}>
              {statusWords(s, props.payReady)}
            </span>
            {s.status === "asked" && props.payReady ? (
              <a
                class="button button-main small support-pay"
                href={`/support?pay=${s.id}#subscribe`}
              >
                Pay
              </a>
            ) : null}
            {s.often === "once" && s.status === "active" ? null : (
              <form method="post" action="/assistants/support/stop" class="support-stop">
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="back" value={props.back} />
                <button type="submit" class="button button-plain small">
                  {s.often === "once" ? "Remove" : "Stop"}
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {total === 0 ? null : <p class="support-small">Total: ${total} a month.</p>}
    </div>
  );
}

// The Settings card (LNP43c).
export function SubscriptionsCard(props: { subs: Subscription[]; payReady: boolean }) {
  return (
    <details class="card settings-card" id="subscriptions" open={props.subs.length > 0}>
      <summary>
        <h2>Your Subscriptions</h2>
      </summary>
      <SubscriptionList
        subs={props.subs}
        back="/Settings#subscriptions"
        payReady={props.payReady}
      />
      <p>
        <a class="button button-plain" href="/support#subscribe">
          Add a subscription
        </a>
      </p>
    </details>
  );
}

// PayPal's own button for one subscription (LNP44). The browser script loads PayPal's script
// (its address comes from the adapters) and draws the button here; once the person approves,
// PayPal's subscription ID goes back to us in the form below.
function PayBox(props: { pay: PayStart }) {
  const p = props.pay;
  return (
    <div class="support-paybox" id="support-paybox">
      <h3>{p.often === "once" ? "Pay once" : "Start your subscription"}</h3>
      <p>
        <strong>{priceWords(p.dollars, p.often)}</strong> {whatWords(p.what, p.often)}:{" "}
        {subGets(p.what, p.dollars, p.often)}.{" "}
        {p.often === "once"
          ? "Paid one time, nothing more is taken."
          : "PayPal takes it each month until you stop it, here or in Settings."}{" "}
        Pay with a PayPal account or a card.
      </p>
      <div
        id="paypal-subscribe"
        data-script={p.script}
        data-plan={p.plan}
        data-quantity={String(p.dollars)}
        data-ours={p.id}
        data-once={p.often === "once" ? "yes" : "no"}
        data-what={`${whatWords(p.what, p.often)}, Needpedia`}
      ></div>
      <p class="support-small support-pay-wait" aria-live="polite">
        Loading PayPal&#39;s button.
      </p>
      <form method="post" action="/assistants/support/paid" id="support-paid-form">
        <input type="hidden" name="id" value={p.id} />
        <input type="hidden" name="paypal_id" value="" />
        <input type="hidden" name="order_id" value="" />
      </form>
    </div>
  );
}

export function SupportPage(props: {
  signedIn: boolean;
  email: string;
  note: string;
  subs: Subscription[];
  pay: PayStart | null;
  payReady: boolean;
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
              <button
                type="submit"
                class="button button-main support-sub-go"
                form="support-sub-form"
              >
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
              <strong>Donation:</strong> any amount, simply to support Needpedia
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
                <Pill name="what" value="donate" label="Donation" />
              </div>
              <div class="support-pills" role="radiogroup" aria-label="How often">
                <Pill name="often" value="monthly" label="Monthly" checked />
                <Pill name="often" value="once" label="One time" />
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
                <span class="support-per">a month</span>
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
          {props.pay === null ? null : <PayBox pay={props.pay} />}
          {props.subs.length === 0 ? null : (
            <div class="support-yours">
              <h3>Your subscriptions</h3>
              <SubscriptionList
                subs={props.subs}
                back="/support#subscribe"
                payReady={props.payReady}
              />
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
