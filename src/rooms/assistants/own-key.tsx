// People's own AI keys (LNP41). Tony (LNP40): "an offer to either contact me or add their own API
// key. Which should have cost limits on it incase someone manages to get their key with a prompt
// injection attack." And (LNP41): "with suggestions for interested users to place spending limits
// in case someone steals the key with a prompt injection attack. The receptionist's "out of
// questions" note would offer it too." (LNP41b): "I want to give users lots of options."
// While a person's key works and this month's use is under the limit they set here, their AI
// answers (Yvonne, their BCB, a symposium, receptionists they ask) run on it and take none of
// their credits. The key is sent only to the AI company, never shown to any AI or page.
import type { Kit } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import type { AiReply, AiRequest, AiService } from "../../core/adapters/offers.ts";
import { KEY_COMPANIES, keyCompany, keyShapeWhy } from "../../core/adapters/offers.ts";
import { Button, Field, Hidden, Select } from "../../theme/offers.tsx";

export const OWN_KEY_ADDRESS = "/AI/key";
export const OWN_KEY_CONTACT = "Info@Needpedia.org";
// Needpedia's own monthly limit on a key, in dollars: the starting one, and the most allowed.
export const OWN_LIMIT_START = 5;
export const OWN_LIMIT_MOST = 500;
export const OWN_KEY_FULL = "Your own AI key reached the limit you set for this month.";
const MODEL_MOST = 120;
const MUSK_MODELS = /^x-?ai\/|grok/i;

export type OwnKey = {
  company: string;
  key: string;
  model: string;
  models: string[];
  limit: number;
  spent: number;
  problem: string;
  outsideLimit: number | null;
  addedAt: Date;
};

// The company's short name (OpenAI, not "OpenAI (ChatGPT)").
function shortName(company: string): string {
  return (keyCompany(company)?.name ?? company).split(" (")[0] ?? company;
}

// The person's key, with this month's use (a new month starts again at nothing).
export async function ownKeyOf(db: Database, personId: string): Promise<OwnKey | null> {
  await db.sql`
    update assistants_own_keys set spent = 0, month = to_char(now(), 'YYYY-MM')
    where person_id = ${personId} and month <> to_char(now(), 'YYYY-MM')`;
  const rows = await db.sql<
    {
      company: string;
      ai_key: string;
      model: string;
      models: string;
      month_limit: string;
      spent: string;
      problem: string;
      outside_limit: string | null;
      added_at: Date;
    }[]
  >`
    select company, ai_key, model, models, month_limit, spent, problem, outside_limit, added_at
    from assistants_own_keys where person_id = ${personId}`;
  const r = rows[0];
  if (r === undefined) return null;
  return {
    company: r.company,
    key: r.ai_key,
    model: r.model,
    models: r.models === "" ? [] : r.models.split("\n"),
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

// A model name typed or picked: letters, numbers and a few marks, or null.
export function modelOf(raw: string): string | null {
  const m = raw.trim();
  return /^[A-Za-z0-9_.:/@-]{0,120}$/.test(m) ? m.slice(0, MODEL_MOST) : null;
}

// Saves a key after checking it works. Says what happened, for the page.
export async function saveOwnKey(
  kit: Kit,
  personId: string,
  companyRaw: string,
  raw: string,
  limitRaw: string,
): Promise<string> {
  const company = keyCompany(companyRaw);
  if (company === null) return "Please pick which company the key is from.";
  const key = raw.trim();
  const why = keyShapeWhy(company, key);
  if (why !== "") return why;
  const limit = limitOf(limitRaw);
  if (limit === null) return `Please give a monthly limit from $1 to $${OWN_LIMIT_MOST}.`;
  const own = kit.ownAi(company.key, key, "");
  if (own === null) return "That key can't be used here.";
  const check = await own.check();
  if (!check.works)
    return "That key didn't work. Please check the company is right, the key was copied whole, and the account has money on it.";
  const model = check.models[0] ?? "";
  await kit.db.sql`delete from assistants_own_keys where person_id = ${personId}`;
  await kit.db.sql`
    insert into assistants_own_keys
      (person_id, company, ai_key, model, models, month_limit, month, outside_limit)
    values (${personId}, ${company.key}, ${key}, ${model}, ${check.models.join("\n")}, ${limit},
      to_char(now(), 'YYYY-MM'), ${check.limit})`;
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

export async function setOwnModel(db: Database, personId: string, raw: string): Promise<string> {
  const model = modelOf(raw);
  if (model === null) return "That model name has letters a model name can't have.";
  // Tony (LNP41c): "We need to remove all Musk business API keys." So not through OpenRouter
  // either.
  if (MUSK_MODELS.test(model)) return "Needpedia doesn't use models from Musk's companies.";
  const k = await ownKeyOf(db, personId);
  if (k === null) return "";
  if (model === "" && k.company !== "openrouter") return "Please pick a model.";
  await db.sql`update assistants_own_keys set model = ${model} where person_id = ${personId}`;
  return model === "" ? "Your AI uses Needpedia's usual models." : `Your AI now uses ${model}.`;
}

// Checks the saved key again: whether it works, its limit at OpenRouter, and its models.
export async function recheckOwnKey(kit: Kit, personId: string): Promise<string> {
  const k = await ownKeyOf(kit.db, personId);
  const own = k === null ? null : kit.ownAi(k.company, k.key, k.model);
  if (k === null || own === null) return "";
  const check = await own.check();
  const models = check.models.length > 0 ? check.models : k.models;
  await kit.db.sql`
    update assistants_own_keys
    set outside_limit = ${check.limit}, models = ${models.join("\n")},
      problem = ${check.works ? "" : "the key didn't work when checked"}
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
  if (k.model === "" && k.company !== "openrouter") return null;
  const own = kit.ownAi(k.company, k.key, k.model);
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

// The offer when free AI runs out, for chats.
export function OwnKeyOffer() {
  return (
    <span class="own-key-offer">
      {" "}
      For more, contact Tony at {OWN_KEY_CONTACT}, or{" "}
      <a href={OWN_KEY_ADDRESS}>add your own AI key</a>.
    </span>
  );
}

// ---- Group symposiums (LNP41b) ----
// Tony: "we need to add a toggle that lets users opt out of mass symposiums... That's probably not
// the best name in an age of 'mass shootings'... "Group Symposiums", AKA: G symposium. A copy of
// this switch will need to be available in /settings. And if a user changes the toggle in one, it
// changes in the other, so the two toggles never conflict." One saved choice, shown in both places.
// Everyone is in unless they turn it off.

export async function inGroupSymposiums(db: Database, personId: string): Promise<boolean> {
  const rows = await db.sql<{ person_id: string }[]>`
    select person_id from assistants_group_symposium_out where person_id = ${personId}`;
  return rows.length === 0;
}

export async function setGroupSymposiums(db: Database, personId: string, on: boolean) {
  if (on) await db.sql`delete from assistants_group_symposium_out where person_id = ${personId}`;
  else
    await db.sql`
      insert into assistants_group_symposium_out (person_id) values (${personId})
      on conflict (person_id) do nothing`;
}

// The switch. back: the page to come back to (the key page or Settings).
export function GroupSymposiumSwitch(props: { on: boolean; back: string }) {
  return (
    <form class="g-symposium" method="post" action="/assistants/group-symposiums">
      <Hidden name="back" value={props.back} />
      <Hidden name="on" value={props.on ? "" : "yes"} />
      <p>
        <strong>Group Symposiums (G symposiums):</strong> {props.on ? "On" : "Off"}.{" "}
        <Button label={props.on ? "Turn off" : "Turn on"} kind="plain" />
      </p>
      <p class="meta">
        Group symposiums are a new way for our community to back each other up without wearing
        anyone out. When something needs many minds, Needpedia asks many people&#39;s BCB&#39;s at
        once and brings their answers together, so we can work things out and get organized faster,
        without everyone having to show up for everything. While this is on, your BCB can take part.
        You can turn it off any time, here or on /AI/key and in Settings (changing one changes
        both).
      </p>
    </form>
  );
}

function when(d: Date): string {
  return new Date(d).toISOString().slice(0, 10);
}

const COMPANY_NAMES = KEY_COMPANIES.map((c) => c.name.split(" (")[0] ?? c.name).join(", ");

// The page: what it is, the safety steps, then the key (add, model, limit, remove), then the
// Group Symposiums switch.
export function OwnKeyPage(props: { k: OwnKey | null; note: string; groupOn: boolean }) {
  const k = props.k;
  const company = k === null ? null : keyCompany(k.company);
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
        Keys from these companies work: {COMPANY_NAMES}. One OpenRouter key reaches hundreds of
        models from many companies.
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
          Set a limit at the company. On OpenRouter, edit the key and fill in its credit limit.
          Elsewhere, look for Limits, Budget or Billing; where a company only takes money paid
          ahead, put in a small amount. Each company&#39;s page:{" "}
          {KEY_COMPANIES.map((c, i) => (
            <>
              {i === 0 ? "" : ", "}
              <a href={c.limits} target="_blank" rel="noopener">
                {c.name.split(" (")[0]}
              </a>
            </>
          ))}
          .
        </li>
        <li>
          Set Needpedia&#39;s own limit below. Your AI stops using the key once this month&#39;s use
          reaches it. Where a company doesn&#39;t say what each answer cost, Needpedia counts it on
          the high side, so it may stop a little before the company&#39;s own count.
        </li>
        <li>Keep only a little money in the account, and leave automatic top-up off.</li>
        <li>
          Make a key just for Needpedia, so you can delete it at the company any time without
          breaking anything else.
        </li>
      </ol>
      {k === null ? (
        <form class="own-key-form" method="post" action="/assistants/key">
          <h2>Add your key</h2>
          <Select
            label="Which company is it from?"
            name="company"
            value="openrouter"
            choices={KEY_COMPANIES.map((c) => ({ value: c.key, label: c.name }))}
          />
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
            {shortName(k.company)}: {maskedKey(k.key)}, added {when(k.addedAt)}.
          </p>
          <p class="own-key-used">
            This month: {dollars(k.spent)} of your {dollars(k.limit)} limit.
            {k.spent >= k.limit
              ? " It reached the limit, so your AI is back on your free credits until next month."
              : ""}
          </p>
          {company?.way === "router" ? (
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
              {shortName(k.company)} doesn&#39;t let Needpedia see a key&#39;s limit, so please
              check you set one (step 1 above).
            </p>
          )}
          {k.problem === "" ? null : (
            <p class="notice own-key-problem">
              The last time it was used, your key had a problem: {k.problem}. Check the key and its
              money at the company, or remove it and add a new one.
            </p>
          )}
          <form class="own-key-form" method="post" action="/assistants/key/model">
            <p class="own-key-model">
              Model:{" "}
              {k.model !== ""
                ? k.model
                : company?.way === "router"
                  ? "Needpedia's usual models (a quick one, a deeper one)"
                  : "none picked yet. Please type one below; your key isn't used until then."}
            </p>
            <div class="field">
              <label for="field-model">
                {company?.way === "router"
                  ? "Another model (an OpenRouter model name, or empty for Needpedia's usual)"
                  : "Another model (pick or type one)"}
              </label>
              <input id="field-model" name="model" value={k.model} list="own-key-models" />
              <datalist id="own-key-models">
                {k.models.map((m) => (
                  <option value={m} />
                ))}
              </datalist>
            </div>
            <Button label="Use this model" kind="plain" />
          </form>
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
      <h2>Group Symposiums</h2>
      <GroupSymposiumSwitch on={props.groupOn} back={OWN_KEY_ADDRESS} />
    </div>
  );
}
