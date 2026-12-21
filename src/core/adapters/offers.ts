// Adapters for outside services, each with a stand-in for tests.
// Wave 0: shapes and stand-ins only. Real services come in later waves.
// The stand-ins never use the network.

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export type EmailMessage = { to: string; subject: string; text: string };

export interface Email {
  send(m: EmailMessage): Promise<void>;
}

export type PhoneAlert = { personId: string; title: string; body: string; link?: string };

export interface PhoneAlerts {
  send(a: PhoneAlert): Promise<void>;
}

export type Provider = "google" | "facebook";

export type OutsideIdentity = {
  provider: Provider;
  subject: string;
  email: string | null;
  name: string | null;
};

export interface OutsideSignIn {
  startUrl(provider: Provider, state: string): string;
  finish(provider: Provider, code: string): Promise<OutsideIdentity | null>;
}

export interface RobotCheck {
  verify(token: string, ip: string): Promise<boolean>;
}

export type StoredFile = { bytes: Uint8Array; type: string };

export interface FileStore {
  put(key: string, file: StoredFile): Promise<void>;
  get(key: string): Promise<StoredFile | null>;
  remove(key: string): Promise<void>;
}

// A picture sent to the AI with a message (LNP28, Tony: "I'd love to be able to help users with
// visual stuff"): a JPEG or PNG.
export type AiPicture = { type: "image/jpeg" | "image/png"; bytes: Uint8Array };
export type AiMessage = { role: "user" | "assistant"; text: string; pictures?: AiPicture[] };

// The two minute limit on an AI call, plus the caller's stop when it gave one.
function aiLimit(stop: AbortSignal | undefined): AbortSignal {
  const limit = AbortSignal.timeout(120000);
  return stop === undefined ? limit : AbortSignal.any([limit, stop]);
}

// Reads a streamed answer (server-sent events): each data line's object goes to take. Lines
// starting with a colon are keep-alive notes; [DONE] ends it.
async function readEvents(res: Response, take: (data: unknown) => void): Promise<void> {
  if (res.body === null) return;
  const decoder = new TextDecoder();
  let held = "";
  const line = (raw: string): void => {
    const l = raw.trim();
    if (!l.startsWith("data:")) return;
    const data = l.slice(5).trim();
    if (data === "" || data === "[DONE]") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return; // A broken line is skipped.
    }
    take(parsed);
  };
  for await (const chunk of res.body) {
    held += decoder.decode(chunk, { stream: true });
    const lines = held.split("\n");
    held = lines.pop() ?? "";
    for (const l of lines) line(l);
  }
  line(held + decoder.decode());
}

function base64Of(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

// Models that read words only: pictures sent to them become a short note instead.
const WORDS_ONLY_NOTE = "(A picture was shared here. You can't see pictures.)";

// level picks the model on an OpenRouter key: quick (cheap, first try) or deep (hard
// questions, second looks). Without it the copy's usual model answers.
export type AiLevel = "quick" | "deep";
// stop (LNP32b): when it fires, the call is cut off at once and the promise rejects. With it the
// request streams, because only a streamed answer really stops (and stops being paid for) when
// the line is cut; an ordinary one keeps running on the AI company's side.
export type AiRequest = {
  system: string;
  messages: AiMessage[];
  level?: AiLevel;
  stop?: AbortSignal;
};

// What one reply cost: in dollars, and the words-pieces (tokens) the AI wrote.
export type AiReply = { text: string; cost: number; written: number };

export interface AiService {
  reply(r: AiRequest): Promise<AiReply>;
}

export type Adapters = {
  email: Email;
  phoneAlerts: PhoneAlerts;
  outsideSignIn: OutsideSignIn;
  robotCheck: RobotCheck;
  files: FileStore;
  ai: AiService;
};

export type StandIns = Adapters & {
  record: { emails: EmailMessage[]; alerts: PhoneAlert[]; ai: AiRequest[] };
};

// Checks an email address: one @, something before it, a dot in the part
// after it, no spaces, no line breaks, no < > , ; characters, at most 254 characters.
export function isEmailAddress(s: string): boolean {
  if (s.length > 254) return false;
  if (s.includes(" ") || s.includes("\n") || s.includes("\r")) return false;
  if (/[<>;,]/u.test(s)) return false;
  const parts = s.split("@");
  if (parts.length !== 2) return false;
  const before = parts[0];
  const after = parts[1];
  if (before === undefined || before.length === 0) return false;
  if (after === undefined || after.length === 0) return false;
  if (!after.includes(".")) return false;
  return true;
}

// Throws if a message does not meet the email rules. Every real email
// adapter calls this too.
export function checkEmail(m: EmailMessage): void {
  if (!isEmailAddress(m.to)) throw new Error("bad email address");
  if (m.subject.length > 200) throw new Error("subject too long");
  if (m.subject.includes("\n") || m.subject.includes("\r")) {
    throw new Error("subject has a line break");
  }
  if (m.subject.length === 0) throw new Error("subject is empty");
  if (m.text.length === 0) throw new Error("text is empty");
}

// Checks a file key: lowercase letters, digits, - _ and / only; starts with
// a letter or digit; no //, no .., does not end with /; 1 to 200 characters.
export function isFileKey(key: string): boolean {
  if (key.length < 1 || key.length > 200) return false;
  if (!/^[a-z0-9][a-z0-9_\/-]*$/u.test(key)) return false;
  if (key.includes("//")) return false;
  if (key.includes("..")) return false;
  if (key.endsWith("/")) return false;
  return true;
}

// A fresh set of stand-ins each call, sharing nothing with other sets.
export function standInAdapters(): StandIns {
  const emails: EmailMessage[] = [];
  const alerts: PhoneAlert[] = [];
  const aiRequests: AiRequest[] = [];
  const files: Map<string, StoredFile> = new Map();

  const copyBytes = (b: Uint8Array): Uint8Array => new Uint8Array(b);

  const email: Email = {
    send(m: EmailMessage): Promise<void> {
      checkEmail(m);
      emails.push({ to: m.to, subject: m.subject, text: m.text });
      return Promise.resolve();
    },
  };

  const phoneAlerts: PhoneAlerts = {
    send(a: PhoneAlert): Promise<void> {
      if (a.personId.length === 0) throw new Error("personId is empty");
      if (a.title.length === 0) throw new Error("title is empty");
      if (a.body.length === 0) throw new Error("body is empty");
      const copy: PhoneAlert = { personId: a.personId, title: a.title, body: a.body };
      if (a.link !== undefined) copy.link = a.link;
      alerts.push(copy);
      return Promise.resolve();
    },
  };

  const outsideSignIn: OutsideSignIn = {
    startUrl(provider: Provider, state: string): string {
      return (
        "/stand-in-sign-in?provider=" +
        encodeURIComponent(provider) +
        "&state=" +
        encodeURIComponent(state)
      );
    },
    finish(provider: Provider, code: string): Promise<OutsideIdentity | null> {
      const m = /^test-([a-z0-9]{1,30})$/u.exec(code);
      if (m === null) return Promise.resolve(null);
      const name = m[1] ?? "";
      return Promise.resolve({
        provider,
        subject: provider + "-" + name,
        email: name + "@example.test",
        name,
      });
    },
  };

  const robotCheck: RobotCheck = {
    verify(token: string, ip: string): Promise<boolean> {
      void ip;
      return Promise.resolve(token === "pass");
    },
  };

  const filesOut: FileStore = {
    put(key: string, file: StoredFile): Promise<void> {
      if (!isFileKey(key)) throw new Error("bad file key");
      files.set(key, { bytes: copyBytes(file.bytes), type: file.type });
      return Promise.resolve();
    },
    get(key: string): Promise<StoredFile | null> {
      if (!isFileKey(key)) throw new Error("bad file key");
      const f = files.get(key);
      if (f === undefined) return Promise.resolve(null);
      return Promise.resolve({ bytes: copyBytes(f.bytes), type: f.type });
    },
    remove(key: string): Promise<void> {
      if (!isFileKey(key)) throw new Error("bad file key");
      files.delete(key);
      return Promise.resolve();
    },
  };

  const ai: AiService = {
    reply(r: AiRequest): Promise<AiReply> {
      const kept: AiRequest = {
        system: r.system,
        messages: r.messages.map((m) =>
          m.pictures === undefined || m.pictures.length === 0
            ? { role: m.role, text: m.text }
            : { role: m.role, text: m.text, pictures: m.pictures },
        ),
      };
      if (r.level !== undefined) kept.level = r.level;
      aiRequests.push(kept);
      const lastUser = r.messages.reduce<AiMessage | undefined>((prev, m) => {
        if (m.role === "user") return m;
        return prev;
      }, undefined);
      // Asked to wait (the journeys' way to test Stop), it answers only after 20 seconds,
      // and a stop cuts it off first.
      if ((lastUser?.text ?? "").includes(STAND_IN_WAIT)) return waitForStop(r.stop);
      // The stand-in says when it got pictures; the deep model reads words only.
      const seen = r.level === "deep" ? 0 : (lastUser?.pictures?.length ?? 0);
      const text =
        "Stand-in reply to: " +
        (lastUser?.text ?? "") +
        (seen === 0 ? "" : ` (and ${seen} ${seen === 1 ? "picture" : "pictures"})`);
      return Promise.resolve({ text, cost: 0, written: text.split(" ").length });
    },
  };

  return {
    email,
    phoneAlerts,
    outsideSignIn,
    robotCheck,
    files: filesOut,
    ai,
    record: { emails, alerts, ai: aiRequests },
  };
}

// Emails go out through Mailjet, as needpedia.org's do, from the same address. The key is
// the Mailjet key and secret joined by a colon.
const MAIL_ADDRESS = "https://api.mailjet.com/v3.1/send";
export const MAIL_FROM = { Email: "support@needpedia.org", Name: "Needpedia" };

export function mailjetEmail(key: string): Email {
  const auth = "Basic " + Buffer.from(key).toString("base64");
  return {
    async send(m: EmailMessage): Promise<void> {
      checkEmail(m);
      const res = await fetch(MAIL_ADDRESS, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: auth },
        body: JSON.stringify({
          Messages: [
            { From: MAIL_FROM, To: [{ Email: m.to }], Subject: m.subject, TextPart: m.text },
          ],
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`Mail service said ${res.status}`);
    },
  };
}

// Emails with nowhere to go: noted in the copy's output, not sent.
function noEmail(): Email {
  return {
    send(m: EmailMessage): Promise<void> {
      checkEmail(m);
      console.log(`Email not sent (this copy has no mail key): "${m.subject}"`);
      return Promise.resolve();
    },
  };
}

// The real mail service when a key is set, the stand-in (which keeps what it was given) on
// the test rig, else none. sent lists the stand-in's emails, newest last.
export function emailFor(key: string, testRig: boolean): { email: Email; sent: EmailMessage[] } {
  if (key.includes(":")) return { email: mailjetEmail(key), sent: [] };
  if (!testRig) return { email: noEmail(), sent: [] };
  const s = standInAdapters();
  return { email: s.email, sent: s.record.emails };
}

// Pictures and other files kept in a folder on disk, one file per key plus its type.
export function diskFiles(dir: string): FileStore {
  const where = (key: string): string => {
    if (!isFileKey(key)) throw new Error("bad file key");
    return join(dir, key.replace(/\//g, "_"));
  };
  return {
    async put(key: string, file: StoredFile): Promise<void> {
      const at = where(key);
      await mkdir(dir, { recursive: true });
      await writeFile(at, file.bytes);
      await writeFile(at + ".type", file.type);
    },
    async get(key: string): Promise<StoredFile | null> {
      const at = where(key);
      try {
        const bytes = new Uint8Array(await readFile(at));
        const type = (await readFile(at + ".type", "utf8")).trim();
        return { bytes, type };
      } catch {
        return null;
      }
    },
    async remove(key: string): Promise<void> {
      const at = where(key);
      await rm(at, { force: true });
      await rm(at + ".type", { force: true });
    },
  };
}

// A folder when one is set, else files kept in memory (gone when the copy stops).
export function filesFor(dir: string): FileStore {
  return dir === "" ? standInAdapters().files : diskFiles(dir);
}

// Claude, reached with this copy's own key. Prices are per million words-pieces (tokens),
// used only to estimate what each reply cost.
const AI_ADDRESS = "https://api.anthropic.com/v1/messages";
const AI_MODEL = "claude-haiku-5-5";
const AI_PRICE_IN = 1;
const AI_PRICE_OUT = 5;

// A word a test can put in its message to make the stand-in AI wait to be stopped.
export const STAND_IN_WAIT = "[[stand-in-wait]]";

function waitForStop(stop: AbortSignal | undefined): Promise<AiReply> {
  return new Promise((done, fail) => {
    const text = "Stand-in reply after waiting";
    const timer = setTimeout(() => done({ text, cost: 0, written: 4 }), 20000);
    stop?.addEventListener("abort", () => {
      clearTimeout(timer);
      fail(new Error("stopped"));
    });
    if (stop?.aborted === true) {
      clearTimeout(timer);
      fail(new Error("stopped"));
    }
  });
}

export function claudeAi(
  key: string,
  model = AI_MODEL,
  price = { in: AI_PRICE_IN, out: AI_PRICE_OUT },
): AiService {
  // Haiku's own price; any other Claude model is counted at the high-side price given.
  const pay = model.includes("haiku") ? { in: AI_PRICE_IN, out: AI_PRICE_OUT } : price;
  return {
    async reply(r: AiRequest): Promise<AiReply> {
      const res = await fetch(AI_ADDRESS, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: 16000,
          ...(r.stop === undefined ? {} : { stream: true }),
          system: r.system,
          messages: r.messages.map((m) =>
            m.pictures === undefined || m.pictures.length === 0
              ? { role: m.role, content: m.text }
              : {
                  role: m.role,
                  content: [
                    ...m.pictures.map((p) => ({
                      type: "image",
                      source: { type: "base64", media_type: p.type, data: base64Of(p.bytes) },
                    })),
                    { type: "text", text: m.text === "" ? "(A picture.)" : m.text },
                  ],
                },
          ),
        }),
        signal: aiLimit(r.stop),
      });
      if (!res.ok) throw new Error(`AI service said ${res.status}`);
      if (r.stop !== undefined) {
        let text = "";
        let read = 0;
        let wrote = 0;
        await readEvents(res, (d) => {
          const e = d as {
            type?: string;
            delta?: { text?: string };
            message?: { usage?: { input_tokens?: number } };
            usage?: { output_tokens?: number };
          };
          if (e.type === "content_block_delta") text += e.delta?.text ?? "";
          if (e.type === "message_start") read = e.message?.usage?.input_tokens ?? 0;
          if (e.type === "message_delta") wrote = e.usage?.output_tokens ?? wrote;
        });
        const cost = (read * pay.in + wrote * pay.out) / 1e6;
        return { text, cost, written: wrote };
      }
      const data = (await res.json()) as {
        content?: { type: string; text?: string }[];
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      const text = (data.content ?? []).map((c) => c.text ?? "").join("");
      const used = data.usage ?? {};
      const cost = ((used.input_tokens ?? 0) * pay.in + (used.output_tokens ?? 0) * pay.out) / 1e6;
      return { text, cost, written: used.output_tokens ?? 0 };
    },
  };
}

// Any AI model reached through OpenRouter with this copy's OpenRouter key (it starts sk-or-).
// OpenRouter says what each reply cost, so no prices are kept here.
const ROUTER_ADDRESS = "https://openrouter.ai/api/v1/chat/completions";
export const ROUTER_MODEL = "anthropic/claude-haiku-5.5";
// Yvonne's two models (Tony): DeepSeek's newer cheap Flash first, its Pro (the August release)
// for tasks that suit it better.
export const LEVEL_MODELS: Record<AiLevel, string> = {
  quick: "deepseek/deepseek-v4.1-flash",
  deep: "deepseek/deepseek-v4-pro-0813",
};

// The models above that read words only (DeepSeek's Pro): pictures go to them as a note.
export const WORDS_ONLY_MODELS = [LEVEL_MODELS.deep];

function routerContent(m: AiMessage, seesPictures: boolean) {
  const pictures = m.pictures ?? [];
  if (pictures.length === 0) return m.text;
  if (!seesPictures) return `${m.text}\n${WORDS_ONLY_NOTE}`.trim();
  return [
    { type: "text", text: m.text === "" ? "(A picture.)" : m.text },
    ...pictures.map((p) => ({
      type: "image_url",
      image_url: { url: `data:${p.type};base64,${base64Of(p.bytes)}` },
    })),
  ];
}

// fixed: the model given answers everything (a person's own pick), not the two levels.
export function routerAi(key: string, model: string, fixed = false): AiService {
  return {
    async reply(r: AiRequest): Promise<AiReply> {
      const using = fixed || r.level === undefined ? model : LEVEL_MODELS[r.level];
      const sees = !WORDS_ONLY_MODELS.includes(using);
      const res = await fetch(ROUTER_ADDRESS, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${key}`,
          "x-title": "Needpedia",
        },
        body: JSON.stringify({
          model: using,
          // Room for a whole page a BCB writes, and a thinking model's thinking (LNP38).
          max_tokens: 16000,
          usage: { include: true },
          ...(r.stop === undefined ? {} : { stream: true }),
          messages: [
            { role: "system", content: r.system },
            ...r.messages.map((m) => ({ role: m.role, content: routerContent(m, sees) })),
          ],
        }),
        signal: aiLimit(r.stop),
      });
      if (!res.ok) throw new Error(`AI service said ${res.status}`);
      if (r.stop !== undefined) {
        let text = "";
        let cost = 0;
        let written = 0;
        await readEvents(res, (d) => {
          const e = d as {
            choices?: { delta?: { content?: string } }[];
            usage?: { completion_tokens?: number; cost?: number };
            error?: { message?: string };
          };
          if (e.error !== undefined) throw new Error(`AI service said ${e.error.message ?? ""}`);
          text += e.choices?.[0]?.delta?.content ?? "";
          if (e.usage !== undefined) {
            cost = e.usage.cost ?? cost;
            written = e.usage.completion_tokens ?? written;
          }
        });
        return { text, cost, written };
      }
      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
        usage?: { completion_tokens?: number; cost?: number };
      };
      const text = data.choices?.[0]?.message?.content ?? "";
      const used = data.usage ?? {};
      return { text, cost: used.cost ?? 0, written: used.completion_tokens ?? 0 };
    },
  };
}

// The real AI when a key is set (OpenRouter for an OpenRouter key, else Claude), the stand-in
// on the test rig, else none.
export function aiFor(key: string, testRig: boolean, model = ""): AiService | null {
  if (key.startsWith("sk-or-")) return routerAi(key, model || ROUTER_MODEL);
  if (key !== "") return claudeAi(key);
  return testRig ? standInAdapters().ai : null;
}

// ---- A person's own AI key (LNP41) ----
// Tony (LNP40): "an offer to either contact me or add their own API key. Which should have cost
// limits on it incase someone manages to get their key with a prompt injection attack." (LNP41b):
// "I want to give users lots of options." (LNP41c): "We need to remove all Musk business API
// keys." The key only ever goes in the request's headers, never
// in anything the AI reads.

// What checking a key found: whether it works; the spending limit set on it at OpenRouter and
// what it has used, in dollars (known is false where a company has no way to read it); and the
// models the key can use, newest first where the company says.
export type KeyCheck = {
  works: boolean;
  known: boolean;
  limit: number | null;
  used: number;
  models: string[];
};
export type OwnAi = { ai: AiService; check(): Promise<KeyCheck> };

// The companies a person's key can be from. way: how it's reached (OpenRouter's, Claude's own,
// or the common way most companies copied from OpenAI). limits: their page for spending limits
// or billing. price: dollars per million words-pieces read and written, kept on the high side,
// for counting a company that doesn't say what a reply cost. most: the longest answer asked
// for. prefer: the model picked first. pictures: whether its models are sent pictures.
export type KeyCompany = {
  key: string;
  name: string;
  way: "router" | "claude" | "common";
  base: string;
  limits: string;
  starts: string;
  price: { in: number; out: number };
  most: number;
  prefer: RegExp;
  pictures: boolean;
};

export const KEY_COMPANIES: KeyCompany[] = [
  {
    key: "openrouter",
    name: "OpenRouter (one key for hundreds of models from many companies)",
    way: "router",
    base: "https://openrouter.ai/api/v1",
    limits: "https://openrouter.ai/settings/keys",
    starts: "sk-or-",
    price: { in: 0, out: 0 },
    most: 16000,
    prefer: /$^/,
    pictures: true,
  },
  {
    key: "anthropic",
    name: "Anthropic (Claude)",
    way: "claude",
    base: "https://api.anthropic.com/v1",
    limits: "https://console.anthropic.com/settings/limits",
    starts: "sk-ant-",
    price: { in: 5, out: 25 },
    most: 16000,
    prefer: /haiku/,
    pictures: true,
  },
  {
    key: "openai",
    name: "OpenAI (ChatGPT)",
    way: "common",
    base: "https://api.openai.com/v1",
    limits: "https://platform.openai.com/settings/organization/limits",
    starts: "sk-",
    price: { in: 2.5, out: 15 },
    most: 16000,
    prefer: /^gpt-[0-9.]+-mini$/,
    pictures: true,
  },
  {
    key: "google",
    name: "Google (Gemini)",
    way: "common",
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
    limits: "https://aistudio.google.com/apikey",
    starts: "",
    price: { in: 2.5, out: 15 },
    most: 16000,
    prefer: /^gemini-[0-9.]+-flash$/,
    pictures: true,
  },
  {
    key: "deepseek",
    name: "DeepSeek",
    way: "common",
    base: "https://api.deepseek.com",
    limits: "https://platform.deepseek.com/usage",
    starts: "sk-",
    price: { in: 0.6, out: 2.5 },
    most: 8000,
    prefer: /chat/,
    pictures: false,
  },
  {
    key: "mistral",
    name: "Mistral",
    way: "common",
    base: "https://api.mistral.ai/v1",
    limits: "https://console.mistral.ai/usage",
    starts: "",
    price: { in: 2, out: 6 },
    most: 8000,
    prefer: /^mistral-medium-latest$/,
    pictures: true,
  },
  {
    key: "groq",
    name: "Groq (fast open models)",
    way: "common",
    base: "https://api.groq.com/openai/v1",
    limits: "https://console.groq.com/settings/billing",
    starts: "gsk_",
    price: { in: 1, out: 3 },
    most: 8000,
    prefer: /gpt-oss-120b|llama-3\.3-70b/,
    pictures: false,
  },
  {
    key: "together",
    name: "Together AI (open models)",
    way: "common",
    base: "https://api.together.xyz/v1",
    limits: "https://api.together.ai/settings/billing",
    starts: "",
    price: { in: 3, out: 9 },
    most: 8000,
    prefer: /Llama-3\.3-70B-Instruct-Turbo|gpt-oss-120b/,
    pictures: false,
  },
  {
    key: "fireworks",
    name: "Fireworks AI (open models)",
    way: "common",
    base: "https://api.fireworks.ai/inference/v1",
    limits: "https://fireworks.ai/account/billing",
    starts: "fw_",
    price: { in: 3, out: 9 },
    most: 8000,
    prefer: /llama-v3p3-70b|gpt-oss-120b/,
    pictures: false,
  },
  {
    key: "cerebras",
    name: "Cerebras (very fast open models)",
    way: "common",
    base: "https://api.cerebras.ai/v1",
    limits: "https://cloud.cerebras.ai",
    starts: "csk-",
    price: { in: 2, out: 6 },
    most: 8000,
    prefer: /gpt-oss-120b|llama-3\.3-70b/,
    pictures: false,
  },
];

// Models that only draw, speak, listen or file things away, left out of the list to pick from.
const NOT_CHAT =
  /embed|tts|whisper|dall-e|image|audio|realtime|moderation|transcribe|search|computer-use|guard|rerank|imagen|veo|aqa|speech/i;

export function keyCompany(key: string): KeyCompany | null {
  return KEY_COMPANIES.find((k) => k.key === key) ?? null;
}

// Whether a key looks right for its company: no spaces, a sensible length, and the right start
// where the company's keys always start the same way. "" when fine, else why not.
export function keyShapeWhy(company: KeyCompany, key: string): string {
  if (!/^[A-Za-z0-9_.:-]{20,300}$/.test(key)) return "That doesn't look like an AI key.";
  if (key.startsWith("sk-or-") && company.key !== "openrouter")
    return "That looks like an OpenRouter key: please pick OpenRouter.";
  if (key.startsWith("sk-ant-") && company.key !== "anthropic")
    return "That looks like an Anthropic key: please pick Anthropic (Claude).";
  if (company.starts !== "" && !key.startsWith(company.starts))
    return `${company.name.split(" (")[0] ?? ""} keys start ${company.starts}`;
  return "";
}

function chatModels(list: { id?: string; created?: number; created_at?: string }[], c: KeyCompany) {
  const named = list
    .map((m) => ({
      id: (m.id ?? "").replace(/^models\//, ""),
      at: m.created ?? (m.created_at === undefined ? 0 : Date.parse(m.created_at) / 1000),
    }))
    .filter((m) => m.id !== "" && !NOT_CHAT.test(m.id))
    .sort((a, b) => b.at - a.at)
    .map((m) => m.id);
  const first = named.filter((m) => c.prefer.test(m));
  return [...new Set([...first, ...named])].slice(0, 300);
}

async function checkKey(c: KeyCompany, key: string): Promise<KeyCheck> {
  const no = { works: false, known: c.way === "router", limit: null, used: 0, models: [] };
  try {
    if (c.way === "router") {
      const res = await fetch(`${c.base}/key`, {
        headers: { authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) return no;
      const d = ((await res.json()) as { data?: { limit?: number | null; usage?: number } }).data;
      const limit = typeof d?.limit === "number" ? d.limit : null;
      return { works: true, known: true, limit, used: Number(d?.usage ?? 0), models: [] };
    }
    const res = await fetch(`${c.base}/models`, {
      headers:
        c.way === "claude"
          ? { "x-api-key": key, "anthropic-version": "2023-06-01" }
          : { authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return no;
    const got = (await res.json()) as { data?: { id?: string; created?: number }[] };
    return {
      works: true,
      known: false,
      limit: null,
      used: 0,
      models: chatModels(got.data ?? [], c),
    };
  } catch {
    return no;
  }
}

// A rough count of words-pieces in some text, for a company that doesn't say.
function piecesIn(text: string): number {
  return Math.ceil(text.length / 4);
}

// Any company reached the common way (OpenAI's), with one model for every answer. Its cost is
// what the company says, or counted at its high-side price.
function commonAi(c: KeyCompany, key: string, model: string): AiService {
  return {
    async reply(r: AiRequest): Promise<AiReply> {
      const messages = [
        { role: "system", content: r.system },
        ...r.messages.map((m) => ({ role: m.role, content: routerContent(m, c.pictures) })),
      ];
      const streamed = r.stop !== undefined;
      const res = await fetch(`${c.base}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          ...(c.key === "openai" ? { max_completion_tokens: c.most } : { max_tokens: c.most }),
          ...(streamed
            ? {
                stream: true,
                ...(c.key === "mistral" ? {} : { stream_options: { include_usage: true } }),
              }
            : {}),
          messages,
        }),
        signal: aiLimit(r.stop),
      });
      if (!res.ok) throw new Error(`AI service said ${res.status}`);
      type Used = { prompt_tokens?: number; completion_tokens?: number; cost?: number };
      let text = "";
      let used: Used = {};
      if (streamed) {
        await readEvents(res, (d) => {
          const e = d as {
            choices?: { delta?: { content?: string } }[];
            usage?: Used | null;
            error?: { message?: string };
          };
          if (e.error !== undefined) throw new Error(`AI service said ${e.error.message ?? ""}`);
          text += e.choices?.[0]?.delta?.content ?? "";
          if (e.usage !== undefined && e.usage !== null) used = e.usage;
        });
      } else {
        const data = (await res.json()) as {
          choices?: { message?: { content?: string } }[];
          usage?: Used;
        };
        text = data.choices?.[0]?.message?.content ?? "";
        used = data.usage ?? {};
      }
      const read = used.prompt_tokens ?? piecesIn(JSON.stringify(messages));
      const wrote = used.completion_tokens ?? piecesIn(text);
      const cost = used.cost ?? (read * c.price.in + wrote * c.price.out) / 1e6;
      return { text, cost, written: wrote };
    },
  };
}

// The stand-in for a person's own key on the test rig: answers like the copy's stand-in with
// "(own key)" in front, costs a cent a reply so limits can be tested. A key with "nolimit" in it
// has no limit at OpenRouter, one with "broken" in it doesn't work.
function standInOwn(c: KeyCompany, key: string): OwnAi {
  const plain = standInAdapters().ai;
  return {
    ai: {
      async reply(r: AiRequest): Promise<AiReply> {
        const got = await plain.reply(r);
        return { ...got, text: `(own key) ${got.text}`, cost: 0.01 };
      },
    },
    check: () =>
      Promise.resolve({
        works: !key.includes("broken"),
        known: c.way === "router",
        limit: key.includes("nolimit") || c.way !== "router" ? null : 10,
        used: 0,
        models: c.way === "router" ? [] : ["stand-in-big", "stand-in-small"],
      }),
  };
}

// The AI reached with a person's own key from one of the companies above (null for any other).
// model: the one they picked; for OpenRouter "" means this copy's own two models.
export function ownAiFor(
  company: string,
  key: string,
  model: string,
  testRig: boolean,
): OwnAi | null {
  const c = keyCompany(company);
  if (c === null) return null;
  if (testRig) return standInOwn(c, key);
  const ai =
    c.way === "router"
      ? routerAi(key, model || ROUTER_MODEL, model !== "")
      : c.way === "claude"
        ? claudeAi(key, model || AI_MODEL, c.price)
        : commonAi(c, key, model);
  return { ai, check: () => checkKey(c, key) };
}

// needpedia.org's outside AI helper (its greeter). A copy uses its own helper unless a
// setting names an outside one.
export const OLD_SITE_CHATBOT = "https://needpedia-greeter-production.vercel.app/";

// The outside service for maps (Geomaxing posts). The map library is Leaflet 1.7.1, the same
// files the old site loads, each with its published checksum so a changed file is refused. The
// map pictures come from OpenStreetMap, which needs no key (the old site paid Mapbox for them).
// Checksums are split in pieces only to keep lines short and plain.
export const MAPS = {
  library: "https://unpkg.com/leaflet@1.7.1/dist/leaflet.js",
  libraryCheck:
    "sha512-XQoYMqMTK8LvdxXYG3nZ448hO" +
    "EQiglfqkJs1NOQV44cWnUrBc8PkAOcXy" +
    "20w0vlaXaVUearIOBhiXZ5V3ynxwA==",
  look: "https://unpkg.com/leaflet@1.7.1/dist/leaflet.css",
  lookCheck:
    "sha512-xodZBNTC5n17Xt2atTPuE1Hxj" +
    "VMSvLVW9ocqUKLsCC5CXdbqCmblAshOM" +
    "AS6/keqq/sMZMZ19scR4PsZChSR7A==",
  tiles: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  // OpenStreetMap's free place lookup, which names a place picked on a task's map.
  lookup: "https://nominatim.openstreetmap.org/reverse",
  credit:
    'Map data &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
};

// ---- Text messages: a one-time code to a phone, checked when the person types it in ----

// Sends a code by text and checks the code typed in. ready is false on a copy with no key.
export interface Texts {
  ready: boolean;
  start(phone: string): Promise<boolean>;
  check(phone: string, code: string): Promise<boolean>;
}

export type TextMessage = { to: string; text: string };

// A phone number in the world-wide form (+ then the country code and number), or null.
// Ten digits, or eleven starting with 1, are taken as a United States or Canada number.
export function phoneNumber(typed: string): string | null {
  const plus = typed.trim().startsWith("+");
  const digits = typed.replace(/[^0-9]/g, "");
  if (!plus && digits.length === 10) return `+1${digits}`;
  if (!plus && digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (plus && digits.length >= 8 && digits.length <= 15 && !digits.startsWith("0"))
    return `+${digits}`;
  return null;
}

// The last line lets phones fill the code in by themselves, but only on this copy's own site.
export function codeText(code: string, site: string): string {
  const host = site.replace(/^[a-z]+:\/\//, "").replace(/[:/].*$/, "");
  return `Your Needpedia code is ${code}\n\n@${host} #${code}`;
}

// Codes go out through Twilio Verify. The key is the account ID, the secret and the Verify
// service ID joined by colons, and optionally a fourth part: the ID of a message template.
const TEXT_ADDRESS = "https://verify.twilio.com/v2/Services/";

export function twilioTexts(key: string): Texts {
  const [account = "", secret = "", service = "", template = ""] = key.split(":");
  const auth = "Basic " + Buffer.from(`${account}:${secret}`).toString("base64");
  const ask = async (path: string, form: Record<string, string>) =>
    fetch(`${TEXT_ADDRESS}${service}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", authorization: auth },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(30000),
    });
  return {
    ready: true,
    async start(phone: string): Promise<boolean> {
      // The name the text says it comes from: "Your Needpedia verification code is: 123456".
      const form: Record<string, string> = {
        To: phone,
        Channel: "sms",
        CustomFriendlyName: "Needpedia",
      };
      if (template !== "") form["TemplateSid"] = template;
      const res = await ask("Verifications", form);
      if (!res.ok)
        console.log(`Text service said ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return res.ok;
    },
    async check(phone: string, code: string): Promise<boolean> {
      const res = await ask("VerificationCheck", { To: phone, Code: code });
      if (!res.ok) return false;
      const answer = (await res.json()) as { status?: string };
      return answer.status === "approved";
    },
  };
}

// The test rig's texting: makes its own six-digit code and keeps each text it would send.
export function standInTexts(site: string): { texts: Texts; sent: TextMessage[] } {
  const sent: TextMessage[] = [];
  const codes = new Map<string, string>();
  const texts: Texts = {
    ready: true,
    start(phone: string): Promise<boolean> {
      const code = String(100000 + Math.floor(Math.random() * 900000));
      codes.set(phone, code);
      sent.push({ to: phone, text: codeText(code, site) });
      return Promise.resolve(true);
    },
    check(phone: string, code: string): Promise<boolean> {
      const ok = codes.get(phone) === code;
      if (ok) codes.delete(phone);
      return Promise.resolve(ok);
    },
  };
  return { texts, sent };
}

// The real texting service when a key is set, the stand-in on the test rig, else none.
export function textsFor(key: string, testRig: boolean, site: string) {
  if (key.split(":").length >= 3) return { texts: twilioTexts(key), sent: [] as TextMessage[] };
  if (testRig) return standInTexts(site);
  const none: Texts = {
    ready: false,
    start: () => Promise.resolve(false),
    check: () => Promise.resolve(false),
  };
  return { texts: none, sent: [] as TextMessage[] };
}

// The words of the old site's About Us, Terms, Privacy and Careers pages (they link outside).
export { pagesFor, privateAddress, type PageRead, type PageReader } from "./pages.ts";
export { ABOUT_TEXT, CAREERS_TEXT, PRIVACY_TEXT, TERMS_TEXT } from "./site-texts.ts";

// The front page's video: shown in a frame from YouTube, as on the old site, which played its
// newest Home Video or, with none, this one.
export const HOME_VIDEO = {
  embed: "https://www.youtube.com/embed/",
  fallback: "ac3c5nIkrsc?start=5",
};

// The original Needpedia (Rails), at its address since NP Light took over needpedia.org on
// 14 Dec 2026. It cannot federate by itself; the bridge room shows its public posts here.
export const OLD_SITE = "https://o.needpedia.org";

// People's own spaces (LNP37): pages and files a person's BCB writes for them, served at a
// separate address (u. in front of this copy's own) so a page there can never reach anyone's
// Needpedia sign-in. For needpedia.org that's u.needpedia.org.
export const SPACE_PREFIX = "u.";

export function spaceAddress(home: string): string {
  const url = new URL(home);
  url.hostname = SPACE_PREFIX + url.hostname;
  return url.origin;
}

// People's own servers (LNP42): the address and login checks rooms show before saving.
export { hostOk, loginOk } from "./servers.ts";
// Taking tricks aimed at AIs out of text they read from outside (LNP44c).
export { INJECTION_NOTE, safeForAi, withoutInjections } from "./injection.ts";

// Donating to Needpedia (LNP42f): PayPal (cards, debit and Apple Pay too) and the fiscal
// sponsor's tax-deductible 501(c)(3) page. Tony gave both. Patreon too (LNP43).
export const DONATE_LINKS = {
  paypal: "https://www.paypal.com/ncp/payment/JZ8MML7U3PVNN",
  taxfree: "https://powr.io/checkout_screen?unique_label=c180d20e_1753127961",
  patreon: "https://www.patreon.com/cw/Needpedia",
} as const;

// Posting a post on social media too (LNP47); the details are in social.ts.
export {
  LIMITS,
  MOST_PICTURES,
  PLATFORM_NAMES,
  PLATFORMS,
  piecesFor,
  postAddress,
  shortPiece,
  type Picture,
  type Place,
  type Platform,
} from "./social.ts";
