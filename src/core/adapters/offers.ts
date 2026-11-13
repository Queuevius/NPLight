// Adapters for outside services, each with a stand-in for tests.
// Wave 0: shapes and stand-ins only. Real services come in later waves.
// The stand-ins never use the network.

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

export interface AiService {
  reply(r: AiRequest): Promise<{ text: string; cost: number }>;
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
    reply(r: AiRequest): Promise<{ text: string; cost: number }> {
      aiRequests.push({
        system: r.system,
        messages: r.messages.map((m) => ({ role: m.role, text: m.text })),
      });
      const lastUser = r.messages.reduce<string | undefined>((prev, m) => {
        if (m.role === "user") return m.text;
        return prev;
      }, undefined);
      return Promise.resolve({
        text: "Stand-in reply to: " + (lastUser ?? ""),
        cost: 0,
      });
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
