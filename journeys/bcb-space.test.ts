// People's own spaces (LNP37): a file the BCB writes between [[file: NAME]] and [[/file]] is
// saved in the person's space and shown as a card with its link; the space address (u. in front
// of the copy's) serves it in a sandbox and answers nothing else; Your space lists it with
// Delete; one person can't touch another's files.
// The stand-in AI answers with the person's own words, so a file in their message comes back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";

type Person = { jar: Map<string, string> };

function cookie(p: Person): string {
  return [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");
}

function keep(p: Person, r: Response): void {
  for (const line of r.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const at = (pair ?? "").indexOf("=");
    if (at > 0) p.jar.set((pair ?? "").slice(0, at), (pair ?? "").slice(at + 1));
  }
}

async function send(base: string, p: Person, path: string, form: Record<string, string>) {
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(p) },
    body: new URLSearchParams(form).toString(),
  });
  keep(p, r);
  return r.headers.get("location") ?? "";
}

async function open(base: string, p: Person, path: string): Promise<string> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p) }, redirect: "manual" });
  keep(p, r);
  const to = r.headers.get("location");
  if (to !== null) return open(base, p, to.replace("#end", ""));
  return r.text();
}

type Got = { status: number; headers: Record<string, string | string[] | undefined>; body: string };

// A request at the space address: the copy's own port, with the space's name as the host.
function atSpace(base: string, method: string, path: string, extra = {}): Promise<Got> {
  const url = new URL(base);
  return new Promise((done, fail) => {
    const req = request(
      {
        host: "127.0.0.1",
        port: url.port,
        method,
        path,
        headers: { host: `u.${url.hostname}:${url.port}`, ...extra },
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (d: string) => (body += d));
        res.on("end", () => done({ status: res.statusCode ?? 0, headers: res.headers, body }));
      },
    );
    req.on("error", fail);
    req.end();
  });
}

test("a BCB saves files in its person's own space, served safely at the space address", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const space = `http://u.localhost:${new URL(base).port}`;
  try {
    const ana: Person = { jar: new Map() };
    await send(base, ana, "/accounts/sign-up", {
      name: "ana",
      email: "ana@example.org",
      password: `Aa1!${randomBytes(18).toString("base64url")}`,
    });
    let page = await open(base, ana, "/BCB");
    assert.match(page, /class="bcb-space-open" href="\/BCB\/posts"/);
    page = await open(base, ana, "/BCB/space");
    assert.match(page, /<h1>Your BCB posts<\/h1>/);
    assert.match(page, /Nothing here yet/);
    assert.match(page, /Used 0 bytes of 100 MB/);
    assert.match(page, /Contact Tony at Info@Needpedia\.org/);

    // The BCB writes two files and one with a name that can't be used.
    const to = await send(base, ana, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body:
        "Make my page\n[[file: index.html]]\n```html\n<h1>Hello river</h1>\n```\n[[/file]]\n" +
        "[[file: notes.txt]]\nboats\n[[/file]]\n[[file: Bad Name!.exe]]\nno\n[[/file]]",
    });
    page = await open(base, ana, to.replace("#end", ""));
    const card = page.slice(page.lastIndexOf("chat-assistant"));
    assert.match(card, /data-space-file="index\.html"/);
    assert.match(card, /Saved to your space: index\.html/);
    assert.ok(card.includes(`href="${space}/ana/"`));
    assert.ok(card.includes(`href="${space}/ana/notes.txt"`));
    assert.match(card, /Not saved: Bad Name!\.exe/);
    // Only a reason about room tells them who to ask for more (LNP38).
    assert.doesNotMatch(card, /Need more room\? Contact Tony/);
    assert.doesNotMatch(card, /Hello river/);

    // The space address serves them in a sandbox, with no cookies and nothing else.
    let got = await atSpace(base, "GET", "/ana/");
    assert.equal(got.status, 200);
    assert.equal(got.body, "<h1>Hello river</h1>");
    assert.match(String(got.headers["content-type"]), /^text\/html/);
    assert.match(String(got.headers["content-security-policy"]), /^sandbox allow-scripts/);
    assert.doesNotMatch(String(got.headers["content-security-policy"]), /allow-same-origin/);
    assert.equal(got.headers["set-cookie"], undefined);
    got = await atSpace(base, "GET", "/ana/notes.txt");
    assert.equal(got.body, "boats");
    got = await atSpace(base, "GET", "/ana");
    assert.equal(got.status, 301);
    assert.equal(got.headers["location"], "/ana/");
    got = await atSpace(base, "GET", "/accounts/sign-in");
    assert.equal(got.status, 404);
    got = await atSpace(base, "GET", "/BCB");
    assert.equal(got.status, 404);
    got = await atSpace(base, "POST", "/accounts/sign-in");
    assert.equal(got.status, 405);
    got = await atSpace(base, "GET", "/nobody_here/");
    assert.equal(got.status, 404);
    got = await atSpace(base, "GET", "/ana/%2e%2e%2fnotes.txt");
    assert.equal(got.status, 404);
    // The usual address doesn't serve them.
    const plainAddress = await fetch(`${base}/ana/notes.txt`, { redirect: "manual" });
    assert.notEqual(await plainAddress.text(), "boats");

    // The same name again replaces the file.
    await send(base, ana, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "[[file: notes.txt]]\nboats and rafts\n[[/file]]",
    });
    got = await atSpace(base, "GET", "/ana/notes.txt");
    assert.equal(got.body, "boats and rafts");

    // Renaming: the BCB's mark, then the page's Rename; the old link stops working.
    await send(base, ana, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "[[rename-file: notes.txt | boats.txt]]",
    });
    page = await open(base, ana, "/BCB/posts");
    assert.match(page, />boats\.txt</);
    got = await atSpace(base, "GET", "/ana/notes.txt");
    assert.equal(got.status, 404);
    got = await atSpace(base, "GET", "/ana/boats.txt");
    assert.equal(got.body, "boats and rafts");
    let moved = await send(base, ana, "/assistants/space/rename", {
      name: "boats.txt",
      to: "index.html",
    });
    page = await open(base, ana, moved);
    assert.match(page, /Not renamed: index\.html is already taken\./);
    moved = await send(base, ana, "/assistants/space/rename", {
      name: "boats.txt",
      to: "notes.txt",
    });
    page = await open(base, ana, moved);
    assert.match(page, /Renamed to notes\.txt\./);
    assert.ok(page.includes(`>${space}/ana/notes.txt<`));

    // Changing part of a file (an exact part, found once), and a change that can't be made.
    let said = await send(base, ana, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "[[edit-file: index.html]]\n[[old]]\nHello river\n[[new]]\nHello sea\n[[/edit-file]]",
    });
    page = await open(base, ana, said.replace("#end", ""));
    assert.match(page.slice(page.lastIndexOf("chat-assistant")), /Changed index\.html/);
    got = await atSpace(base, "GET", "/ana/");
    assert.equal(got.body, "<h1>Hello sea</h1>");
    said = await send(base, ana, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "[[edit-file: index.html]]\n[[old]]\nNo such words\n[[new]]\nx\n[[/edit-file]]",
    });
    page = await open(base, ana, said.replace("#end", ""));
    assert.match(
      page.slice(page.lastIndexOf("chat-assistant")),
      /Not changed: index\.html<\/strong><span>Because this part wasn&#39;t found: No such words/,
    );
    // LNP38: old text written on one line with spaces round it is still found, and the new
    // text goes in without them; [[old: every]] changes each place; twice without it is refused.
    said = await send(base, ana, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "[[edit-file: index.html]]\n[[old]] Hello  sea [[new]] Hello sea and sea\n[[/edit-file]]",
    });
    got = await atSpace(base, "GET", "/ana/");
    assert.equal(got.body, "<h1>Hello sea and sea</h1>");
    said = await send(base, ana, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "[[edit-file: index.html]]\n[[old]]\nsea\n[[new]]\nlake\n[[/edit-file]]",
    });
    page = await open(base, ana, said.replace("#end", ""));
    assert.match(
      page.slice(page.lastIndexOf("chat-assistant")),
      /Not changed: index\.html<\/strong><span>Because this part is there 2 times \(old: every/,
    );
    said = await send(base, ana, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "[[edit-file: index.html]]\n[[old: every]]\nsea\n[[new]]\nlake\n[[/edit-file]]",
    });
    got = await atSpace(base, "GET", "/ana/");
    assert.equal(got.body, "<h1>Hello lake and lake</h1>");
    // [[read-file: NAME]] brings the file's exact text into the chat, once. (Each
    // message here starts a new chat.)
    said = await send(base, ana, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "[[read-file: index.html]]",
    });
    page = await open(base, ana, said.replace("#end", ""));
    assert.equal(page.split("File: index.html (Space file, exact text").length, 2);
    // Their own space link gives the exact text too, not the page's words.
    said = await send(base, ana, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: `Fix this page ${space}/ana/`,
    });
    page = await open(base, ana, said.replace("#end", ""));
    assert.equal(page.split("File: index.html (Space file, exact text").length, 2);
    assert.doesNotMatch(page, /Read the link/);
    // An answer that ran out of room partway through a file saves nothing and says why.
    said = await send(base, ana, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "Here it is\n[[file: half.txt]]\nthe first half only",
    });
    page = await open(base, ana, said.replace("#end", ""));
    const half = page.slice(page.lastIndexOf("chat-assistant"));
    assert.match(half, /Not saved: half\.txt<\/strong><span>Because the answer ran out of room/);
    assert.doesNotMatch(half, /the first half only/);
    got = await atSpace(base, "GET", "/ana/half.txt");
    assert.equal(got.status, 404);
    // A file saved and deleted in one answer.
    said = await send(base, ana, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "[[file: scrap.txt]]\nscrap\n[[/file]]\nNow gone:\n[[delete-file: scrap.txt]]",
    });
    page = await open(base, ana, said.replace("#end", ""));
    const both = page.slice(page.lastIndexOf("chat-assistant"));
    assert.match(both, /Saved to your space: scrap\.txt/);
    assert.match(both, /Deleted scrap\.txt/);
    got = await atSpace(base, "GET", "/ana/scrap.txt");
    assert.equal(got.status, 404);

    // Your BCB posts lists them; someone else's Delete touches only their own space.
    page = await open(base, ana, "/BCB/posts");
    assert.match(page, />index\.html</);
    assert.match(page, />notes\.txt</);
    assert.match(page, /Delete notes\.txt from your space\?/);
    const bo: Person = { jar: new Map() };
    await send(base, bo, "/accounts/sign-up", {
      name: "bo",
      email: "bo@example.org",
      password: `Aa1!${randomBytes(18).toString("base64url")}`,
    });
    await send(base, bo, "/assistants/space/delete", { name: "notes.txt" });
    got = await atSpace(base, "GET", "/ana/notes.txt");
    assert.equal(got.status, 200);
    // Ana's Delete takes it away.
    const back = await send(base, ana, "/assistants/space/delete", { name: "notes.txt" });
    assert.equal(back, "/BCB/posts");
    got = await atSpace(base, "GET", "/ana/notes.txt");
    assert.equal(got.status, 404);
    page = await open(base, ana, "/BCB/posts");
    assert.doesNotMatch(page, />notes\.txt</);
    assert.match(page, />index\.html</);

    // Signed out, Your BCB posts asks to sign in.
    const visitor = await fetch(`${base}/BCB/posts`, { redirect: "manual" });
    assert.match(visitor.headers.get("location") ?? "", /^\/accounts\/sign-in/);
  } finally {
    await rig.stop();
  }
});
