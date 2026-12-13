// The admin record (rule 7). Everything admins do is added here, and nothing is ever
// changed or removed. Each entry's fingerprint covers the entry and the fingerprint before it,
// so changing any entry breaks every fingerprint after it. The latest fingerprint is public,
// so other copies can notice if the record is ever rewritten.
import { createHash } from "node:crypto";
import type { Database } from "../db/offers.ts";
import type { Events } from "../events/offers.ts";
import { isId, newId, type Ref } from "../ids/offers.ts";

export type AdminLevel = "admin" | "master_admin";

// Names for actions later cards must record (rule 10).
export const ACTIONS = {
  levelChange: "level-change",
  loginAsUser: "login-as-user",
  readAiChat: "read-ai-chat",
} as const;

export const MAX_NOTE = 500;
const ACTION = /^[a-z][a-z0-9-]{1,39}$/;

export type NewEntry = {
  personId: string;
  level: AdminLevel;
  throughAssistant?: boolean;
  action: string;
  target?: Ref | null;
  note?: string;
};

export type Entry = {
  id: string;
  prev: string;
  fingerprint: string;
  personId: string;
  level: AdminLevel;
  throughAssistant: boolean;
  action: string;
  target: Ref | null;
  note: string;
  at: Date;
};

export type Check =
  { ok: true; count: number } | { ok: false; count: number; badId: string | null };

export type AdminRecord = {
  add(entry: NewEntry): Promise<Entry>;
  latest(): Promise<{ fingerprint: string; count: number }>;
  entries(limit?: number): Promise<Entry[]>;
  entry(id: string): Promise<Entry | null>;
  entriesBy(personId: string | null): Promise<Entry[]>;
  verify(): Promise<Check>;
};

type Fields = Omit<Entry, "fingerprint">;

// The fingerprint: SHA-256, as hex, of this list written as JSON, in this order.
export function fingerprintOf(e: Fields): string {
  const list = [
    e.prev,
    e.id,
    e.personId,
    e.level,
    e.throughAssistant,
    e.action,
    e.target?.id ?? null,
    e.target?.home ?? null,
    e.note,
    e.at.toISOString(),
  ];
  return createHash("sha256").update(JSON.stringify(list)).digest("hex");
}

type Row = {
  id: string;
  prev: string;
  fingerprint: string;
  person_id: string;
  level: AdminLevel;
  through_assistant: boolean;
  action: string;
  target_id: string | null;
  target_home: string | null;
  note: string;
  at: Date;
};

function fromRow(row: Row): Entry {
  const target =
    row.target_id !== null && row.target_home !== null
      ? { id: row.target_id, home: row.target_home }
      : null;
  return {
    id: row.id,
    prev: row.prev,
    fingerprint: row.fingerprint,
    personId: row.person_id,
    level: row.level,
    throughAssistant: row.through_assistant,
    action: row.action,
    target,
    note: row.note,
    at: row.at,
  };
}

// Any one number for the lock that keeps two adds from both following the same entry.
const LOCK = 4207;

export function createAdminRecord(
  db: Database,
  events: Events,
  options: { now?: () => Date } = {},
): AdminRecord {
  const now = options.now ?? ((): Date => new Date());

  const add = async (entry: NewEntry): Promise<Entry> => {
    if (!isId(entry.personId)) throw new Error("bad person id");
    if (entry.level !== "admin" && entry.level !== "master_admin") throw new Error("bad level");
    if (!ACTION.test(entry.action)) throw new Error("bad action name");
    const note = entry.note ?? "";
    if (note.length > MAX_NOTE) throw new Error("note too long");
    const target = entry.target ?? null;
    if (target !== null && !isId(target.id)) throw new Error("bad target id");
    // Times are kept to the millisecond, as the database keeps them.
    const at = new Date(now().getTime());
    const saved = await db.sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(${LOCK})`;
      const last = await tx<{ fingerprint: string }[]>`
        select r.fingerprint from core_admin_record r
        where not exists (select 1 from core_admin_record n where n.prev = r.fingerprint)
      `;
      const fields: Fields = {
        id: newId(),
        prev: last[0]?.fingerprint ?? "",
        personId: entry.personId,
        level: entry.level,
        throughAssistant: entry.throughAssistant === true,
        action: entry.action,
        target: target === null ? null : { id: target.id, home: target.home },
        note,
        at,
      };
      const full: Entry = { ...fields, fingerprint: fingerprintOf(fields) };
      await tx`
        insert into core_admin_record
          (id, prev, fingerprint, person_id, level, through_assistant, action,
           target_id, target_home, note, at)
        values
          (${full.id}, ${full.prev}, ${full.fingerprint}, ${full.personId}, ${full.level},
           ${full.throughAssistant}, ${full.action}, ${full.target?.id ?? null},
           ${full.target?.home ?? null}, ${full.note}, ${full.at})
      `;
      return full;
    });
    await events.emit(
      "admin-record.added",
      { personId: saved.personId, throughAssistant: saved.throughAssistant },
      saved.target,
      { entryId: saved.id, action: saved.action, level: saved.level },
    );
    return saved;
  };

  const chain = async (): Promise<Row[]> => {
    return db.sql<Row[]>`
      with recursive walk as (
        select r.*, 1 as step from core_admin_record r where r.prev = ''
        union all
        select r.*, walk.step + 1 from core_admin_record r join walk on r.prev = walk.fingerprint
        where walk.step <= (select count(*) from core_admin_record)
      )
      select id, prev, fingerprint, person_id, level, through_assistant, action,
        target_id, target_home, note, at
      from walk order by step
    `;
  };

  const latest = async (): Promise<{ fingerprint: string; count: number }> => {
    const rows = await chain();
    const last = rows[rows.length - 1];
    return { fingerprint: last?.fingerprint ?? "", count: rows.length };
  };

  const entries = async (limit = 50): Promise<Entry[]> => {
    const count = Math.max(1, Math.min(500, Math.floor(limit)));
    const rows = await chain();
    return rows.slice(-count).reverse().map(fromRow);
  };

  // Reading only: one entry by its id, and every entry one admin made (or everyone's, with
  // null), newest first, for the master admin pages such as the Admin History lists.
  const entry = async (id: string): Promise<Entry | null> => {
    if (!isId(id)) return null;
    const rows = await db.sql<Row[]>`
      select id, prev, fingerprint, person_id, level, through_assistant, action,
        target_id, target_home, note, at
      from core_admin_record where id = ${id}
    `;
    const row = rows[0];
    return row === undefined ? null : fromRow(row);
  };

  const entriesBy = async (personId: string | null): Promise<Entry[]> => {
    if (personId !== null && !isId(personId)) return [];
    const rows = await db.sql<Row[]>`
      select id, prev, fingerprint, person_id, level, through_assistant, action,
        target_id, target_home, note, at
      from core_admin_record
      where ${personId === null ? db.sql`true` : db.sql`person_id = ${personId}`}
      order by at desc
    `;
    return rows.map(fromRow);
  };

  const verify = async (): Promise<Check> => {
    const rows = await chain();
    let prev = "";
    for (const row of rows) {
      const e = fromRow(row);
      if (e.prev !== prev || fingerprintOf(e) !== e.fingerprint)
        return { ok: false, count: rows.length, badId: e.id };
      prev = e.fingerprint;
    }
    const all = await db.sql<{ n: number }[]>`select count(*)::int as n from core_admin_record`;
    const total = all[0]?.n ?? 0;
    if (total !== rows.length) return { ok: false, count: rows.length, badId: null };
    return { ok: true, count: rows.length };
  };

  return { add, latest, entries, entry, entriesBy, verify };
}
