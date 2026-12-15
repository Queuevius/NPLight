// Reading a web page someone links (LNP34): a BCB reads the links in a person's message. Tony
// (BC35) wanted uploads to take "all common text doc formats" and "web links". Only public pages:
// never the server's own machine or a private network (that would let a link peek inside), at
// most five redirects, 10 MB and 20 seconds. The stand-in for tests never uses the network.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export type PageRead =
  { ok: true; address: string; type: string; bytes: Uint8Array } | { ok: false; why: string };

export interface PageReader {
  read(address: string): Promise<PageRead>;
}

const MOST_BYTES = 10 * 1024 * 1024;
const WAIT = 20000;
const HOPS = 5;

function v4Private(ip: string): boolean {
  const [a = 0, b = 0] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

// An address that isn't the public internet: this machine, a home or office network, a cloud
// provider's own settings address, and the like.
export function privateAddress(ip: string): boolean {
  if (isIP(ip) === 4) return v4Private(ip);
  const s = ip.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (mapped !== null) return v4Private(mapped[1] ?? "");
  return (
    s === "::" ||
    s === "::1" ||
    s.startsWith("fc") ||
    s.startsWith("fd") ||
    s.startsWith("fe8") ||
    s.startsWith("fe9") ||
    s.startsWith("fea") ||
    s.startsWith("feb") ||
    s.startsWith("ff")
  );
}

// Whether a link may be read (empty when it may): a web link on the usual ports, with no name and
// password in it, to a host whose every address is public.
async function allowed(u: URL): Promise<string> {
  if (u.protocol !== "http:" && u.protocol !== "https:") return "Only web links can be read.";
  if (u.username !== "" || u.password !== "") return "Links with a sign-in in them aren't read.";
  if (u.port !== "" && u.port !== "80" && u.port !== "443") return "That link's port isn't read.";
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal"))
    return "That's not a public page.";
  let ips: string[] = [];
  if (isIP(host) !== 0) ips = [host];
  else {
    try {
      ips = (await lookup(host, { all: true })).map((a) => a.address);
    } catch {
      return "That site couldn't be found.";
    }
  }
  if (ips.length === 0 || ips.some(privateAddress)) return "That's not a public page.";
  return "";
}

async function body(res: Response): Promise<Uint8Array | null> {
  if (res.body === null) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > MOST_BYTES) return null;
    parts.push(chunk);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function webPages(): PageReader {
  return {
    async read(address: string): Promise<PageRead> {
      let u: URL;
      try {
        u = new URL(address);
      } catch {
        return { ok: false, why: "That isn't a whole web link." };
      }
      const stop = AbortSignal.timeout(WAIT);
      try {
        for (let hop = 0; hop <= HOPS; hop++) {
          const why = await allowed(u);
          if (why !== "") return { ok: false, why };
          const res = await fetch(u, {
            redirect: "manual",
            signal: stop,
            headers: {
              "user-agent": "Needpedia BCB page reader (needpedia.org)",
              accept: "text/html,application/pdf,text/plain;q=0.9,*/*;q=0.5",
            },
          });
          const to = res.headers.get("location");
          if (res.status >= 300 && res.status < 400 && to !== null) {
            await res.body?.cancel();
            u = new URL(to, u);
            continue;
          }
          if (!res.ok) {
            await res.body?.cancel();
            return { ok: false, why: `The site answered ${res.status}.` };
          }
          if (Number(res.headers.get("content-length") ?? "0") > MOST_BYTES) {
            await res.body?.cancel();
            return { ok: false, why: "That page is over 10 MB." };
          }
          const bytes = await body(res);
          if (bytes === null) return { ok: false, why: "That page is over 10 MB." };
          const type = (res.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
          return { ok: true, address: u.toString(), type, bytes };
        }
        return { ok: false, why: "That link sends you on too many times." };
      } catch {
        return { ok: false, why: "That page didn't load in time." };
      }
    },
  };
}

// Pages for tests: a few made-up ones; anything else can't be reached.
export const STAND_IN_PAGES: Record<string, { type: string; text: string }> = {
  "https://example.test/rivers": {
    type: "text/html",
    text:
      "<html><head><title>Rivers of Nigeria</title><script>x()</script></head><body>" +
      "<h1>Rivers</h1><p>The Niger and the Benue meet at Lokoja.</p></body></html>",
  },
  "https://example.test/notes.txt": { type: "text/plain", text: "Plain notes from a link." },
};

export function standInPages(): PageReader {
  return {
    read(address: string): Promise<PageRead> {
      const page = STAND_IN_PAGES[address];
      if (page === undefined)
        return Promise.resolve({ ok: false, why: "That page didn't load in time." });
      const bytes = new TextEncoder().encode(page.text);
      return Promise.resolve({ ok: true, address, type: page.type, bytes });
    },
  };
}

export function pagesFor(testRig: boolean): PageReader {
  return testRig ? standInPages() : webPages();
}
