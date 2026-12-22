// The who-can-do-what table, asked as questions (rules 1 and 16).
// Everything here reads the one table in table.ts; nothing else may say yes.
import type { Context } from "hono";
import type { Database } from "../db/offers.ts";
import { whoIs } from "../auth/offers.ts";
import { newId } from "../ids/offers.ts";
import { TABLE } from "./table.ts";

export { TABLE };

// Levels from lowest to highest. Each level may do what the levels below it may.
export const LEVELS = ["visitor", "person", "admin", "master_admin"] as const;
export type Level = (typeof LEVELS)[number];

export type Relation = "anyone" | "owner" | "members";
export type Rule = { min: Level; who: Relation; assistant: boolean };

// Who is acting: a signed-in person, or nobody, or the person's own AI assistant.
export type Actor = { personId: string | null; level: Level; throughAssistant: boolean };

// Who an item belongs to: its owner and the members the owner chose.
export type Holder = { ownerId: string; members: string[] };

// How the world sees an item: public to all, or private to its own people.
export type Audience =
  { visibility: "public" } | { visibility: "private"; ownerId: string; members: string[] };

// Who an item is being handed to.
export type Receiver =
  | { kind: "person"; personId: string | null }
  | { kind: "assistant"; personId: string }
  | { kind: "copy"; origin: string }
  | { kind: "partner"; name: string };

// A person who must be refused, with a short reason.
export type Wrong = { why: string; actor: Actor; holder?: Holder };

// The table's own line for an action, or undefined. Uses Object.hasOwn so that
// names like "toString" and "__proto__" are not found on the table object itself.
export function ruleFor(action: string): Rule | undefined {
  return Object.hasOwn(TABLE, action) ? TABLE[action] : undefined;
}

// The place of a level in the ladder. A name not in LEVELS sits below everything.
function rank(level: string): number {
  return LEVELS.indexOf(level as Level);
}

// True only when the table lets this actor do this action on this item.
export function allowed(actor: Actor, action: string, holder?: Holder): boolean {
  const rule = ruleFor(action);
  if (rule === undefined) return false;
  if (actor.throughAssistant && !rule.assistant) return false;
  const level = actor.personId === null ? "visitor" : actor.level;
  if (rank(level) < rank(rule.min)) return false;
  if (rule.who === "anyone") return true;
  if (holder === undefined || actor.personId === null) return false;
  if (rule.who === "owner") return holder.ownerId === actor.personId;
  return holder.ownerId === actor.personId || holder.members.includes(actor.personId);
}

// True only when a private item may reach this receiver. Public items reach all.
export function mayPass(item: Audience, to: Receiver): boolean {
  if (item.visibility === "public") return true;
  if (to.kind !== "person" && to.kind !== "assistant") return false;
  const personId = to.personId;
  if (personId === null) return false;
  return personId === item.ownerId || item.members.includes(personId);
}

// The wrong people for one action, built from the table (rule 16).
// Throws for an action the table does not hold.
export function wrongPeople(action: string): Wrong[] {
  const rule = ruleFor(action);
  if (rule === undefined) throw new Error(`No such action: ${action}`);
  const out: Wrong[] = [];
  const minAt = rank(rule.min);
  for (const level of LEVELS.slice(0, minAt)) {
    const personId = level === "visitor" ? null : newId();
    const actor: Actor = { personId, level, throughAssistant: false };
    const entry: Wrong = { why: `a level below ${rule.min}`, actor };
    if (rule.who !== "anyone" && personId !== null)
      entry.holder = { ownerId: personId, members: [] };
    out.push(entry);
  }
  if (!rule.assistant) {
    const personId = newId();
    const actor: Actor = { personId, level: rule.min, throughAssistant: true };
    const entry: Wrong = { why: "an assistant cannot do this", actor };
    if (rule.who !== "anyone") entry.holder = { ownerId: personId, members: [] };
    out.push(entry);
  }
  if (rule.min !== "visitor") {
    const actor: Actor = { personId: null, level: rule.min, throughAssistant: false };
    out.push({ why: "nobody is signed in", actor });
  }
  if (rule.who !== "anyone") {
    const personId = newId();
    const actor: Actor = { personId, level: rule.min, throughAssistant: false };
    const other = newId();
    const holder: Holder =
      rule.who === "owner"
        ? { ownerId: other, members: [personId] }
        : { ownerId: other, members: [] };
    out.push({ why: "someone else's item", actor, holder });
    out.push({ why: "no item given", actor });
  }
  return out;
}

// One person the table lets through, for tests. Throws for an unknown action.
export function rightPerson(action: string): { actor: Actor; holder?: Holder } {
  const rule = ruleFor(action);
  if (rule === undefined) throw new Error(`No such action: ${action}`);
  const personId = rule.min === "visitor" ? null : newId();
  const actor: Actor = { personId, level: rule.min, throughAssistant: false };
  if (rule.who === "anyone" || personId === null) return { actor };
  return { actor, holder: { ownerId: personId, members: [] } };
}

// A person's level comes only from the core_levels table, else an ordinary person.
export async function levelOf(db: Database, personId: string): Promise<Level> {
  const rows = await db.sql<{ level: string }[]>`
    select level from core_levels where person_id = ${personId}
  `;
  const level = rows[0]?.level;
  return level === "admin" || level === "master_admin" ? level : "person";
}

// Every master admin (server captain), the longest-standing first.
export async function masterAdmins(db: Database): Promise<string[]> {
  const rows = await db.sql<{ person_id: string }[]>`
    select person_id from core_levels where level = 'master_admin' order by set_at, person_id
  `;
  return rows.map((r) => r.person_id);
}

// Who is acting in this request. Identity comes only from sign-in (rule 2).
export async function actorOf(db: Database, c: Context, throughAssistant = false): Promise<Actor> {
  const who = whoIs(c);
  if (who === null) return { personId: null, level: "visitor", throughAssistant };
  const level = await levelOf(db, who.personId);
  return { personId: who.personId, level, throughAssistant };
}

// Sets or clears a person's level in one transaction. The last master admin stays.
export async function setLevel(db: Database, personId: string, level: Level): Promise<boolean> {
  const name: string = level;
  if (name === "visitor") return false;
  if (name !== "person" && name !== "admin" && name !== "master_admin") return false;
  return db.sql.begin(async (tx) => {
    const login = await tx`select person_id from auth_logins where person_id = ${personId}`;
    if (login.length === 0) return false;
    if (name === "master_admin") {
      await tx`
        insert into core_levels (person_id, level) values (${personId}, ${name})
        on conflict (person_id) do update set level = ${name}, set_at = now()
      `;
      return true;
    }
    const current = await tx<{ level: string }[]>`
      select level from core_levels where person_id = ${personId}
    `;
    if (current[0]?.level === "master_admin") {
      const masters = await tx<{ person_id: string }[]>`
        select person_id from core_levels where level = 'master_admin'
      `;
      if (masters.length <= 1) return false;
    }
    if (name === "person") {
      await tx`delete from core_levels where person_id = ${personId}`;
    } else {
      await tx`
        insert into core_levels (person_id, level) values (${personId}, ${name})
        on conflict (person_id) do update set level = ${name}, set_at = now()
      `;
    }
    return true;
  });
}
