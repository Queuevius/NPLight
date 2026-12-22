// Room 25: Servers (LNP54). The list of servers this Needpedia copy is connected with, and the
// controls its server captains (master admins, "capts for short") have over it: link another
// Needpedia copy in, part from the network, ask to remove a server, cut one off at once, turn
// the old site's bridge or all social media servers off and on.
// Joining, parting and removing are decided by the captains of every server in the network
// (count.ts has the counting rules). One copy, the keeper, counts the answers and sends every
// server the whole ask each time something changes, so a note that arrives late or twice does
// no harm. Notes between copies are signed by each site's own account (kit.fediverse
// .tellServer) and wait in network_out until the other copy takes them.
// Cutting off is one captain's choice, on this copy only, and works at once.
import type { Room, Kit } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import type { Verdict } from "../../core/federation/offers.ts";
import { OLD_SITE } from "../../core/adapters/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed, masterAdmins } from "../../core/permissions/offers.ts";
import { Button, Hidden } from "../../theme/offers.tsx";
import { nameOf, screen } from "../accounts/offers.tsx";
import { notifyPerson } from "../notifications/offers.tsx";
import { ANSWERS, goesWith, outcome, type AskKind } from "./count.ts";

export const OLD_HOST = new URL(OLD_SITE).host;
// How long the captains have to answer, and how long a note is tried again.
export const DAYS = 7;
export const TRY_DAYS = 14;
const MOST_HOSTS = 200;
const MOST_WAITING = 50;
const HOST = /^[a-z0-9]([a-z0-9.-]{0,250}[a-z0-9])?(:[0-9]{1,5})?$/;

type Server = {
  host: string;
  kind: "needpedia" | "old-site" | "social";
  state: "linked" | "apart";
  cut: boolean;
  cut_by: string;
  cut_why: string;
  followed: string;
  follow_tries: number;
  changed_at: Date;
};
type AskState = "waiting" | "agreed" | "open" | "yes" | "no";
type Ask = {
  id: string;
  kind: AskKind;
  keeper: string;
  subject: string;
  other: string;
  members: number;
  by_host: string;
  by_name: string;
  why: string;
  state: AskState;
  going: string[];
  said: string;
  opened_at: Date;
  ends_at: Date;
  closed_at: Date | null;
};
type AskHost = { host: string; capts: number | null };
type AskAnswer = { host: string; person: string; name: string; answer: string; why: string };

async function serverRow(db: Database, host: string): Promise<Server | null> {
  const rows = await db.sql<Server[]>`select * from network_servers where host = ${host}`;
  return rows[0] ?? null;
}

async function setting(db: Database, name: string, usual: string): Promise<string> {
  const rows = await db.sql<{ value: string }[]>`
    select value from network_settings where name = ${name}`;
  return rows[0]?.value ?? usual;
}

// The rule the federation core asks before every message in or out: another Needpedia copy only
// when it is linked; anything else (Mastodon and friends) while social media is on; a server a
// captain cut off never.
export async function verdictFor(
  db: Database,
  host: string,
  needpedia: () => Promise<boolean>,
): Promise<Verdict> {
  const row = await serverRow(db, host);
  if (row?.cut === true) return "cut";
  if (row?.kind === "needpedia") return row.state === "linked" ? "yes" : "no";
  if (await needpedia()) return "no";
  return (await setting(db, "social", "on")) === "off" ? "no" : "yes";
}

// Whether the old site's bridge is on. The bridge room asks before each report or answer.
export async function oldSiteOn(db: Database): Promise<boolean> {
  return (await serverRow(db, OLD_HOST))?.cut !== true;
}

// An address a captain typed, as the bare server name: no start, no path, small letters.
export function hostFrom(typed: string): string | null {
  const bare = typed
    .trim()
    .toLowerCase()
    .replace(/^https?:[/]{2}/, "")
    .replace(/[/?#].*$/, "")
    .replace(/^.*@/, "");
  return HOST.test(bare) ? bare : null;
}

const cut = (v: unknown, most: number): string =>
  (typeof v === "string" ? v : "").trim().slice(0, most);
const whole = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 10000 ? v : null;

// What each kind of ask is, in words: for the page and for the captains' notices.
function askWords(a: Pick<Ask, "kind" | "subject" | "by_name" | "by_host">): string {
  const who = `${a.by_name} (${a.by_host})`;
  if (a.kind === "join") return `${a.subject} wants to join the network, started by ${who}`;
  if (a.kind === "part") return `${a.subject} is parting from the network, started by ${who}`;
  return `${who} asks to remove ${a.subject} from the network`;
}

function resultWords(a: Ask, me: string): string {
  if (a.said !== "") return a.said;
  if (a.kind === "join")
    return a.state === "yes" ? `${a.subject} joined the network` : `${a.subject} did not join`;
  if (a.kind === "remove")
    return a.state === "yes" ? `${a.subject} was removed` : `${a.subject} stays in the network`;
  if (a.state === "no") return `${a.subject} stays in the network`;
  const more = a.going.filter((h) => h !== a.subject);
  const went = more.length === 0 ? "" : `, and ${more.join(", ")} went with it`;
  const ours = a.subject !== me && a.going.includes(me) ? " (this site went too)" : "";
  return `${a.subject} parted from the network${went}${ours}`;
}

const ANSWER_WORDS: Record<string, string> = {
  started: "started it",
  fine: "fine with it",
  veto: "veto",
  stay: "stay with the network",
  with: "go with them",
  agree: "agree",
  keep: "keep it",
};

function network(kit: Kit) {
  const db = kit.db;
  const me = new URL(kit.home).host;

  const linked = async (): Promise<string[]> =>
    (
      await db.sql<{ host: string }[]>`
        select host from network_servers where kind = 'needpedia' and state = 'linked' order by host`
    ).map((r) => r.host);

  const setLink = async (host: string, state: "linked" | "apart"): Promise<void> => {
    if (host === me || !HOST.test(host)) return;
    await db.sql`
      insert into network_servers (host, kind, state) values (${host}, 'needpedia', ${state})
      on conflict (host) do nothing`;
    await db.sql`
      update network_servers set kind = 'needpedia', state = ${state}, followed = 'no',
        follow_tries = 0, next_follow = now(), changed_at = now()
      where host = ${host} and (state <> ${state} or kind <> 'needpedia')`;
  };

  const send = async (host: string, note: Record<string, unknown>): Promise<void> => {
    if (host === me) return;
    await db.sql`
      insert into network_out (host, note) values (${host}, ${db.sql.json(note as never)})`;
  };

  // Tells this copy's captains, all but one (the one who did it).
  const tellCapts = async (text: string, but: string | null = null): Promise<void> => {
    for (const p of await masterAdmins(db))
      if (p !== but) await notifyPerson(db, p, text.slice(0, 500), "/network", "network");
  };

  const askOf = async (id: string): Promise<Ask | null> =>
    (await db.sql<Ask[]>`select * from network_asks where id = ${id}`)[0] ?? null;
  const hostsOf = async (id: string): Promise<AskHost[]> =>
    db.sql<AskHost[]>`
      select host, capts from network_ask_hosts where ask_id = ${id} order by host`;
  const answersOf = async (id: string): Promise<AskAnswer[]> =>
    db.sql<AskAnswer[]>`
      select host, person, name, answer, why from network_answers where ask_id = ${id}
      order by at, person`;

  const setHost = async (id: string, host: string, capts: number | null): Promise<void> => {
    await db.sql`
      insert into network_ask_hosts (ask_id, host, capts) values (${id}, ${host}, ${capts})
      on conflict (ask_id, host) do nothing`;
    if (capts !== null)
      await db.sql`
        update network_ask_hosts set capts = ${capts} where ask_id = ${id} and host = ${host}`;
  };
  const setAnswer = async (id: string, a: AskAnswer): Promise<void> => {
    await db.sql`
      delete from network_answers
      where ask_id = ${id} and host = ${a.host} and person = ${a.person}`;
    await db.sql`
      insert into network_answers (ask_id, host, person, name, answer, why)
      values (${id}, ${a.host}, ${a.person}, ${a.name}, ${a.answer}, ${a.why})`;
  };

  const newAsk = async (a: Partial<Ask> & Pick<Ask, "id" | "kind" | "keeper" | "subject">) => {
    const ends = new Date(Date.now() + (a.state === "waiting" ? 30 : DAYS) * 86400000);
    await db.sql`
      insert into network_asks
        (id, kind, keeper, subject, other, members, by_host, by_name, why, state, ends_at)
      values (${a.id}, ${a.kind}, ${a.keeper}, ${a.subject}, ${a.other ?? ""}, ${a.members ?? 0},
        ${a.by_host ?? me}, ${a.by_name ?? ""}, ${a.why ?? ""}, ${a.state ?? "open"},
        ${a.ends_at ?? ends})
      on conflict (id) do nothing`;
  };

  // The whole ask, as the keeper sends it to every server asked.
  const sendAsk = async (id: string): Promise<void> => {
    const a = await askOf(id);
    if (a === null) return;
    const hosts = await hostsOf(id);
    const note = {
      type: "ask",
      id,
      kind: a.kind,
      subject: a.subject,
      byHost: a.by_host,
      byName: a.by_name,
      why: a.why,
      state: a.state,
      going: a.going,
      endsAt: a.ends_at.toISOString(),
      hosts,
      answers: await answersOf(id),
    };
    for (const h of hosts) await send(h.host, note);
  };

  // What a finished ask changes on this copy. Posts already here stay: a server that parts, and
  // the ones it leaves, each keep everything they have.
  const apply = async (a: Ask): Promise<void> => {
    if (a.state !== "yes") return;
    const others = (await hostsOf(a.id)).map((h) => h.host).filter((h) => h !== me);
    if (a.kind === "join") {
      for (const h of a.subject === me ? others : [a.subject]) await setLink(h, "linked");
      return;
    }
    if (a.kind === "remove") {
      for (const h of a.subject === me ? others : [a.subject]) await setLink(h, "apart");
      return;
    }
    // This copy goes along only when its own captains chose it, whatever the keeper says.
    const capts = (await masterAdmins(db)).length;
    const mine = (await answersOf(a.id)).filter((x) => x.host === me && x.answer === "with");
    const go = a.subject === me || (a.going.includes(me) && goesWith(capts, mine.length));
    for (const h of others) if (a.going.includes(h) !== go) await setLink(h, "apart");
  };

  const close = async (id: string, state: "yes" | "no", going: string[], said = "") => {
    const done = await db.sql`
      update network_asks set state = ${state}, going = ${going}, said = ${said}, closed_at = now()
      where id = ${id} and state in ('waiting', 'agreed', 'open') returning id`;
    if (done.length === 0) return;
    const a = await askOf(id);
    if (a === null) return;
    await apply(a);
    await tellCapts(`${resultWords(a, me)}.`);
  };

  // Counts an ask this copy keeps, and ends it when it is decided.
  const count = async (id: string): Promise<void> => {
    const a = await askOf(id);
    if (a === null || a.state !== "open" || a.keeper !== me) return;
    await setHost(id, me, (await masterAdmins(db)).length);
    const hosts = await hostsOf(id);
    const ended = a.ends_at.getTime() <= Date.now();
    const said = outcome(a.kind, a.subject, hosts, await answersOf(id), ended);
    if (said.state === "open") return;
    // Sent to the servers as they stood, before this copy lets any of them go.
    await close(id, said.state, said.going);
    await sendAsk(id);
  };

  // Opens an ask this copy keeps, for every server in HOSTS.
  const open = async (id: string, hosts: string[], but: string | null): Promise<void> => {
    const ends = new Date(Date.now() + DAYS * 86400000);
    await db.sql`
      update network_asks set state = 'open', keeper = ${me}, opened_at = now(), ends_at = ${ends}
      where id = ${id}`;
    for (const h of hosts) await setHost(id, h, null);
    await sendAsk(id);
    const a = await askOf(id);
    if (a !== null) await tellCapts(`${askWords(a)}. You have ${DAYS} days to answer.`, but);
    await count(id);
  };

  // Both sides said yes to linking: works out which one joins, and which copy counts.
  const agreed = async (id: string, far: string, farMembers: number): Promise<boolean> => {
    const own = await linked();
    // The side that is already in a network keeps the count; when neither is, the asking side.
    const a = await askOf(id);
    if (a === null) return false;
    const mine = own.length > 0 || (farMembers === 0 && a.by_host === me);
    if (!mine) return false;
    await db.sql`update network_asks set subject = ${far} where id = ${id}`;
    return true;
  };

  // ---- What captains do here ----

  type Did = Promise<string>;

  const askLink = async (person: string, name: string, typed: string, why: string): Did => {
    const host = hostFrom(typed);
    if (host === null) return "That isn't a server address. It looks like needpedia.org.";
    if (host === me) return "That's this site.";
    if (host === OLD_HOST) return "The old site has its own switch below.";
    const row = await serverRow(db, host);
    if (row?.cut === true) return `${host} is cut off. Press Reconnect on it first.`;
    if ((await linked()).includes(host)) return `${host} is already connected.`;
    const same = await db.sql`
      select id from network_asks where state in ('waiting', 'agreed', 'open')
        and (other = ${host} or subject = ${host})`;
    if (same.length > 0) return `There is already an ask about ${host} below.`;
    const kind = await kit.fediverse.isNeedpedia(host);
    if (kind === null) return `${host} didn't answer. Check the address, or try again later.`;
    if (!kind) return `${host} isn't a Needpedia site.`;
    const id = newId();
    const members = (await linked()).length;
    await newAsk({
      id,
      kind: "join",
      keeper: me,
      subject: host,
      other: host,
      by_name: name,
      why,
      state: "waiting",
    });
    await setHost(id, me, null);
    await setHost(id, host, null);
    await setAnswer(id, { host: me, person, name, answer: "started", why });
    await send(host, { type: "link?", id, name, person, why, members });
    await tellCapts(`${name} asked ${host} to connect with this site.`, person);
    return `Asked. A captain of ${host} has to say yes, then the other captains have ${DAYS} days.`;
  };

  const answerLink = async (
    person: string,
    name: string,
    id: string,
    yes: boolean,
    why: string,
  ): Did => {
    const a = await askOf(id);
    if (a === null || a.state !== "waiting" || a.by_host === me) return "That ask is over.";
    if (!yes) {
      await send(a.by_host, { type: "link-no", id, name, why });
      await close(id, "no", [], `${name} said no to connecting with ${a.by_host}`);
      return "You said no. They are told.";
    }
    const members = (await linked()).length;
    if (members > 0 && a.members > 0)
      return "Both sites are already in networks. Servers join one at a time.";
    await setAnswer(id, { host: me, person, name, answer: "started", why });
    if (await agreed(id, a.by_host, a.members)) {
      await open(id, [me, ...(await linked()), a.by_host], person);
    } else {
      await db.sql`update network_asks set state = 'agreed' where id = ${id}`;
      await send(a.by_host, { type: "link-yes", id, name, person, members });
    }
    return `You said yes. The other captains now have ${DAYS} days to veto.`;
  };

  const start = async (
    kind: "part" | "remove",
    subject: string,
    person: string,
    name: string,
    why: string,
  ): Did => {
    const others = await linked();
    if (others.length === 0) return "This site isn't connected with other servers.";
    if (kind === "remove" && !others.includes(subject)) return "That server isn't connected.";
    if (kind === "remove" && why === "") return "Please say why, so the other captains can decide.";
    const same = await db.sql`
      select id from network_asks where state = 'open' and subject = ${subject}`;
    if (same.length > 0) return "The captains are already deciding about that server.";
    const id = newId();
    await newAsk({ id, kind, keeper: me, subject, by_name: name, why });
    await setAnswer(id, { host: me, person, name, answer: "started", why });
    await open(id, [me, ...others], person);
    const now = await askOf(id);
    if (now !== null && now.state !== "open") return `Done: ${resultWords(now, me)}.`;
    return `Sent. The captains have ${DAYS} days to answer.`;
  };

  const answer = async (
    person: string,
    name: string,
    id: string,
    said: string,
    why: string,
  ): Did => {
    const a = await askOf(id);
    if (a === null || a.state !== "open") return "That ask is over.";
    if (!ANSWERS[a.kind].includes(said)) return "That isn't one of the answers.";
    if (a.kind === "remove" && a.subject === me) return "This one is for the other servers.";
    if (said === "veto" && why === "") return "Please say why, so the other captains can see it.";
    const before = (await answersOf(id)).find((x) => x.host === me && x.person === person);
    if (before?.answer === "started") return "You started this one.";
    const mine = { host: me, person, name, answer: said, why };
    await setAnswer(id, mine);
    if (a.keeper === me) {
      await sendAsk(id);
      await count(id);
    } else await send(a.keeper, { type: "answer", id, person, name, answer: said, why });
    if (said !== "fine") await tellCapts(`${name}: ${ANSWER_WORDS[said]}. ${why}`, person);
    return "Your answer is saved. You can change it until it ends.";
  };

  const setCut = async (host: string, on: boolean, name: string, why: string): Promise<boolean> => {
    if (host === me || !HOST.test(host)) return false;
    if (on)
      await db.sql`
        insert into network_servers (host, kind)
        values (${host}, ${host === OLD_HOST ? "old-site" : "social"})
        on conflict (host) do nothing`;
    const rows = await db.sql`
      update network_servers set cut = ${on}, cut_by = ${on ? name : ""},
        cut_why = ${on ? why : ""}, changed_at = now()
      where host = ${host} and cut <> ${on} returning host`;
    return rows.length > 0;
  };

  // ---- What other copies say ----

  const heard = async (host: string, note: Record<string, unknown>): Promise<void> => {
    const id = cut(note["id"], 40);
    if (!isId(id) || !HOST.test(host)) return;
    const row = await serverRow(db, host);
    // A server that is cut off and not linked is not heard at all. A linked one that is cut off
    // still takes part in what the captains decide.
    if (row?.cut === true && row.state !== "linked") return;
    const name = cut(note["name"], 120) || "A captain";
    const person = cut(note["person"], 40);
    const why = cut(note["why"], 1000);
    const a = await askOf(id);
    const type = note["type"];

    if (type === "link?") {
      if (a !== null || !isId(person)) return;
      const waiting = await db.sql<{ n: number }[]>`
        select count(*)::int as n from network_asks where state = 'waiting' and by_host <> ${me}`;
      if ((waiting[0]?.n ?? 0) >= MOST_WAITING) return;
      const own = await linked();
      const members = whole(note["members"]) ?? 0;
      let no = "";
      if (own.includes(host)) no = "These sites are already connected";
      else if (own.length > 0 && members > 0)
        no = "Both sites are already in networks, and servers join one at a time";
      if (no !== "") {
        await send(host, { type: "link-no", id, name: me, why: no });
        return;
      }
      // One ask from a server at a time: a new one takes the last one's place.
      await db.sql`delete from network_asks where state = 'waiting' and by_host = ${host}`;
      await newAsk({
        id,
        kind: "join",
        keeper: host,
        subject: own.length > 0 ? host : me,
        other: host,
        members,
        by_host: host,
        by_name: name,
        why,
        state: "waiting",
      });
      await setHost(id, host, null);
      await setHost(id, me, null);
      await setAnswer(id, { host, person, name, answer: "started", why });
      await tellCapts(`${name} from ${host} asks to connect that site with this one.`);
      return;
    }
    if (type === "link-yes" || type === "link-no") {
      if (a === null || a.state !== "waiting" || a.by_host !== me || a.other !== host) return;
      if (type === "link-no") {
        const more = why === "" ? "" : `: ${why}`;
        await close(id, "no", [], `${host} said no to connecting (${name}${more})`);
        return;
      }
      if (!isId(person)) return;
      if (!(await agreed(id, host, whole(note["members"]) ?? 0))) return;
      await setAnswer(id, { host, person, name, answer: "started", why });
      await open(id, [me, ...(await linked()), host], null);
      return;
    }
    if (type === "capts" || type === "answer") {
      if (a === null || a.state !== "open" || a.keeper !== me) return;
      const theirs = (await hostsOf(id)).find((h) => h.host === host);
      if (theirs === undefined) return;
      if (type === "capts") {
        const n = whole(note["capts"]);
        if (n === null) return;
        await setHost(id, host, n);
        await count(id);
        return;
      }
      const said = cut(note["answer"], 20);
      if (!isId(person) || !ANSWERS[a.kind].includes(said)) return;
      if (a.kind === "remove" && a.subject === host) return;
      // No more answers from a server than the captains it said it has.
      const have = (await answersOf(id)).filter((x) => x.host === host);
      const before = have.find((x) => x.person === person);
      if (before?.answer === "started") return;
      if (before === undefined && have.length >= (theirs.capts ?? 0)) return;
      await setAnswer(id, { host, person, name, answer: said, why });
      if (said !== "fine" && before?.answer !== said)
        await tellCapts(`${name} (${host}): ${ANSWER_WORDS[said]}. ${why}`);
      await sendAsk(id);
      await count(id);
      return;
    }
    if (type === "ask") await heardAsk(host, id, a, note);
  };

  // The keeper's copy of an ask: taken whole, when the sender is the one that may keep it.
  const heardAsk = async (
    host: string,
    id: string,
    had: Ask | null,
    note: Record<string, unknown>,
  ): Promise<void> => {
    const kind = note["kind"];
    const state = note["state"];
    if (kind !== "join" && kind !== "part" && kind !== "remove") return;
    if (state !== "open" && state !== "yes" && state !== "no") return;
    if (had === null) {
      if (!(await linked()).includes(host)) return;
    } else if (had.state === "open") {
      if (had.keeper !== host) return;
    } else if (had.state === "waiting" || had.state === "agreed") {
      if (had.other !== host || kind !== "join") return;
    } else return;
    const subject = cut(note["subject"], 260);
    const list = Array.isArray(note["hosts"]) ? note["hosts"].slice(0, MOST_HOSTS) : [];
    const hosts: AskHost[] = [];
    for (const h of list as Record<string, unknown>[]) {
      const at = cut(h?.["host"], 260);
      if (HOST.test(at)) hosts.push({ host: at, capts: whole(h["capts"]) });
    }
    const names = hosts.map((h) => h.host);
    if (!names.includes(me) || !names.includes(host) || !names.includes(subject)) return;
    // Two servers linking: the one joining is one of the two that agreed, never someone else.
    if (had !== null && had.state !== "open" && subject !== me && subject !== host) return;
    // Only the parting server itself may say it is parting.
    if (kind === "part" && subject !== host) return;
    const ends = new Date(cut(note["endsAt"], 40));
    if (Number.isNaN(ends.getTime())) return;
    const byHost = cut(note["byHost"], 260);
    const fresh = had === null || had.state !== "open";
    if (had === null)
      await newAsk({
        id,
        kind,
        keeper: host,
        subject,
        by_host: byHost,
        by_name: cut(note["byName"], 120),
        why: cut(note["why"], 1000),
        ends_at: ends,
      });
    else
      await db.sql`
        update network_asks set state = 'open', keeper = ${host}, subject = ${subject},
          ends_at = ${ends}
        where id = ${id}`;
    const before = await answersOf(id);
    await db.sql`delete from network_ask_hosts where ask_id = ${id}`;
    for (const h of hosts) await setHost(id, h.host, h.capts);
    const said = Array.isArray(note["answers"]) ? note["answers"].slice(0, 5000) : [];
    for (const raw of said as Record<string, unknown>[]) {
      const x: AskAnswer = {
        host: cut(raw?.["host"], 260),
        person: cut(raw?.["person"], 40),
        name: cut(raw?.["name"], 120),
        answer: cut(raw?.["answer"], 20),
        why: cut(raw?.["why"], 1000),
      };
      // This copy's own captains' answers are the ones kept here, not what others say they are.
      if (x.host === me || !names.includes(x.host) || !isId(x.person)) continue;
      if (x.answer !== "started" && !ANSWERS[kind].includes(x.answer)) continue;
      const old = before.find((y) => y.host === x.host && y.person === x.person);
      if (old?.answer === x.answer && old.why === x.why) continue;
      await setAnswer(id, x);
      if (x.answer !== "started" && x.answer !== "fine")
        await tellCapts(`${x.name} (${x.host}): ${ANSWER_WORDS[x.answer]}. ${x.why}`);
    }
    if (state !== "open") {
      const going = Array.isArray(note["going"]) ? note["going"] : [];
      await close(
        id,
        state,
        going.map((g) => cut(g, 260)).filter((g) => names.includes(g)),
      );
      return;
    }
    if (!fresh) return;
    await send(host, { type: "capts", id, capts: (await masterAdmins(db)).length });
    const now = await askOf(id);
    if (now === null) return;
    const mine = (await answersOf(id)).find((x) => x.host === me && x.answer === "started");
    const days = `You have ${DAYS} days to answer.`;
    const forUs = kind === "remove" && subject === me ? "The other servers decide." : days;
    await tellCapts(`${askWords(now)}. ${forUs}`, mine?.person ?? null);
  };

  // ---- The timed work ----

  const sendWaiting = async (): Promise<void> => {
    await db.sql`
      delete from network_out where made_at < now() - make_interval(days => ${TRY_DAYS})`;
    const due = await db.sql<
      { id: string; host: string; note: Record<string, unknown>; tries: number }[]
    >`
      select distinct on (host) id::text as id, host, note, tries
      from network_out order by host, network_out.id`;
    const ready = await db.sql<{ id: string }[]>`
      select id::text as id from network_out where next_at <= now()`;
    const now = new Set(ready.map((r) => r.id));
    await Promise.all(
      due
        .filter((d) => now.has(d.id))
        .map(async (d) => {
          if (await kit.fediverse.tellServer(d.host, d.note)) {
            await db.sql`delete from network_out where id = ${d.id}::bigint`;
            return;
          }
          const wait = Math.min(6 * 3600, 10 * 2 ** Math.min(d.tries, 12));
          await db.sql`
            update network_out set tries = tries + 1,
              next_at = now() + make_interval(secs => ${wait})
            where id = ${d.id}::bigint`;
        }),
    );
  };

  // This site's account follows each linked one's, so their public posts are kept here.
  const followLinked = async (): Promise<void> => {
    const rows = await db.sql<Server[]>`
      select * from network_servers where kind = 'needpedia' and state = 'linked' and not cut
        and followed <> 'accepted' and next_follow <= now() limit 5`;
    for (const r of rows) {
      const how = await kit.fediverse.followSite(r.host);
      const wait = Math.min(6 * 3600, 5 * 2 ** Math.min(r.follow_tries, 12));
      await db.sql`
        update network_servers set followed = ${how}, follow_tries = follow_tries + 1,
          next_follow = now() + make_interval(secs => ${wait})
        where host = ${r.host}`;
    }
  };

  const tidy = async (): Promise<void> => {
    const mine = await db.sql<{ id: string }[]>`
      select id from network_asks where state = 'open' and keeper = ${me} and ends_at <= now()`;
    for (const a of mine) await count(a.id);
    // The copy counting went quiet, or nobody answered an ask to connect in 30 days.
    const lost = await db.sql<{ id: string; keeper: string }[]>`
      select id, keeper from network_asks
      where (state = 'open' and keeper <> ${me} and ends_at < now() - interval '3 days')
        or (state in ('waiting', 'agreed') and ends_at < now())`;
    for (const a of lost)
      await close(a.id, "no", [], `No answer from ${a.keeper}, nothing changed`);
  };

  return {
    me,
    linked,
    askLink,
    answerLink,
    start,
    answer,
    setCut,
    heard,
    hostsOf,
    answersOf,
    async work(): Promise<void> {
      await sendWaiting();
      await followLinked();
      await tidy();
    },
  };
}

function day(d: Date): string {
  return d.toISOString().slice(0, 10);
}

// One small form: a hidden ACT with what it is about, an optional box for why, and buttons.
function Act(props: {
  act: string;
  about?: Record<string, string>;
  why?: string;
  buttons: { label: string; said?: string; kind?: "main" | "plain" | "danger" }[];
}) {
  return (
    <form class="network-act" method="post" action="/network/do">
      <Hidden name="act" value={props.act} />
      {Object.entries(props.about ?? {}).map(([k, v]) => (
        <Hidden name={k} value={v} />
      ))}
      {props.why === undefined ? null : (
        <input name="why" type="text" maxlength={1000} placeholder={props.why} aria-label="Why" />
      )}
      {props.buttons.map((b) => (
        <Button label={b.label} kind={b.kind ?? "plain"} name="said" value={b.said ?? ""} />
      ))}
    </form>
  );
}

const BUTTONS: Record<
  AskKind,
  { label: string; said: string; kind: "main" | "plain" | "danger" }[]
> = {
  join: [
    { label: "Fine with me", said: "fine", kind: "main" },
    { label: "Veto", said: "veto", kind: "danger" },
  ],
  part: [
    { label: "Stay with the network", said: "stay", kind: "main" },
    { label: "Go with them", said: "with", kind: "plain" },
  ],
  remove: [
    { label: "Remove it", said: "agree", kind: "danger" },
    { label: "Keep it", said: "keep", kind: "main" },
  ],
};
const SILENCE: Record<AskKind, string> = {
  join: "If more than half of the other captains veto, it can't join. If you do nothing, it joins.",
  part:
    "Each server goes the way more than half of its captains choose. If you do nothing, this " +
    "site stays with the larger network. Either way it keeps a copy of everything it has now.",
  remove:
    "It is removed only if more than half of the captains agree. If you do nothing, it stays.",
};

export const room: Room = {
  key: "network",
  mount(router, kit) {
    const net = network(kit);
    const db = kit.db;
    kit.events.on("fediverse.server-said", async (event) => {
      const { host, note } = event.data;
      if (typeof host !== "string" || note === null || typeof note !== "object") return;
      await net.heard(host, note as Record<string, unknown>);
    });
    kit.every(5000, () => net.work());

    // The list, for everyone; the controls, for captains.
    router.get("/", async (c) => {
      const actor = await actorOf(db, c);
      const capt = allowed(actor, "network.decide");
      const rows = await db.sql<Server[]>`select * from network_servers order by host`;
      const old = rows.find((r) => r.host === OLD_HOST);
      const links = rows.filter((r) => r.kind === "needpedia" && r.state === "linked");
      const note = c.req.query("note");
      const newest = links.length === 0 ? [] : await newestFromLinked(kit);
      const body = (
        <div class="network-page">
          <h1>Servers</h1>
          {note === undefined ? null : (
            <p class="notice" role="status">
              {note.slice(0, 400)}
            </p>
          )}
          <p>
            Needpedia runs on more than one server, so no one can shut it down by taking one away.
            Servers that are connected share their public posts with each other.
          </p>
          <ul class="post-list">
            <li>
              <b>{net.me}</b> (this site)
            </li>
            {links.map((r) => (
              <li>
                <a href={siteAddress(kit, r.host)}>{r.host}</a>
                {r.cut ? " (cut off by this site)" : ""}
                <div class="meta">Connected since {day(r.changed_at)}</div>
                {capt ? <LinkControls row={r} /> : null}
              </li>
            ))}
            <li>
              <a href={OLD_SITE}>{OLD_HOST}</a>, Needpedia Original{" "}
              {old?.cut === true ? "(turned off)" : ""}
              <div class="meta">
                Connected by a bridge: posts and comments cross both ways within seconds.
              </div>
              {capt ? (
                <CutControl host={OLD_HOST} row={old ?? null} off="Turn off" on="Turn on" />
              ) : null}
            </li>
          </ul>
          {capt ? await captPart(kit, net, rows, links.length > 0, actor.personId ?? "") : null}
          {newest.length === 0 ? null : (
            <>
              <h2>Newest from connected servers</h2>
              <ul class="post-list">
                {newest.map((p) => (
                  <li>
                    <a href={p.url}>{p.words}</a>
                    <div class="meta">
                      {p.host}, {day(p.published)}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      );
      return screen(c, kit, "Servers", body);
    });

    router.post("/do", async (c) => {
      const actor = await actorOf(db, c);
      if (!allowed(actor, "network.decide") || actor.personId === null) return c.notFound();
      const form = await c.req.parseBody();
      const act = cut(form["act"], 20);
      const typed = cut(form["host"], 300);
      const id = cut(form["id"], 40);
      const said = cut(form["said"], 20);
      const why = cut(form["why"], 1000);
      const p = actor.personId;
      const name = (await nameOf(db, p)) ?? "A captain";
      const host = hostFrom(typed) ?? "";
      let words = "Nothing was done.";
      if (act === "link") words = await net.askLink(p, name, typed, why);
      else if (act === "answer-link")
        words = await net.answerLink(p, name, id, said === "yes", why);
      else if (act === "answer") words = await net.answer(p, name, id, said, why);
      else if (act === "part") words = await net.start("part", net.me, p, name, why);
      else if (act === "remove") words = await net.start("remove", host, p, name, why);
      else if (act === "cut" || act === "uncut") {
        const on = act === "cut";
        if (host === "") words = "That isn't a server address.";
        else if (host === net.me) words = "That's this site.";
        else if (await net.setCut(host, on, name, why)) {
          words = on ? `${host} is cut off from this site.` : `${host} is connected again.`;
          const more = why === "" ? "" : ` Why: ${why}`;
          await tellOthers(kit, p, `${name}: ${words}${more}`);
        } else words = "It was already like that.";
      } else if (act === "social") {
        const to = said === "off" ? "off" : "on";
        await db.sql`
          insert into network_settings (name, value) values ('social', ${to})
          on conflict (name) do nothing`;
        await db.sql`update network_settings set value = ${to} where name = 'social'`;
        words = `Social media servers are ${to}.`;
        await tellOthers(kit, p, `${name}: ${words}`);
      }
      if (actor.level === "master_admin")
        await kit.adminRecord.add({
          personId: p,
          level: "master_admin",
          action: "network",
          note: `${act} ${said} ${host}: ${words}`.replace(/ +/g, " ").slice(0, 500),
        });
      return c.redirect(`/network?note=${encodeURIComponent(words)}`, 303);
    });
  },
};

async function tellOthers(kit: Kit, but: string, text: string): Promise<void> {
  for (const p of await masterAdmins(kit.db))
    if (p !== but) await notifyPerson(kit.db, p, text.slice(0, 500), "/network", "network");
}

// A server's front page: the same kind of address as this copy's own.
function siteAddress(kit: Kit, host: string): string {
  return `${new URL(kit.home).protocol}//${host}/`;
}

// The ten newest public posts linked servers shared, each as one line of its words.
async function newestFromLinked(kit: Kit) {
  const { posts } = await kit.fediverse.feed(kit.fediverse.site, "", 1);
  return posts.map((p) => {
    const plain = p.content
      .replace(/<[^>]*>/g, " ")
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();
    const words = plain.length > 90 ? `${plain.slice(0, 90)}...` : plain || "A post";
    return { url: p.url, words, host: new URL(p.objectId).host, published: p.published };
  });
}

function CutControl(props: { host: string; row: Server | null; off: string; on: string }) {
  if (props.row?.cut === true) {
    const why = props.row.cut_why === "" ? "" : `: ${props.row.cut_why}`;
    return (
      <>
        <p class="meta">
          By {props.row.cut_by}, {day(props.row.changed_at)}
          {why}
        </p>
        <Act
          act="uncut"
          about={{ host: props.host }}
          buttons={[{ label: props.on, kind: "main" }]}
        />
      </>
    );
  }
  return (
    <Act
      act="cut"
      about={{ host: props.host }}
      why="Why (optional)"
      buttons={[{ label: props.off, kind: "danger" }]}
    />
  );
}

function LinkControls(props: { row: Server }) {
  const host = props.row.host;
  return (
    <details>
      <summary>Controls</summary>
      <p class="meta">Cut off works at once, for this site only. Other servers stay connected.</p>
      <CutControl host={host} row={props.row} off="Cut off now" on="Reconnect" />
      <p class="meta">Or ask every captain to take it out of the whole network:</p>
      <Act
        act="remove"
        about={{ host }}
        why="Why it should go"
        buttons={[{ label: "Ask to remove", kind: "danger" }]}
      />
    </details>
  );
}

async function captPart(
  kit: Kit,
  net: ReturnType<typeof network>,
  rows: Server[],
  inNetwork: boolean,
  person: string,
) {
  const db = kit.db;
  const asks = await db.sql<Ask[]>`
    select * from network_asks where state in ('waiting', 'agreed', 'open') order by opened_at`;
  const past = await db.sql<Ask[]>`
    select * from network_asks where state in ('yes', 'no') order by closed_at desc limit 20`;
  const social = await setting(db, "social", "on");
  const known = new Set(rows.filter((r) => r.kind !== "social").map((r) => r.host));
  const met = (await kit.fediverse.met()).filter((m) => !known.has(m.host));
  const cutSocial = rows.filter((r) => r.kind === "social" && r.cut);
  const cards = [];
  for (const a of asks) {
    const hosts = await net.hostsOf(a.id);
    const answers = await net.answersOf(a.id);
    const mine = answers.find((x) => x.host === net.me && x.person === person);
    const total = hosts.reduce((n, h) => n + (h.capts ?? 0), 0);
    const ours = a.kind === "remove" && a.subject === net.me;
    const waitsHere = a.state === "waiting" && a.by_host !== net.me;
    cards.push(
      <div class="card" id={`ask-${a.id}`}>
        <h3>
          {a.state === "open"
            ? askWords(a)
            : waitsHere
              ? `${a.by_name} from ${a.by_host} asks to connect that site with this one`
              : `Waiting for ${a.other} to answer (asked by ${a.by_name})`}
        </h3>
        {a.why === "" ? null : <p>Why: {a.why}</p>}
        {a.state === "open" ? (
          <>
            <p class="meta">
              Ends {day(a.ends_at)}. {total} captains on {hosts.length} servers. {SILENCE[a.kind]}
            </p>
            <ul>
              {answers.map((x) => (
                <li>
                  {x.name} ({x.host}): {ANSWER_WORDS[x.answer] ?? x.answer}
                  {x.why === "" || x.answer === "started" ? "" : `, "${x.why}"`}
                </li>
              ))}
            </ul>
            {ours || mine?.answer === "started" ? null : (
              <Act
                act="answer"
                about={{ id: a.id }}
                why={a.kind === "join" ? "Why (needed for a veto)" : "Why (optional)"}
                buttons={BUTTONS[a.kind]}
              />
            )}
          </>
        ) : waitsHere ? (
          <Act
            act="answer-link"
            about={{ id: a.id }}
            why="A word back (optional)"
            buttons={[
              { label: "Yes, connect", said: "yes", kind: "main" },
              { label: "No", said: "no", kind: "plain" },
            ]}
          />
        ) : null}
      </div>,
    );
  }
  return (
    <>
      <h2>For server captains</h2>
      <p class="meta">
        Server captains (capts) are the master admins of each server. Everyone else sees only the
        list above.
      </p>
      {cards}
      <div class="card">
        <h3>Connect another Needpedia server</h3>
        <p class="meta">
          One captain here and one there are enough to start it. Every other captain is told and has{" "}
          {DAYS} days to veto; if more than half do, it can't join. If all of them say it's fine, it
          joins right away.
        </p>
        <form class="network-act" method="post" action="/network/do">
          <Hidden name="act" value="link" />
          <input
            name="host"
            type="text"
            required
            placeholder="Its address, like needpedia.org"
            aria-label="Its address"
          />
          <input
            name="why"
            type="text"
            maxlength={1000}
            placeholder="A word to them (optional)"
            aria-label="A word to them"
          />
          <Button label="Ask to connect" />
        </form>
      </div>
      {inNetwork ? (
        <div class="card">
          <h3>Part from the network</h3>
          <p class="meta">
            The captains of the other servers are asked which way they want to go, and have {DAYS}{" "}
            days. This site keeps everything it has now, and so do they.
          </p>
          <Act
            act="part"
            why="Why (the others see this)"
            buttons={[{ label: "Part from the network", kind: "danger" }]}
          />
        </div>
      ) : null}
      <div class="card">
        <h3>Social media servers</h3>
        <p>
          Mastodon and the rest of the fediverse: <b>{social}</b>.
        </p>
        <p class="meta">
          Off stops posts, likes, replies and follows between this site and every server that isn't
          Needpedia. Connected Needpedia servers are not affected.
        </p>
        <Act
          act="social"
          buttons={[
            social === "off"
              ? { label: "Turn social media on", said: "on", kind: "main" }
              : { label: "Turn social media off", said: "off", kind: "danger" },
          ]}
        />
        <p class="meta">Or cut off one server:</p>
        <form class="network-act" method="post" action="/network/do">
          <Hidden name="act" value="cut" />
          <input
            name="host"
            type="text"
            required
            placeholder="Its address, like mastodon.social"
            aria-label="Its address"
          />
          <input
            name="why"
            type="text"
            maxlength={1000}
            placeholder="Why (optional)"
            aria-label="Why"
          />
          <Button label="Cut off now" kind="danger" />
        </form>
        {cutSocial.length === 0 ? null : (
          <ul class="post-list">
            {cutSocial.map((r) => (
              <li>
                <b>{r.host}</b> (cut off)
                <CutControl host={r.host} row={r} off="Cut off now" on="Reconnect" />
              </li>
            ))}
          </ul>
        )}
        {met.length === 0 ? null : (
          <details>
            <summary>Servers this site has met ({met.length})</summary>
            <ul>
              {met.map((m) => (
                <li>
                  {m.host}
                  {m.needpedia ? " (Needpedia, not connected)" : ""}: {m.followers} following people
                  here, {m.follows} followed from here, {m.posts} posts kept
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      {past.length === 0 ? null : (
        <details class="card">
          <summary>What was decided before</summary>
          <ul>
            {past.map((a) => (
              <li>
                {day(a.closed_at ?? a.opened_at)}: {resultWords(a, net.me)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
