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

export type AiMessage = { role: "user" | "assistant"; text: string };

export type AiRequest = { system: string; messages: AiMessage[] };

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
      aiRequests.push({
        system: r.system,
        messages: r.messages.map((m) => ({ role: m.role, text: m.text })),
      });
      const lastUser = r.messages.reduce<string | undefined>((prev, m) => {
        if (m.role === "user") return m.text;
        return prev;
      }, undefined);
      const text = "Stand-in reply to: " + (lastUser ?? "");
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

export function claudeAi(key: string): AiService {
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
          model: AI_MODEL,
          max_tokens: 8000,
          system: r.system,
          messages: r.messages.map((m) => ({ role: m.role, content: m.text })),
        }),
        signal: AbortSignal.timeout(120000),
      });
      if (!res.ok) throw new Error(`AI service said ${res.status}`);
      const data = (await res.json()) as {
        content?: { type: string; text?: string }[];
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      const text = (data.content ?? []).map((c) => c.text ?? "").join("");
      const used = data.usage ?? {};
      const cost =
        ((used.input_tokens ?? 0) * AI_PRICE_IN + (used.output_tokens ?? 0) * AI_PRICE_OUT) / 1e6;
      return { text, cost, written: used.output_tokens ?? 0 };
    },
  };
}

// Any AI model reached through OpenRouter with this copy's OpenRouter key (it starts sk-or-).
// OpenRouter says what each reply cost, so no prices are kept here.
const ROUTER_ADDRESS = "https://openrouter.ai/api/v1/chat/completions";
export const ROUTER_MODEL = "anthropic/claude-haiku-5.5";

export function routerAi(key: string, model: string): AiService {
  return {
    async reply(r: AiRequest): Promise<AiReply> {
      const res = await fetch(ROUTER_ADDRESS, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${key}`,
          "x-title": "Needpedia",
        },
        body: JSON.stringify({
          model,
          max_tokens: 4000,
          usage: { include: true },
          messages: [
            { role: "system", content: r.system },
            ...r.messages.map((m) => ({ role: m.role, content: m.text })),
          ],
        }),
        signal: AbortSignal.timeout(120000),
      });
      if (!res.ok) throw new Error(`AI service said ${res.status}`);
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
