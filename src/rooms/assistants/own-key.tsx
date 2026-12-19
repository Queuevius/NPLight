// People's own AI keys (LNP41). Tony (LNP40): "an offer to either contact me or add their own API
// key. Which should have cost limits on it incase someone manages to get their key with a prompt
// injection attack." And (LNP41): "with suggestions for interested users to place spending limits
// in case someone steals the key with a prompt injection attack. The receptionist's "out of
// questions" note would offer it too."
// While a person's key works and this month's use is under the limit they set here, their AI
// answers (Yvonne, their BCB, a symposium, receptionists they ask) run on it and take none of
// their credits. The key is sent only to the AI company, never shown to any AI or page.
import type { Kit } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import type { AiReply, AiRequest, AiService } from "../../core/adapters/offers.ts";
import { KEY_PLACES, keyKind } from "../../core/adapters/offers.ts";
import { Button, Field } from "../../theme/offers.tsx";

export const OWN_KEY_ADDRESS = "/AI/key";
export const OWN_KEY_CONTACT = "Info@Needpedia.org";
// Needpedia's own monthly limit on a key, in dollars: the starting one, and the most allowed.
export const OWN_LIMIT_START = 5;
export const OWN_LIMIT_MOST = 500;
export const OWN_KEY_FULL = "Your own AI key reached the limit you set for this month.";

export type OwnKey = {
  key: string;
  limit: number;
  spent: number;
  problem: string;
  outsideLimit: number | null;
  addedAt: Date;
};

// The person's key, with this month's use (a new month starts again at nothing).
export async function ownKeyOf(db: Database, personId: string): Promise<OwnKey | null> {
  await db.sql`
    update assistants_own_keys set spent = 0, month = to_char(now(), 'YYYY-MM')
    where person_id = ${personId} and month <> to_char(now(), 'YYYY-MM')`;
  const rows = await db.sql<
    {
      ai_key: string;
      month_limit: string;
      spent: string;
      problem: string;
      outside_limit: string | null;
      added_at: Date;
    }[]
  >`
    select ai_key, month_limit, spent, problem, outside_limit, added_at
    from assistants_own_keys where person_id = ${personId}`;
  const r = rows[0];
  if (r === undefined) return null;
  return {
    key: r.ai_key,
    limit: Number(r.month_limit),
    spent: Number(r.spent),
    problem: r.problem,
    outsideLimit: r.outside_limit === null ? null : Number(r.outside_limit),
    addedAt: r.added_at,
  };
}

// The key as shown on its page: the start and the last four letters only.
export function maskedKey(key: string): string {
  return `${key.slice(0, 6)}\u2026${key.slice(-4)}`;
}

export function dollars(n: number): string {
  return `$${n.toFixed(2)}`;
}

// A monthly limit typed in: a number of dollars from 1 to the most, or null.
export function limitOf(raw: string): number | null {
  const n = Number(raw.replace(/[$\s,]/g, ""));
  if (!Number.isFinite(n) || n < 1 || n > OWN_LIMIT_MOST) return null;
  return Math.round(n * 100) / 100;
}

// Saves a key after checking it works. Says what happened, for the page.
export async function saveOwnKey(
  kit: Kit,
  personId: string,
  raw: string,
  limitRaw: string,
): Promise<string> {
  const key = raw.trim();
  if (keyKind(key) === null)
    return "That doesn't look like an OpenRouter key (it starts sk-or-) or a Claude key (it starts sk-ant-).";
  const limit = limitOf(limitRaw);
  if (limit === null) return `Please give a monthly limit from $1 to $${OWN_LIMIT_MOST}.`;
  const own = kit.ownAi(key);
  if (own === null) return "That key can't be used here.";
  const check = await own.check();
  if (!check.works)
    return "That key didn't work. Please check it was copied whole, and that the account has money on it.";
  await kit.db.sql`delete from assistants_own_keys where person_id = ${personId}`;
  await kit.db.sql`
    insert into assistants_own_keys (person_id, ai_key, month_limit, month, outside_limit)
    values (${personId}, ${key}, ${limit}, to_char(now(), 'YYYY-MM'), ${check.limit})`;
  return check.known && check.limit === null
    ? "Saved. Your AI now uses your key. This key has no spending limit at OpenRouter yet: please set one (step 1 below)."
    : "Saved. Your AI now uses your key.";
}

export async function setOwnLimit(db: Database, personId: string, raw: string): Promise<string> {
  const limit = limitOf(raw);
  if (limit === null) return `Please give a monthly limit from $1 to $${OWN_LIMIT_MOST}.`;
  await db.sql`
    update assistants_own_keys set month_limit = ${limit} where person_id = ${personId}`;
  return `Your monthly limit is now ${dollars(limit)}.`;
}

// Checks the saved key again: whether it works, and its limit at OpenRouter.
export async function recheckOwnKey(kit: Kit, personId: string): Promise<string> {
  const k = await ownKeyOf(kit.db, personId);
  const own = k === null ? null : kit.ownAi(k.key);
  if (own === null) return "";
  const check = await own.check();
  await kit.db.sql`
    update assistants_own_keys
    set outside_limit = ${check.limit}, problem = ${check.works ? "" : "the key didn't work when checked"}
    where person_id = ${personId}`;
  if (!check.works) return "Your key didn't work. Please check it, and its money, at the company.";
  return check.known && check.limit === null
    ? "Your key works, but still has no spending limit at OpenRouter."
    : "Your key works.";
}

export async function dropOwnKey(db: Database, personId: string): Promise<void> {
  await db.sql`delete from assistants_own_keys where person_id = ${personId}`;
}

// The AI for this person when their own key is in use (saved and under this month's limit),
// else null. Each answer's cost is added to the month; a failure is kept to show on the key
// page; once the month's use reaches the limit it stops, even partway through one message.
export async function ownAiOf(kit: Kit, personId: string | null): Promise<AiService | null> {
  if (personId === null) return null;
  const k = await ownKeyOf(kit.db, personId);
  if (k === null || k.spent >= k.limit) return null;
  const own = kit.ownAi(k.key);
  if (own === null) return null;
  const db = kit.db;
  return {
    async reply(r: AiRequest): Promise<AiReply> {
      const now = await ownKeyOf(db, personId);
      if (now === null || now.spent >= now.limit) throw new Error(OWN_KEY_FULL);
      try {
        const got = await own.ai.reply(r);
        await db.sql`
          update assistants_own_keys
          set spent = spent + ${Math.max(0, got.cost)}, problem = '', used_at = now()
          where person_id = ${personId}`;
        return got;
      } catch (e) {
        if (r.stop?.aborted !== true)
          await db.sql`
            update assistants_own_keys set problem = ${String(e).slice(0, 300)}
            where person_id = ${personId}`;
        throw e;
      }
    },
  };
}

// A short line for chats: the key's problem, or that it reached its limit, or "".
export async function ownKeyNote(db: Database, personId: string | null): Promise<string> {
  if (personId === null) return "";
  const k = await ownKeyOf(db, personId);
  if (k === null) return "";
  if (k.spent >= k.limit)
    return `${OWN_KEY_FULL} Your free credits are used until next month, or raise the limit at ${OWN_KEY_ADDRESS}.`;
  if (k.problem !== "")
    return `Your own AI key had a problem (${k.problem}). See ${OWN_KEY_ADDRESS}.`;
  return "";
}

// The offer when free AI runs out, for chats and receptionists.
export function OwnKeyOffer() {
  return (
    <span class="own-key-offer">
      {" "}
      For more, contact Tony at {OWN_KEY_CONTACT}, or{" "}
      <a href={OWN_KEY_ADDRESS}>add your own AI key</a>.
    </span>
  );
}

function when(d: Date): string {
  return new Date(d).toISOString().slice(0, 10);
}

// The page: what it is, the safety steps, then the key (add, limit, remove).
export function OwnKeyPage(props: { k: OwnKey | null; note: string }) {
  const k = props.k;
  const kind = k === null ? null : keyKind(k.key);
  return (
    <div class="own-key-page">
      <h1>Your own AI key</h1>
      <p>
        Needpedia gives everyone some free AI use. For more, you can contact Tony at{" "}
        {OWN_KEY_CONTACT}, or add your own AI key here. While your key works, your AI (Yvonne, your
        BCB, and receptionists you ask) runs on it and uses none of your free credits. You pay the
        AI company for what it uses.
      </p>
      <p>
        Two kinds of key work: an OpenRouter key (it starts sk-or-), or a Claude key from Anthropic
        (it starts sk-ant-).
      </p>
      {props.note === "" ? null : <p class="notice own-key-note">{props.note}</p>}
      <h2>Keep it safe: set spending limits</h2>
      <p>
        Someone could try to trick an AI into giving away a key, with hidden instructions in a page
        or message (a trick called prompt injection). Needpedia never shows your key to any AI: it
        only goes to the AI company with each question. Limits keep you safe even if a key ever gets
        out.
      </p>
      <ol class="own-key-steps">
        <li>
          Set a limit at the company. OpenRouter: open{" "}
          <a href={KEY_PLACES.routerKeys} target="_blank" rel="noopener">
            your keys
          </a>
          , press the key&#39;s edit button, and fill in its credit limit. Anthropic: open{" "}
          <a href={KEY_PLACES.claudeLimits} target="_blank" rel="noopener">
            Limits
          </a>{" "}
          and set a monthly spend limit.
        </li>
        <li>
          Set Needpedia&#39;s own limit below. Your AI stops using the key once this month&#39;s use
          reaches it.
        </li>
        <li>
          Keep only a little money in the account, and leave automatic top-up off (OpenRouter:{" "}
          <a href={KEY_PLACES.routerCredits} target="_blank" rel="noopener">
            credits
          </a>
          ).
        </li>
        <li>
          Make a key just for Needpedia, so you can delete it at the company any time without
          breaking anything else.
        </li>
      </ol>
      {k === null ? (
        <form class="own-key-form" method="post" action="/assistants/key">
          <h2>Add your key</h2>
          <Field label="Your AI key" name="ai_key" type="password" />
          <Field
            label="Needpedia's limit, dollars a month"
            name="limit"
            value={`${OWN_LIMIT_START}`}
          />
          <Button label="Save my key" />
        </form>
      ) : (
        <div class="own-key-saved">
          <h2>Your key</h2>
          <p class="own-key-which">
            {maskedKey(k.key)}, added {when(k.addedAt)}.
          </p>
          <p class="own-key-used">
            This month: {dollars(k.spent)} of your {dollars(k.limit)} limit.
            {k.spent >= k.limit
              ? " It reached the limit, so your AI is back on your free credits until next month."
              : ""}
          </p>
          {kind === "router" ? (
            k.outsideLimit === null ? (
              <p class="notice own-key-warn">
                This key had no spending limit at OpenRouter when you saved it. Please set one (step
                1 above), then press Check my key again.
              </p>
            ) : (
              <p class="own-key-outside">
                Limit on this key at OpenRouter: {dollars(k.outsideLimit)}.
              </p>
            )
          ) : (
            <p class="own-key-outside">
              Anthropic doesn&#39;t let Needpedia see a key&#39;s limit, so please check you set one
              (step 1 above).
            </p>
          )}
          {k.problem === "" ? null : (
            <p class="notice own-key-problem">
              The last time it was used, your key had a problem: {k.problem}. Check the key and its
              money at the company, or remove it and add a new one.
            </p>
          )}
          <form class="own-key-form" method="post" action="/assistants/key/check">
            <Button label="Check my key again" kind="plain" />
          </form>
          <form class="own-key-form" method="post" action="/assistants/key/limit">
            <Field label="Needpedia's limit, dollars a month" name="limit" value={`${k.limit}`} />
            <Button label="Save limit" kind="plain" />
          </form>
          <form class="own-key-form" method="post" action="/assistants/key/remove">
            <p>
              Removing it takes it off Needpedia only. To stop it working everywhere, delete it at
              the company too.
            </p>
            <Button label="Remove my key" kind="danger" />
          </form>
        </div>
      )}
    </div>
  );
}
