// One door for all outgoing data (rule 13). Assistants, other copies, webhooks,
// the outside API and email all send through here. Nothing leaves unless the
// who-may-see rule in permissions says yes, and secret field names never leave.
import type { Ref } from "../ids/offers.ts";
import { mayPass, type Audience, type Receiver } from "../permissions/offers.ts";

export type { Audience, Receiver };

// A thing on its way out, with the audience it was made for.
export type Outgoing = {
  ref: Ref;
  kind: string;
  audience: Audience;
  fields: Record<string, unknown>;
};

// A thing that has passed the door: same shape but with no audience attached.
export type Leaving = { ref: Ref; kind: string; fields: Record<string, unknown> };

// Field names that never leave, whoever asks. A name matches after lowercasing
// and removing every dash and underscore, so "password_hash" and "apiKey" match.
export const NEVER_OUT = [
  "password",
  "passwordhash",
  "email",
  "token",
  "tokenhash",
  "keyhash",
  "secret",
  "apikey",
  "privatekey",
  "audience",
] as const;

// The plain form of a field name, for comparing against the never-out list.
function plainName(name: string): string {
  return name.toLowerCase().replace(/[-_]/g, "");
}

function isNeverOut(name: string): boolean {
  return (NEVER_OUT as readonly string[]).includes(plainName(name));
}

// Copies a value deeply, dropping every never-out field at every depth, inside
// objects and inside lists. The original value is never touched or shared.
function strip(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => strip(item));
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (isNeverOut(key)) continue;
      out[key] = strip((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

// Sends one thing out to a receiver, or null when the rule says no. The decision
// is always asked of mayPass; this door never decides visibility itself.
export function out(item: Outgoing, to: Receiver): Leaving | null {
  if (!mayPass(item.audience, to)) return null;
  return {
    ref: { id: item.ref.id, home: item.ref.home },
    kind: item.kind,
    fields: strip(item.fields) as Record<string, unknown>,
  };
}

// Sends many things out, keeping only the ones that may leave, in order.
export function outMany(items: Outgoing[], to: Receiver): Leaving[] {
  const allowed: Leaving[] = [];
  for (const item of items) {
    const leaving = out(item, to);
    if (leaving !== null) allowed.push(leaving);
  }
  return allowed;
}
