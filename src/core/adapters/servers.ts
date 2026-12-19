// Running a command on a person's own server (LNP42). Tony (LNP41) picked: "BCB runs commands on
// their server over SSH (a remote login), with a Run button". Needpedia makes a key pair for each
// server; the person adds its public line to their server. Nothing here decides to run anything:
// the assistants room calls run only after the person presses Run.
// Written on Node's own encryption, so no package or program has to be added to the server. It
// speaks what nearly every server offers: the modern key exchange, the two common host key kinds
// and AES. Never the server's own machine or a private network (like the page reader), and every
// run ends after its time is up. The stand-in for tests never uses the network.
import { lookup } from "node:dns/promises";
import { connect, isIP, type Socket } from "node:net";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  randomBytes,
  sign,
  timingSafeEqual,
  verify,
  type KeyObject,
} from "node:crypto";
import { privateAddress } from "./pages.ts";

// Where to run: the address, the login, the private key Needpedia made, and the server's own key
// seen the first time (empty until then; a different one later means something is wrong).
export type ServerTarget = {
  host: string;
  port: number;
  login: string;
  privateKey: string;
  hostKey: string;
};

// What came back: the exit code (null when it was stopped), all it printed (cut is true when it
// printed too much and the rest was dropped), and the server's own key.
export type ServerRun =
  | { ok: true; exit: number | null; out: string; cut: boolean; hostKey: string }
  | { ok: false; why: string };

export type ServerKey = { privateKey: string; publicLine: string };

export interface Servers {
  // A new key pair: the private half is kept by Needpedia, the public line goes on the server.
  newKey(label: string): ServerKey;
  run(target: ServerTarget, command: string, seconds: number): Promise<ServerRun>;
}

export const HOST_CHANGED =
  "the server's own key changed since the first time (a new server, or someone in between)";
const MOST_OUT = 200 * 1024;
const MOST_PACKET = 512 * 1024;
const WINDOW = 4 * 1024 * 1024;

export function hostOk(host: string): boolean {
  return (
    isIP(host) !== 0 || /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9-]+)*$/i.test(host)
  );
}

export function loginOk(login: string): boolean {
  return /^[a-z_][a-z0-9_.-]{0,31}$/i.test(login);
}

function newKeyPair(label: string): ServerKey {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const raw = Buffer.from(String(publicKey.export({ format: "jwk" }).x ?? ""), "base64url");
  const blob = Buffer.concat([str("ssh-ed25519"), str(raw)]);
  const note = label.replace(/[^a-z0-9_.@-]/gi, "-").slice(0, 60) || "needpedia";
  return {
    privateKey: String(privateKey.export({ format: "pem", type: "pkcs8" })),
    publicLine: `ssh-ed25519 ${blob.toString("base64")} ${note}`,
  };
}

// The pieces every message is made of.
function u32(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}
function str(x: Buffer | string): Buffer {
  const b = typeof x === "string" ? Buffer.from(x) : x;
  return Buffer.concat([u32(b.length), b]);
}
function mpint(raw: Buffer): Buffer {
  let i = 0;
  while (i < raw.length && raw[i] === 0) i++;
  let b = raw.subarray(i);
  if (b.length > 0 && ((b[0] ?? 0) & 0x80) !== 0) b = Buffer.concat([Buffer.from([0]), b]);
  return str(b);
}
function sha256(...parts: Buffer[]): Buffer {
  const h = createHash("sha256");
  for (const p of parts) h.update(p);
  return h.digest();
}

class Reader {
  at = 0;
  private b: Buffer;
  constructor(b: Buffer) {
    this.b = b;
  }
  byte(): number {
    if (this.at >= this.b.length) throw new Error("a message from the server was cut short");
    return this.b[this.at++] ?? 0;
  }
  u32(): number {
    if (this.at + 4 > this.b.length) throw new Error("a message from the server was cut short");
    const n = this.b.readUInt32BE(this.at);
    this.at += 4;
    return n;
  }
  bytes(): Buffer {
    const n = this.u32();
    if (this.at + n > this.b.length) throw new Error("a message from the server was cut short");
    const out = this.b.subarray(this.at, this.at + n);
    this.at += n;
    return out;
  }
  text(): string {
    return this.bytes().toString("utf8");
  }
  list(): string[] {
    return this.text().split(",");
  }
}

// What we ask for, best first. Message numbers follow the remote login standard.
const KEX = ["curve25519-sha256", "curve25519-sha256@libssh.org"];
const HOST_KEYS = ["ssh-ed25519", "rsa-sha2-512", "rsa-sha2-256"];
const CIPHERS = ["aes256-gcm@openssh.com", "aes128-gcm@openssh.com", "aes256-ctr", "aes128-ctr"];
const MACS = ["hmac-sha2-256-etm@openssh.com"];
const M = {
  disconnect: 1,
  ignore: 2,
  unimplemented: 3,
  debug: 4,
  serviceRequest: 5,
  serviceAccept: 6,
  extInfo: 7,
  kexInit: 20,
  newKeys: 21,
  ecdhInit: 30,
  ecdhReply: 31,
  authRequest: 50,
  authFailure: 51,
  authSuccess: 52,
  authBanner: 53,
  globalRequest: 80,
  requestFailure: 82,
  open: 90,
  openOk: 91,
  openFailed: 92,
  windowAdjust: 93,
  data: 94,
  extData: 95,
  eof: 96,
  close: 97,
  request: 98,
  success: 99,
  failure: 100,
} as const;

type Way = {
  gcm: boolean;
  key: Buffer;
  iv: Buffer;
  mac: Buffer;
  stream: ReturnType<typeof createCipheriv> | ReturnType<typeof createDecipheriv> | null;
};

function pick(ours: string[], theirs: string[], what: string): string {
  const found = ours.find((a) => theirs.includes(a));
  if (found === undefined) throw new Error(`the server doesn't offer ${what} Needpedia can use`);
  return found;
}

function bump(iv: Buffer): void {
  const n = iv.readBigUInt64BE(4) + 1n;
  iv.writeBigUInt64BE(n & 0xffffffffffffffffn, 4);
}

// One connection: reads and writes whole messages, encrypted once keys are set.
class Wire {
  private got: Buffer = Buffer.alloc(0);
  private wake: (() => void) | null = null;
  private failed: Error | null = null;
  private sendSeq = 0;
  private readSeq = 0;
  private out: Way | null = null;
  private inn: Way | null = null;
  private sock: Socket;
  constructor(sock: Socket) {
    this.sock = sock;
    sock.on("data", (d: Buffer) => {
      this.got = this.got.length === 0 ? d : Buffer.concat([this.got, d]);
      this.wake?.();
    });
    sock.on("error", (e) => this.fail(e));
    sock.on("close", () => this.fail(new Error("the server closed the connection")));
  }
  fail(e: Error): void {
    this.failed ??= e;
    this.wake?.();
  }
  private async more(): Promise<void> {
    if (this.failed !== null) throw this.failed;
    await new Promise<void>((res) => (this.wake = res));
    this.wake = null;
    if (this.failed !== null && this.got.length === 0) throw this.failed;
  }
  async line(): Promise<string> {
    for (;;) {
      const at = this.got.indexOf(10);
      if (at >= 0) {
        const l = this.got.subarray(0, at).toString("latin1").replace(/\r$/, "");
        this.got = this.got.subarray(at + 1);
        return l;
      }
      if (this.got.length > 8192) throw new Error("the server didn't answer like a login server");
      await this.more();
    }
  }
  raw(b: Buffer | string): void {
    this.sock.write(b);
  }
  setOut(w: Way): void {
    this.out = w;
  }
  setIn(w: Way): void {
    this.inn = w;
  }
  send(payload: Buffer): void {
    const w = this.out;
    const block = w === null ? 8 : 16;
    const lead = w === null ? 5 : 1;
    let pad = block - ((lead + payload.length) % block);
    if (pad < 4) pad += block;
    const body = Buffer.concat([Buffer.from([pad]), payload, randomBytes(pad)]);
    const len = u32(body.length);
    if (w === null) this.raw(Buffer.concat([len, body]));
    else if (w.gcm) {
      const c = createCipheriv(w.key.length === 32 ? "aes-256-gcm" : "aes-128-gcm", w.key, w.iv);
      c.setAAD(len);
      const enc = Buffer.concat([c.update(body), c.final()]);
      this.raw(Buffer.concat([len, enc, c.getAuthTag()]));
      bump(w.iv);
    } else {
      const enc = (w.stream as ReturnType<typeof createCipheriv>).update(body);
      const mac = createHmac("sha256", w.mac).update(u32(this.sendSeq)).update(len).update(enc);
      this.raw(Buffer.concat([len, enc, mac.digest()]));
    }
    this.sendSeq = (this.sendSeq + 1) >>> 0;
  }
  async next(): Promise<Buffer> {
    for (;;) {
      const p = await this.packet();
      const t = p[0];
      if (t === M.ignore || t === M.debug || t === M.authBanner || t === M.extInfo) continue;
      if (t === M.unimplemented) continue;
      if (t === M.disconnect) {
        const r = new Reader(p.subarray(1));
        r.u32();
        throw new Error(`the server hung up: ${r.text().slice(0, 200)}`);
      }
      return p;
    }
  }
  private async need(n: number): Promise<void> {
    while (this.got.length < n) await this.more();
  }
  private async packet(): Promise<Buffer> {
    const w = this.inn;
    await this.need(4);
    const len = this.got.readUInt32BE(0);
    if (len > MOST_PACKET || len < 5)
      throw new Error("the server sent a message Needpedia can't read");
    let body: Buffer;
    if (w === null) {
      await this.need(4 + len);
      body = this.got.subarray(4, 4 + len);
      this.got = this.got.subarray(4 + len);
    } else if (w.gcm) {
      await this.need(4 + len + 16);
      const d = createDecipheriv(w.key.length === 32 ? "aes-256-gcm" : "aes-128-gcm", w.key, w.iv);
      d.setAAD(this.got.subarray(0, 4));
      d.setAuthTag(this.got.subarray(4 + len, 4 + len + 16));
      body = Buffer.concat([d.update(this.got.subarray(4, 4 + len)), d.final()]);
      this.got = this.got.subarray(4 + len + 16);
      bump(w.iv);
    } else {
      await this.need(4 + len + 32);
      const want = createHmac("sha256", w.mac)
        .update(u32(this.readSeq))
        .update(this.got.subarray(0, 4 + len))
        .digest();
      if (!timingSafeEqual(want, this.got.subarray(4 + len, 4 + len + 32)))
        throw new Error("a message from the server failed its check");
      body = (w.stream as ReturnType<typeof createDecipheriv>).update(
        this.got.subarray(4, 4 + len),
      );
      this.got = this.got.subarray(4 + len + 32);
    }
    this.readSeq = (this.readSeq + 1) >>> 0;
    const pad = body[0] ?? 0;
    if (pad + 1 > body.length) throw new Error("the server sent a message Needpedia can't read");
    return Buffer.from(body.subarray(1, body.length - pad));
  }
}

function fingerprint(blob: Buffer): string {
  return `SHA256:${sha256(blob).toString("base64").replace(/=+$/, "")}`;
}

// Checks the server signed the exchange with the host key it showed.
function hostSigned(blob: Buffer, sigBlob: Buffer, h: Buffer, kind: string): boolean {
  const k = new Reader(blob);
  const type = k.text();
  const s = new Reader(sigBlob);
  const sigType = s.text();
  const sig = s.bytes();
  if (sigType !== kind) return false;
  if (type === "ssh-ed25519" && kind === "ssh-ed25519") {
    const x = k.bytes().toString("base64url");
    const key = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x }, format: "jwk" });
    return verify(null, h, key, sig);
  }
  if (type === "ssh-rsa" && kind.startsWith("rsa-sha2-")) {
    const plain = (b: Buffer) => b.subarray(b[0] === 0 ? 1 : 0).toString("base64url");
    const e = plain(k.bytes());
    const n = plain(k.bytes());
    const key = createPublicKey({ key: { kty: "RSA", e, n }, format: "jwk" });
    return verify(kind === "rsa-sha2-512" ? "sha512" : "sha256", h, key, sig);
  }
  return false;
}

function way(cipher: string, key: Buffer, iv: Buffer, mac: Buffer, writing: boolean): Way {
  const gcm = cipher.endsWith("gcm@openssh.com");
  if (gcm) return { gcm, key, iv: Buffer.from(iv), mac, stream: null };
  const name = key.length === 32 ? "aes-256-ctr" : "aes-128-ctr";
  const stream = writing ? createCipheriv(name, key, iv) : createDecipheriv(name, key, iv);
  return { gcm, key, iv, mac, stream };
}

async function session(
  wire: Wire,
  t: ServerTarget,
  command: string,
): Promise<ServerRun & { ok: true }> {
  const mine = "SSH-2.0-Needpedia_1.0";
  wire.raw(`${mine}\r\n`);
  let theirs = "";
  for (let i = 0; i < 50 && !theirs.startsWith("SSH-"); i++) theirs = await wire.line();
  if (!/^SSH-(2\.0|1\.99)-/.test(theirs))
    throw new Error("the server didn't answer like a login server");
  const list = (a: string[]) => str(a.join(","));
  const myInit = Buffer.concat([
    Buffer.from([M.kexInit]),
    randomBytes(16),
    list(KEX),
    list(HOST_KEYS),
    list(CIPHERS),
    list(CIPHERS),
    list(MACS),
    list(MACS),
    list(["none"]),
    list(["none"]),
    str(""),
    str(""),
    Buffer.from([0]),
    u32(0),
  ]);
  wire.send(myInit);
  let theirInit = await wire.next();
  while (theirInit[0] !== M.kexInit) theirInit = await wire.next();
  const r = new Reader(theirInit.subarray(17));
  const kexes = r.list();
  const hostKinds = r.list();
  const ciphersOut = r.list();
  const ciphersIn = r.list();
  const macsOut = r.list();
  const macsIn = r.list();
  pick(KEX, kexes, "a key exchange");
  const hostKind = pick(HOST_KEYS, hostKinds, "a host key kind");
  const cOut = pick(CIPHERS, ciphersOut, "encryption");
  const cIn = pick(CIPHERS, ciphersIn, "encryption");
  if (!cOut.endsWith("gcm@openssh.com")) pick(MACS, macsOut, "a message check");
  if (!cIn.endsWith("gcm@openssh.com")) pick(MACS, macsIn, "a message check");

  const eph = generateKeyPairSync("x25519");
  const ourPub = Buffer.from(String(eph.publicKey.export({ format: "jwk" }).x ?? ""), "base64url");
  wire.send(Buffer.concat([Buffer.from([M.ecdhInit]), str(ourPub)]));
  let reply = await wire.next();
  while (reply[0] !== M.ecdhReply) reply = await wire.next();
  const rr = new Reader(reply.subarray(1));
  const hostBlob = Buffer.from(rr.bytes());
  const theirPub = Buffer.from(rr.bytes());
  const sigBlob = Buffer.from(rr.bytes());
  if (theirPub.length !== 32) throw new Error("the server's key exchange was the wrong size");
  const peer = createPublicKey({
    key: { kty: "OKP", crv: "X25519", x: theirPub.toString("base64url") },
    format: "jwk",
  });
  const shared = diffieHellman({ privateKey: eph.privateKey, publicKey: peer });
  const k = mpint(shared);
  const h = sha256(
    str(mine),
    str(theirs),
    str(myInit),
    str(theirInit),
    str(hostBlob),
    str(ourPub),
    str(theirPub),
    k,
  );
  if (!hostSigned(hostBlob, sigBlob, h, hostKind))
    throw new Error("the server's signature didn't check out");
  const hostKey = fingerprint(hostBlob);
  if (t.hostKey !== "" && t.hostKey !== hostKey) throw new Error(HOST_CHANGED);
  const id = h;
  const derive = (letter: string, n: number): Buffer => {
    let out = sha256(k, h, Buffer.from(letter), id);
    while (out.length < n) out = Buffer.concat([out, sha256(k, h, out)]);
    return out.subarray(0, n);
  };
  const keyLen = (c: string) => (c.startsWith("aes256") ? 32 : 16);
  const ivLen = (c: string) => (c.endsWith("gcm@openssh.com") ? 12 : 16);
  wire.send(Buffer.from([M.newKeys]));
  let nk = await wire.next();
  while (nk[0] !== M.newKeys) nk = await wire.next();
  wire.setOut(
    way(cOut, derive("C", keyLen(cOut)), derive("A", ivLen(cOut)), derive("E", 32), true),
  );
  wire.setIn(way(cIn, derive("D", keyLen(cIn)), derive("B", ivLen(cIn)), derive("F", 32), false));

  wire.send(Buffer.concat([Buffer.from([M.serviceRequest]), str("ssh-userauth")]));
  if ((await wire.next())[0] !== M.serviceAccept) throw new Error("the server refused to log in");
  const priv: KeyObject = createPrivateKey(t.privateKey);
  const pubRaw = Buffer.from(
    String(createPublicKey(priv).export({ format: "jwk" }).x ?? ""),
    "base64url",
  );
  const userBlob = Buffer.concat([str("ssh-ed25519"), str(pubRaw)]);
  const asked = Buffer.concat([
    Buffer.from([M.authRequest]),
    str(t.login),
    str("ssh-connection"),
    str("publickey"),
    Buffer.from([1]),
    str("ssh-ed25519"),
    str(userBlob),
  ]);
  const signature = sign(null, Buffer.concat([str(id), asked]), priv);
  wire.send(Buffer.concat([asked, str(Buffer.concat([str("ssh-ed25519"), str(signature)]))]));
  const auth = await wire.next();
  if (auth[0] === M.authFailure)
    throw new Error(`the server didn't accept Needpedia's key for the login ${t.login}`);
  if (auth[0] !== M.authSuccess) throw new Error("the server refused to log in");

  wire.send(
    Buffer.concat([Buffer.from([M.open]), str("session"), u32(0), u32(WINDOW), u32(32768)]),
  );
  let channel = -1;
  for (;;) {
    const p = await wire.next();
    if (p[0] === M.globalRequest) {
      const g = new Reader(p.subarray(1));
      g.text();
      if (g.byte() !== 0) wire.send(Buffer.from([M.requestFailure]));
    } else if (p[0] === M.openOk) {
      const o = new Reader(p.subarray(1));
      o.u32();
      channel = o.u32();
      break;
    } else if (p[0] === M.openFailed) throw new Error("the server wouldn't open a session");
  }
  wire.send(
    Buffer.concat([
      Buffer.from([M.request]),
      u32(channel),
      str("exec"),
      Buffer.from([1]),
      str(command),
    ]),
  );
  const parts: Buffer[] = [];
  let size = 0;
  let cut = false;
  let exit: number | null = null;
  let closed = false;
  const close = () => {
    if (!closed) wire.send(Buffer.concat([Buffer.from([M.close]), u32(channel)]));
    closed = true;
  };
  for (;;) {
    const p = await wire.next();
    const t2 = p[0];
    const q = new Reader(p.subarray(1));
    if (t2 === M.globalRequest) {
      q.text();
      if (q.byte() !== 0) wire.send(Buffer.from([M.requestFailure]));
      continue;
    }
    if (t2 === M.data || t2 === M.extData) {
      q.u32();
      if (t2 === M.extData) q.u32();
      const d = q.bytes();
      if (!cut) {
        const room = MOST_OUT - size;
        parts.push(Buffer.from(d.subarray(0, Math.max(0, room))));
        size += Math.min(d.length, Math.max(0, room));
        if (d.length > room) {
          cut = true;
          close();
        }
      }
    } else if (t2 === M.failure) throw new Error("the server refused to run the command");
    else if (t2 === M.request) {
      q.u32();
      const name = q.text();
      const want = q.byte() !== 0;
      if (name === "exit-status") exit = q.u32();
      if (want) wire.send(Buffer.concat([Buffer.from([M.failure]), u32(channel)]));
    } else if (t2 === M.close) {
      close();
      break;
    }
  }
  wire.send(Buffer.concat([Buffer.from([M.disconnect]), u32(11), str("done"), str("")]));
  return { ok: true, exit, out: Buffer.concat(parts).toString("utf8"), cut, hostKey };
}

function realServers(allowPrivate: boolean): Servers {
  return {
    newKey: newKeyPair,
    async run(t, command, seconds) {
      if (!hostOk(t.host) || !loginOk(t.login) || t.port < 1 || t.port > 65535)
        return { ok: false, why: "the server's address or login isn't one Needpedia can use" };
      let address = t.host;
      try {
        const found = await lookup(t.host, { all: true });
        if (found.length === 0) return { ok: false, why: "that address wasn't found" };
        if (!allowPrivate && found.some((a) => privateAddress(a.address)))
          return {
            ok: false,
            why: "that address is on a private network, not the public internet",
          };
        address = found[0]?.address ?? t.host;
      } catch {
        return { ok: false, why: "that address wasn't found" };
      }
      const sock = connect({ host: address, port: t.port });
      const wire = new Wire(sock);
      const timer = setTimeout(
        () => wire.fail(new Error(`it took longer than ${seconds} seconds, so it was stopped`)),
        seconds * 1000,
      );
      try {
        return await session(wire, t, command);
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        return {
          ok: false,
          why: /ECONNREFUSED/.test(why) ? "the server refused the connection" : why,
        };
      } finally {
        clearTimeout(timer);
        sock.destroy();
      }
    },
  };
}

// The stand-in: a server named with "broken" can't be reached; every other one says what ran.
function standInServers(): Servers {
  return {
    newKey: newKeyPair,
    async run(t, command) {
      if (/broken/.test(t.host)) return { ok: false, why: "the server refused the connection" };
      const hostKey = `SHA256:stand-in-${t.host}`;
      if (t.hostKey !== "" && t.hostKey !== hostKey) return { ok: false, why: HOST_CHANGED };
      const exit = /\bfalse\b/.test(command) ? 1 : 0;
      return { ok: true, exit, out: `(stand-in server) ran: ${command}\n`, cut: false, hostKey };
    },
  };
}

export function serversFor(testRig: boolean, allowPrivate = false): Servers {
  return testRig ? standInServers() : realServers(allowPrivate);
}
