// The event hub (rule 5). Every room tells the hub what happened, and listeners hear it here:
// the notification hub, watchers that look for trouble, and later federation.
// Every event is stored first, so a listener that starts late can catch up.
import type { Database } from "../db/offers.ts";
import { newId, type Ref } from "../ids/offers.ts";

// Who caused an event. personId null means the copy itself (a watcher or a timed job).
// throughAssistant marks "by this person, through their assistant".
export type EventActor = { personId: string | null; throughAssistant: boolean };

export type HubEvent = {
  id: string;
  kind: string;
  actor: EventActor;
  ref: Ref | null;
  data: Record<string, unknown>;
  at: Date;
};

export type Listener = (event: HubEvent) => void | Promise<void>;

export type EventsOptions = {
  now?: () => Date;
  onError?: (error: unknown, event: HubEvent) => void;
};

export type Events = {
  emit(
    kind: string,
    actor: EventActor,
    ref: Ref | null,
    data?: Record<string, unknown>,
  ): Promise<HubEvent>;
  on(kind: string, listener: Listener): () => void;
  since(after: Date, limit?: number): Promise<HubEvent[]>;
};

// Kinds are the room key, a dot, then what happened: "posts.created", "admin-record.added".
const KIND = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;
export const MAX_KIND = 80;

export function isKind(kind: string): boolean {
  return kind.length <= MAX_KIND && KIND.test(kind);
}

type Row = {
  id: string;
  kind: string;
  person_id: string | null;
  through_assistant: boolean;
  ref_id: string | null;
  ref_home: string | null;
  data: Record<string, unknown>;
  at: Date;
};

function fromRow(row: Row): HubEvent {
  const ref =
    row.ref_id !== null && row.ref_home !== null ? { id: row.ref_id, home: row.ref_home } : null;
  return {
    id: row.id,
    kind: row.kind,
    actor: { personId: row.person_id, throughAssistant: row.through_assistant },
    ref,
    data: row.data,
    at: row.at,
  };
}

export function createEvents(db: Database, options: EventsOptions = {}): Events {
  const now = options.now ?? ((): Date => new Date());
  const report =
    options.onError ??
    ((error: unknown, event: HubEvent): void => {
      console.error(`A listener failed on event ${event.kind} ${event.id}:`, error);
    });
  const listeners = new Map<string, Set<Listener>>();

  const emit = async (
    kind: string,
    actor: EventActor,
    ref: Ref | null,
    data: Record<string, unknown> = {},
  ): Promise<HubEvent> => {
    if (!isKind(kind)) throw new Error(`bad event kind: ${kind}`);
    if (data === null || typeof data !== "object" || Array.isArray(data))
      throw new Error("event data must be an object");
    const event: HubEvent = {
      id: newId(),
      kind,
      actor: { personId: actor.personId, throughAssistant: actor.throughAssistant === true },
      ref: ref === null ? null : { id: ref.id, home: ref.home },
      data: JSON.parse(JSON.stringify(data)) as Record<string, unknown>,
      at: now(),
    };
    await db.sql`
      insert into core_events (id, kind, person_id, through_assistant, ref_id, ref_home, data, at)
      values (${event.id}, ${event.kind}, ${event.actor.personId}, ${event.actor.throughAssistant},
        ${event.ref?.id ?? null}, ${event.ref?.home ?? null}, ${db.sql.json(event.data as never)}, ${event.at})
    `;
    // Listeners for this kind first, then listeners for every kind. One failing listener
    // never stops the others, and never undoes the event.
    const heard = [...(listeners.get(kind) ?? []), ...(listeners.get("*") ?? [])];
    for (const listener of heard) {
      try {
        await listener(event);
      } catch (error) {
        report(error, event);
      }
    }
    return event;
  };

  const on = (kind: string, listener: Listener): (() => void) => {
    if (kind !== "*" && !isKind(kind)) throw new Error(`bad event kind: ${kind}`);
    const set = listeners.get(kind) ?? new Set<Listener>();
    set.add(listener);
    listeners.set(kind, set);
    return () => {
      set.delete(listener);
    };
  };

  const since = async (after: Date, limit = 100): Promise<HubEvent[]> => {
    const count = Math.max(1, Math.min(1000, Math.floor(limit)));
    const rows = await db.sql<Row[]>`
      select id, kind, person_id, through_assistant, ref_id, ref_home, data, at
      from core_events where at > ${after} order by at, id limit ${count}
    `;
    return rows.map(fromRow);
  };

  return { emit, on, since };
}
