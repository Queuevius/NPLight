// Sign-in for the protected core: who someone is, and how the server knows (rule 2).
// Tokens and device keys are stored only as SHA-256 hashes, never as written.
// Pages come later; rooms call these offers to build their forms.
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { Database } from "../db/offers.ts";
import { isEmailAddress } from "../adapters/offers.ts";
import { isId, newId } from "../ids/offers.ts";
import { isOldSiteHash, verifyOldSitePassword } from "./bcrypt.ts";

export const SESSION_COOKIE = "np_session";
export const DEVICE_COOKIE = "np_device";
export const KEEP_DAYS = 30;

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const BROWSER_CLOSE_MS = 24 * 60 * 60 * 1000;
// Password reset codes work for six hours, as on the old site.
const RESET_MS = 6 * 60 * 60 * 1000;
// As on the old site: five wrong passwords in a row lock an account for an hour.
export const MAX_TRIES = 5;
const LOCK_MS = 60 * 60 * 1000;
const DEVICE_KEEP_SECONDS = 400 * 24 * 60 * 60;
const SESSION_KEEP_SECONDS = 30 * 24 * 60 * 60;
const RENEW_AFTER_MS = 60 * 60 * 1000;
// A device kept signed in: its session lasts ten years. Browsers keep a cookie at most 400
// days, so its cookie lasts 399 and is sent again whenever the session is renewed.
const KEPT_MS = 10 * 365 * 24 * 60 * 60 * 1000;
const KEPT_COOKIE_SECONDS = 399 * 24 * 60 * 60;

export type Who = { personId: string; sessionId: string; deviceId: string };

export type Device = {
  id: string;
  name: string;
  current: boolean;
  lastSeenAt: Date;
  keep: boolean;
};

export type AuthOptions = { secure: boolean; now?: () => Date };

// The signed-in person for this request is held by the request object only (rule 2),
// so no field, header or query value can ever make someone signed in.
const signedIn = new WeakMap<Request, Who>();

// The signed-in person for this request, or null. Only createAuth records this.
export function whoIs(c: Context): Who | null {
  return signedIn.get(c.req.raw) ?? null;
}

// Promisified scrypt, so password work can be awaited.
function scryptKey(password: string, salt: Buffer, length: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, length, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

// The SHA-256 hash of a token or key, as hex. Only hashes are ever stored.
function sha256Hex(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

// A fresh random key or token, as a web-safe string of 32 random bytes.
function freshSecret(): string {
  return randomBytes(32).toString("base64url");
}

// For rooms that email a one-time link of their own: a fresh code, and the hash to keep.
export function newSecret(): string {
  return freshSecret();
}
export function secretHash(code: string): string {
  return sha256Hex(code);
}

// Hashes a password with scrypt, a fresh 16-byte salt and a 64-byte key.
// The salt and key are kept together as hex, joined by a colon.
export async function hashPassword(password: string): Promise<string> {
  if (password.length > 1024) throw new Error("password too long");
  const salt = randomBytes(16);
  const key = await scryptKey(password, salt, 64);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

// True only when the password matches a stored hash. Junk stored text gives false.
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  // People copied from needpedia.org keep their old password until they first sign in here.
  if (isOldSiteHash(stored)) return verifyOldSitePassword(password, stored);
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const saltHex = parts[0] ?? "";
  const keyHex = parts[1] ?? "";
  if (!/^[0-9a-f]{32}$/.test(saltHex)) return false;
  if (!/^[0-9a-f]{128}$/.test(keyHex)) return false;
  let salt: Buffer;
  let known: Buffer;
  try {
    salt = Buffer.from(saltHex, "hex");
    known = Buffer.from(keyHex, "hex");
  } catch {
    return false;
  }
  let test: Buffer;
  try {
    test = await scryptKey(password, salt, 64);
  } catch {
    return false;
  }
  if (test.length !== known.length) return false;
  return timingSafeEqual(test, known);
}

// A friendly device name like "Chrome on Windows", built from the browser line.
export function deviceNameFrom(userAgent: string): string {
  let browser = "Browser";
  if (/Firefox/u.test(userAgent)) browser = "Firefox";
  else if (/Edg\//u.test(userAgent)) browser = "Edge";
  else if (/OPR\//u.test(userAgent)) browser = "Opera";
  else if (/Chrome/u.test(userAgent)) browser = "Chrome";
  else if (/Safari/u.test(userAgent)) browser = "Safari";
  let system = "unknown system";
  if (/Android/u.test(userAgent)) system = "Android";
  else if (/iPhone/u.test(userAgent)) system = "iPhone";
  else if (/iPad/u.test(userAgent)) system = "iPad";
  else if (/Windows/u.test(userAgent)) system = "Windows";
  else if (/Macintosh|Mac OS X/u.test(userAgent)) system = "Mac";
  else if (/Linux/u.test(userAgent)) system = "Linux";
  return `${browser} on ${system}`;
}

export type Auth = {
  middleware: MiddlewareHandler;
  addLogin(email: string, password: string): Promise<string | null>;
  signIn(c: Context, email: string, password: string): Promise<string | null>;
  // Signs in, or says why not. When this try locks the account, the unlock code to email comes
  // back too.
  tryPassword(c: Context, email: string, password: string): Promise<SignInTry>;
  // Didn't receive unlock instructions: a fresh unlock code for a locked account, or why not.
  startUnlock(email: string): Promise<{ email: string; code: string } | "not found" | "not locked">;
  // Opens a locked account with the emailed code. Gives back who, or null for a bad code.
  finishUnlock(code: string): Promise<string | null>;
  makeSignInCode(personId: string): Promise<string>;
  signInWithCode(c: Context, code: string): Promise<string | null>;
  signOut(c: Context): Promise<void>;
  devices(c: Context): Promise<Device[]>;
  nameDevice(c: Context, deviceId: string, name: string): Promise<boolean>;
  signOutDevice(c: Context, deviceId: string): Promise<boolean>;
  signOutOnClose(c: Context): Promise<boolean | null>;
  setSignOutOnClose(c: Context, on: boolean): Promise<boolean>;
  keepDevice(c: Context, deviceId: string, on: boolean): Promise<boolean>;
  deleteLogin(c: Context): Promise<string | null>;
  emailOf(c: Context): Promise<string | null>;
  hasPassword(c: Context): Promise<boolean>;
  changeEmail(c: Context, email: string, current: string): Promise<Change>;
  changePassword(c: Context, current: string, next: string): Promise<Change>;
  // Whether the signed-in person typed their own password (LNP42: before a risky step). False
  // for an account with no password.
  checkPassword(c: Context, password: string): Promise<boolean>;
  // True when an account already signs in with this email.
  emailTaken(email: string): Promise<boolean>;
  // The email address a person signs in with, or null.
  emailOfPerson(personId: string): Promise<string | null>;
  // Forgot your password: a one-time code for the account with this email, or null for none.
  startReset(email: string): Promise<{ personId: string; email: string; code: string } | null>;
  // Sets a new password with a reset code and signs in. Gives back who, or null for a bad code.
  finishReset(c: Context, code: string, next: string): Promise<string | null>;
  // A new email address, kept waiting until it is confirmed from its own inbox. Gives back
  // the code to send there, or why not ("done" with no code when the address is unchanged).
  startEmailChange(
    c: Context,
    email: string,
    current: string,
  ): Promise<{ said: Change; code?: string; email?: string }>;
  // Confirms a new email address. Gives back who, or null for a used-up or old code.
  finishEmailChange(code: string): Promise<string | null>;
};

// What a try at signing in came to.
export type SignInTry =
  | { personId: string }
  | { problem: "no match" | "last try" | "locked"; unlock?: { email: string; code: string } };

// What a Settings change came to: done, or why not.
export type Change = "done" | "wrong password" | "bad email" | "email taken" | "signed out";

// The password a copied person starts with: none they know. They sign in by email link.
const NO_PASSWORD = "imported:";

// Cleans an email once, so every caller treats addresses the same way.
function cleanEmail(email: string): string {
  return email.trim().toLowerCase();
}

// The shared cookie settings. Secure is on only when the site address is secure.
function cookieBase(options: AuthOptions) {
  return { path: "/", httpOnly: true, sameSite: "Lax" as const, secure: options.secure };
}

// Sends the session cookie. A browser-close session carries no end date.
function sendSession(
  c: Context,
  token: string,
  endsWithBrowser: boolean,
  options: AuthOptions,
  kept = false,
): void {
  const base = cookieBase(options);
  if (kept) {
    setCookie(c, SESSION_COOKIE, token, { ...base, maxAge: KEPT_COOKIE_SECONDS });
    return;
  }
  if (endsWithBrowser) {
    setCookie(c, SESSION_COOKIE, token, base);
    return;
  }
  setCookie(c, SESSION_COOKIE, token, { ...base, maxAge: SESSION_KEEP_SECONDS });
}

// Clears the session cookie, keeping the device cookie in place.
function clearSession(c: Context, options: AuthOptions): void {
  setCookie(c, SESSION_COOKIE, "", { ...cookieBase(options), maxAge: 0 });
}

// Clears the device cookie too, used when this device is signed out.
function clearDevice(c: Context, options: AuthOptions): void {
  setCookie(c, DEVICE_COOKIE, "", { ...cookieBase(options), maxAge: 0 });
}

// Sends the device cookie. It survives sign-out, so the device is remembered.
function sendDevice(c: Context, key: string, options: AuthOptions): void {
  setCookie(c, DEVICE_COOKIE, key, { ...cookieBase(options), maxAge: DEVICE_KEEP_SECONDS });
}

// The expiry of a new session, short when it ends with the browser.
function sessionEndsAt(now: Date, endsWithBrowser: boolean, kept = false): Date {
  if (kept) return new Date(now.getTime() + KEPT_MS);
  return new Date(now.getTime() + (endsWithBrowser ? BROWSER_CLOSE_MS : KEEP_MS));
}

export function createAuth(db: Database, options: AuthOptions): Auth {
  const now = options.now ?? ((): Date => new Date());
  // A stand-in hash of a random password, so an unknown email still does one
  // password check. It is started now, so the first check is not slower.
  const fakeStored: Promise<string> = hashPassword(freshSecret());

  // Reads this browser's device row for the person, making one when needed.
  const deviceFor = async (c: Context, personId: string, at: Date): Promise<string> => {
    const key = getCookie(c, DEVICE_COOKIE);
    if (key !== undefined && key !== "") {
      const rows = await db.sql<{ id: string }[]>`
        select id from auth_devices where person_id = ${personId} and key_hash = ${sha256Hex(key)}
      `;
      const found = rows[0];
      if (found !== undefined) return found.id;
    }
    const id = newId();
    const fresh = freshSecret();
    const name = deviceNameFrom(c.req.header("user-agent") ?? "");
    await db.sql`
      insert into auth_devices (id, person_id, key_hash, name, last_seen_at)
      values (${id}, ${personId}, ${sha256Hex(fresh)}, ${name}, ${at})
    `;
    sendDevice(c, fresh, options);
    return id;
  };

  const middleware: MiddlewareHandler = async (c, next) => {
    try {
      const token = getCookie(c, SESSION_COOKIE);
      if (token !== undefined && token !== "") {
        const rows = await db.sql<
          {
            id: string;
            person_id: string;
            device_id: string;
            ends_with_browser: boolean;
            renewed_at: Date;
            expires_at: Date;
            kept: boolean;
          }[]
        >`
          select s.id, s.person_id, s.device_id, s.ends_with_browser, s.renewed_at, s.expires_at,
            d.keep as kept
          from auth_sessions s join auth_devices d on d.id = s.device_id
          where s.token_hash = ${sha256Hex(token)}
        `;
        const row = rows[0];
        if (row !== undefined) {
          const at = now();
          if (row.expires_at.getTime() > at.getTime()) {
            signedIn.set(c.req.raw, {
              personId: row.person_id,
              sessionId: row.id,
              deviceId: row.device_id,
            });
            if (at.getTime() - row.renewed_at.getTime() >= RENEW_AFTER_MS) {
              const expires = sessionEndsAt(at, row.ends_with_browser, row.kept);
              await db.sql`
                update auth_sessions set renewed_at = ${at}, expires_at = ${expires}
                where id = ${row.id}
              `;
              await db.sql`
                update auth_devices set last_seen_at = ${at} where id = ${row.device_id}
              `;
              sendSession(c, token, row.ends_with_browser, options, row.kept);
            }
          }
        }
      }
    } catch {
      // A database problem signs nobody in, and the request carries on.
    }
    await next();
  };

  const addLogin = async (email: string, password: string): Promise<string | null> => {
    const clean = cleanEmail(email);
    if (!isEmailAddress(clean)) throw new Error("bad email address");
    if (password.length < 6 || password.length > 128) throw new Error("bad password length");
    const hash = await hashPassword(password);
    const id = newId();
    const rows = await db.sql<{ person_id: string }[]>`
      insert into auth_logins (person_id, email, password_hash)
      values (${id}, ${clean}, ${hash})
      on conflict (email) do nothing
      returning person_id
    `;
    const row = rows[0];
    return row === undefined ? null : row.person_id;
  };

  const tryPassword = async (c: Context, email: string, password: string): Promise<SignInTry> => {
    const clean = cleanEmail(email);
    type Row = {
      person_id: string;
      email: string;
      password_hash: string;
      sign_out_on_close: boolean;
      failed_attempts: number;
      locked: boolean;
    };
    const lockedSince = new Date(now().getTime() - LOCK_MS);
    const rows = isEmailAddress(clean)
      ? await db.sql<Row[]>`
          select person_id, email, password_hash, sign_out_on_close, failed_attempts,
            (locked_at is not null and locked_at > ${lockedSince}) as locked
          from auth_logins where email = ${clean}
        `
      : [];
    const login = rows[0];
    if (login === undefined) {
      // An unknown email still runs one password check, so both cases take the same time.
      await verifyPassword(password, await fakeStored);
      return { problem: "no match" };
    }
    const ok = await verifyPassword(password, login.password_hash);
    if (login.locked) return { problem: "locked" };
    if (!ok) {
      // An hour-old lock has run out, so the count starts again from this try.
      const [row] = await db.sql<{ failed_attempts: number }[]>`
        update auth_logins set
          failed_attempts = case when locked_at is null then failed_attempts + 1 else 1 end,
          locked_at = null, unlock_hash = null
        where person_id = ${login.person_id}
        returning failed_attempts
      `;
      const tries = row?.failed_attempts ?? 0;
      if (tries >= MAX_TRIES) {
        const code = freshSecret();
        await db.sql`
          update auth_logins set locked_at = ${now()}, unlock_hash = ${sha256Hex(code)}
          where person_id = ${login.person_id}
        `;
        return { problem: "locked", unlock: { email: login.email, code } };
      }
      return { problem: tries === MAX_TRIES - 1 ? "last try" : "no match" };
    }
    await db.sql`
      update auth_logins set failed_attempts = 0, locked_at = null, unlock_hash = null
      where person_id = ${login.person_id}
    `;
    if (isOldSiteHash(login.password_hash)) {
      // The old site's password worked: keep it, stored the way this site stores passwords.
      const fresh = await hashPassword(password);
      await db.sql`
        update auth_logins set password_hash = ${fresh}
        where person_id = ${login.person_id} and password_hash = ${login.password_hash}
      `;
    }
    // Two-step login will go here in a later wave.
    await startSession(c, login.person_id, login.sign_out_on_close);
    return { personId: login.person_id };
  };

  const signIn = async (c: Context, email: string, password: string): Promise<string | null> => {
    const result = await tryPassword(c, email, password);
    return "personId" in result ? result.personId : null;
  };

  const startUnlock = async (email: string) => {
    const clean = cleanEmail(email);
    const rows = isEmailAddress(clean)
      ? await db.sql<{ person_id: string; locked: boolean }[]>`
          select person_id, (locked_at is not null and locked_at > ${new Date(now().getTime() - LOCK_MS)}) as locked
          from auth_logins where email = ${clean}
        `
      : [];
    const login = rows[0];
    if (login === undefined) return "not found" as const;
    if (!login.locked) return "not locked" as const;
    const code = freshSecret();
    await db.sql`update auth_logins set unlock_hash = ${sha256Hex(code)} where person_id = ${login.person_id}`;
    return { email: clean, code };
  };

  const finishUnlock = async (code: string): Promise<string | null> => {
    if (code === "") return null;
    const rows = await db.sql<{ person_id: string }[]>`
      update auth_logins set failed_attempts = 0, locked_at = null, unlock_hash = null
      where unlock_hash = ${sha256Hex(code)}
      returning person_id
    `;
    return rows[0]?.person_id ?? null;
  };

  // Starts a session for a person on this browser, after their identity is proven.
  const startSession = async (c: Context, personId: string, endsWithBrowser: boolean) => {
    const at = now();
    const deviceId = await deviceFor(c, personId, at);
    const keeps = await db.sql<
      { keep: boolean }[]
    >`select keep from auth_devices where id = ${deviceId}`;
    const kept = keeps[0]?.keep === true;
    if (kept) endsWithBrowser = false;
    const token = freshSecret();
    const sessionId = newId();
    const expires = sessionEndsAt(at, endsWithBrowser, kept);
    await db.sql`
      insert into auth_sessions
        (id, token_hash, person_id, device_id, ends_with_browser, renewed_at, expires_at)
      values
        (${sessionId}, ${sha256Hex(token)}, ${personId}, ${deviceId}, ${endsWithBrowser}, ${at}, ${expires})
    `;
    sendSession(c, token, endsWithBrowser, options, kept);
    signedIn.set(c.req.raw, { personId, sessionId, deviceId });
  };

  // Makes a one-time sign-in link code for a person. Only the code's hash is stored.
  const makeSignInCode = async (personId: string): Promise<string> => {
    const code = freshSecret();
    await db.sql`
      insert into auth_link_codes (code_hash, person_id) values (${sha256Hex(code)}, ${personId})
    `;
    return code;
  };

  // Signs in with a one-time link code, which then stops working. Codes last one day.
  const signInWithCode = async (c: Context, code: string): Promise<string | null> => {
    const at = now();
    const rows = await db.sql<{ person_id: string }[]>`
      delete from auth_link_codes
      where code_hash = ${sha256Hex(code)} and made_at > ${new Date(at.getTime() - BROWSER_CLOSE_MS)}
      returning person_id
    `;
    const row = rows[0];
    if (row === undefined) return null;
    await startSession(c, row.person_id, false);
    return row.person_id;
  };

  const signOut = async (c: Context): Promise<void> => {
    const who = whoIs(c);
    if (who === null) return;
    await db.sql`delete from auth_sessions where id = ${who.sessionId}`;
    clearSession(c, options);
    signedIn.delete(c.req.raw);
  };

  const devices = async (c: Context): Promise<Device[]> => {
    const who = whoIs(c);
    if (who === null) return [];
    const at = now();
    const rows = await db.sql<{ id: string; name: string; last_seen_at: Date; keep: boolean }[]>`
      select d.id as id, d.name as name, d.last_seen_at as last_seen_at, d.keep as keep
      from auth_devices d
      where d.person_id = ${who.personId}
        and exists (
          select 1 from auth_sessions s
          where s.device_id = d.id and s.expires_at > ${at}
        )
      order by d.last_seen_at desc
    `;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      current: row.id === who.deviceId,
      lastSeenAt: row.last_seen_at,
      keep: row.keep,
    }));
  };

  const nameDevice = async (c: Context, deviceId: string, name: string): Promise<boolean> => {
    const who = whoIs(c);
    if (who === null) return false;
    const clean = name.trim();
    if (clean.length < 1 || clean.length > 60) return false;
    if (clean.includes("\n") || clean.includes("\r") || clean.includes("\t")) return false;
    const result = await db.sql`
      update auth_devices set name = ${clean}
      where id = ${deviceId} and person_id = ${who.personId}
    `;
    return result.count > 0;
  };

  const signOutDevice = async (c: Context, deviceId: string): Promise<boolean> => {
    const who = whoIs(c);
    if (who === null) return false;
    const owned = await db.sql<{ id: string }[]>`
      select id from auth_devices where id = ${deviceId} and person_id = ${who.personId}
    `;
    if (owned[0] === undefined) return false;
    await db.sql`delete from auth_sessions where device_id = ${deviceId}`;
    if (deviceId === who.deviceId) {
      clearSession(c, options);
      clearDevice(c, options);
      signedIn.delete(c.req.raw);
    }
    return true;
  };

  const signOutOnClose = async (c: Context): Promise<boolean | null> => {
    const who = whoIs(c);
    if (who === null) return null;
    const rows = await db.sql<{ sign_out_on_close: boolean }[]>`
      select sign_out_on_close from auth_logins where person_id = ${who.personId}
    `;
    const row = rows[0];
    return row === undefined ? null : row.sign_out_on_close;
  };

  const setSignOutOnClose = async (c: Context, on: boolean): Promise<boolean> => {
    const who = whoIs(c);
    if (who === null) return false;
    const at = now();
    await db.sql`
      update auth_logins set sign_out_on_close = ${on} where person_id = ${who.personId}
    `;
    const expires = sessionEndsAt(at, on);
    await db.sql`
      update auth_sessions set ends_with_browser = ${on}, renewed_at = ${at}, expires_at = ${expires}
      where person_id = ${who.personId}
        and device_id in (select id from auth_devices where person_id = ${who.personId} and not keep)
    `;
    const here = await db.sql<
      { keep: boolean }[]
    >`select keep from auth_devices where id = ${who.deviceId}`;
    const keptHere = here[0]?.keep === true;
    const token = freshSecret();
    await db.sql`
      update auth_sessions set token_hash = ${sha256Hex(token)} where id = ${who.sessionId}
    `;
    sendSession(c, token, on && !keptHere, options, keptHere);
    // This device gets a fresh key too, and its cookie again in the new form.
    const key = freshSecret();
    await db.sql`
      update auth_devices set key_hash = ${sha256Hex(key)} where id = ${who.deviceId}
    `;
    sendDevice(c, key, options);
    return true;
  };

  // Keeps one of your devices signed in (its sessions run ten years and outlast closing the
  // browser), or stops keeping it, when it goes back to your usual choice.
  const keepDevice = async (c: Context, deviceId: string, on: boolean): Promise<boolean> => {
    const who = whoIs(c);
    if (who === null) return false;
    const owned = await db.sql<{ id: string }[]>`
      update auth_devices set keep = ${on} where id = ${deviceId} and person_id = ${who.personId}
      returning id
    `;
    if (owned[0] === undefined) return false;
    const logins = await db.sql<{ sign_out_on_close: boolean }[]>`
      select sign_out_on_close from auth_logins where person_id = ${who.personId}
    `;
    const closes = !on && logins[0]?.sign_out_on_close === true;
    const at = now();
    await db.sql`
      update auth_sessions
      set ends_with_browser = ${closes}, renewed_at = ${at}, expires_at = ${sessionEndsAt(at, closes, on)}
      where device_id = ${deviceId}
    `;
    if (deviceId === who.deviceId) {
      const token = freshSecret();
      await db.sql`update auth_sessions set token_hash = ${sha256Hex(token)} where id = ${who.sessionId}`;
      sendSession(c, token, closes, options, on);
    }
    return true;
  };

  // Delete account: removes the signed-in person's email, password, devices and sessions,
  // and signs them out here. Returns who it was, or null when nobody is signed in.
  const deleteLogin = async (c: Context): Promise<string | null> => {
    const who = whoIs(c);
    if (who === null) return null;
    await db.sql`delete from auth_sessions where person_id = ${who.personId}`;
    await db.sql`delete from auth_devices where person_id = ${who.personId}`;
    await db.sql`delete from auth_link_codes where person_id = ${who.personId}`;
    await db.sql`delete from auth_logins where person_id = ${who.personId}`;
    clearSession(c, options);
    clearDevice(c, options);
    signedIn.delete(c.req.raw);
    return who.personId;
  };

  // The signed-in person's login row, or null.
  const loginOf = async (c: Context) => {
    const who = whoIs(c);
    if (who === null) return null;
    const rows = await db.sql<{ person_id: string; email: string; password_hash: string }[]>`
      select person_id, email, password_hash from auth_logins where person_id = ${who.personId}
    `;
    return rows[0] ?? null;
  };

  // Settings: the current password proves it is you. Someone copied over from the old site
  // has none yet (they came in by an email link), so for them there is nothing to check.
  const proven = async (stored: string, current: string): Promise<boolean> =>
    stored.startsWith(NO_PASSWORD) ? true : verifyPassword(current, stored);

  const emailOf = async (c: Context): Promise<string | null> => (await loginOf(c))?.email ?? null;

  const hasPassword = async (c: Context): Promise<boolean> => {
    const login = await loginOf(c);
    return login !== null && !login.password_hash.startsWith(NO_PASSWORD);
  };

  const changeEmail = async (c: Context, email: string, current: string): Promise<Change> => {
    const login = await loginOf(c);
    if (login === null) return "signed out";
    if (!(await proven(login.password_hash, current))) return "wrong password";
    const clean = cleanEmail(email);
    if (!isEmailAddress(clean)) return "bad email";
    if (clean === login.email) return "done";
    const rows = await db.sql<{ person_id: string }[]>`
      update auth_logins set email = ${clean}
      where person_id = ${login.person_id}
        and not exists (select 1 from auth_logins o where o.email = ${clean})
      returning person_id
    `;
    return rows[0] === undefined ? "email taken" : "done";
  };

  const changePassword = async (c: Context, current: string, next: string): Promise<Change> => {
    const login = await loginOf(c);
    if (login === null) return "signed out";
    if (!(await proven(login.password_hash, current))) return "wrong password";
    const hash = await hashPassword(next);
    await db.sql`update auth_logins set password_hash = ${hash} where person_id = ${login.person_id}`;
    return "done";
  };

  const checkPassword = async (c: Context, password: string): Promise<boolean> => {
    const login = await loginOf(c);
    if (login === null || password === "" || login.password_hash.startsWith(NO_PASSWORD))
      return false;
    return verifyPassword(password, login.password_hash);
  };

  const emailOfPerson = async (personId: string): Promise<string | null> => {
    const rows = await db.sql<{ email: string }[]>`
      select email from auth_logins where person_id = ${personId}
    `;
    return rows[0]?.email ?? null;
  };

  const startReset = async (email: string) => {
    const clean = cleanEmail(email);
    if (!isEmailAddress(clean)) return null;
    const rows = await db.sql<{ person_id: string }[]>`
      select person_id from auth_logins where email = ${clean}
    `;
    const personId = rows[0]?.person_id;
    if (personId === undefined) return null;
    const code = freshSecret();
    await db.sql`
      insert into auth_reset_codes (code_hash, person_id) values (${sha256Hex(code)}, ${personId})
    `;
    return { personId, email: clean, code };
  };

  const finishReset = async (c: Context, code: string, next: string): Promise<string | null> => {
    if (next.length < 6 || next.length > 128) return null;
    const rows = await db.sql<{ person_id: string }[]>`
      delete from auth_reset_codes
      where code_hash = ${sha256Hex(code)} and made_at > ${new Date(now().getTime() - RESET_MS)}
      returning person_id
    `;
    const personId = rows[0]?.person_id;
    if (personId === undefined) return null;
    const hash = await hashPassword(next);
    await db.sql`
      update auth_logins set password_hash = ${hash}, failed_attempts = 0, locked_at = null,
        unlock_hash = null
      where person_id = ${personId}
    `;
    await db.sql`delete from auth_reset_codes where person_id = ${personId}`;
    await startSession(c, personId, false);
    return personId;
  };

  const startEmailChange = async (c: Context, email: string, current: string) => {
    const login = await loginOf(c);
    if (login === null) return { said: "signed out" as Change };
    if (!(await proven(login.password_hash, current))) return { said: "wrong password" as Change };
    const clean = cleanEmail(email);
    if (!isEmailAddress(clean)) return { said: "bad email" as Change };
    if (clean === login.email) return { said: "done" as Change };
    const taken = await db.sql`select 1 from auth_logins where email = ${clean}`;
    if (taken.length > 0) return { said: "email taken" as Change };
    const code = freshSecret();
    await db.sql`delete from auth_email_changes where person_id = ${login.person_id}`;
    await db.sql`
      insert into auth_email_changes (code_hash, person_id, email)
      values (${sha256Hex(code)}, ${login.person_id}, ${clean})
    `;
    return { said: "done" as Change, code, email: clean };
  };

  const finishEmailChange = async (code: string): Promise<string | null> => {
    const rows = await db.sql<{ person_id: string; email: string }[]>`
      delete from auth_email_changes
      where code_hash = ${sha256Hex(code)} and made_at > ${new Date(now().getTime() - BROWSER_CLOSE_MS)}
      returning person_id, email
    `;
    const row = rows[0];
    if (row === undefined) return null;
    const done = await db.sql<{ person_id: string }[]>`
      update auth_logins set email = ${row.email}
      where person_id = ${row.person_id}
        and not exists (select 1 from auth_logins o where o.email = ${row.email})
      returning person_id
    `;
    return done[0]?.person_id ?? null;
  };

  const emailTaken = async (email: string): Promise<boolean> => {
    const rows = await db.sql`select 1 from auth_logins where email = ${cleanEmail(email)}`;
    return rows.length > 0;
  };

  return {
    emailTaken,
    tryPassword,
    startUnlock,
    finishUnlock,
    emailOfPerson,
    startReset,
    finishReset,
    startEmailChange,
    finishEmailChange,
    emailOf,
    hasPassword,
    changeEmail,
    changePassword,
    checkPassword,
    keepDevice,
    deleteLogin,
    middleware,
    addLogin,
    signIn,
    makeSignInCode,
    signInWithCode,
    signOut,
    devices,
    nameDevice,
    signOutDevice,
    signOutOnClose,
    setSignOutOnClose,
  };
}

// An ID that stays with a visitor who is not signed in, kept in their browser for a year. The
// outside AI helper knows visitors by it, as the old site's guest token. It signs in nobody.
export const VISITOR_COOKIE = "np_visitor";
// Made once per visit, so every part of one page uses the same new ID.
const madeFor = new WeakMap<Request, string>();
export function visitorId(c: Context): string {
  const kept = getCookie(c, VISITOR_COOKIE) ?? "";
  if (isId(kept)) return kept;
  const already = madeFor.get(c.req.raw);
  if (already !== undefined) return already;
  const made = newId();
  madeFor.set(c.req.raw, made);
  const keep = { path: "/", httpOnly: true, sameSite: "Lax" as const, maxAge: 31536000 };
  setCookie(c, VISITOR_COOKIE, made, keep);
  return made;
}
