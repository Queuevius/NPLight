// Presses every button on the Problem page and the Search page (its Ideas list), the way a
// person would, and checks each one does what the old site's does.
import { test } from "node:test";
import assert from "node:assert/strict";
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
  const r = await fetch(base + path, { headers: { cookie: cookie(p) } });
  return r.text();
}

async function join(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password: `Aa1!${randomBytes(18).toString("base64url")}`,
  });
  return p;
}

async function post(base: string, p: Person, type: string, title: string, parent = "") {
  const to = await send(base, p, "/posts/new", { type, parent, layer: "", title, body: title });
  return to.split("/").pop() ?? "";
}

test("the Problem page and its Ideas list work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const ada = await join(base, "ada");
    const dana = await join(base, "dana");
    const subject = await post(base, ada, "subject", "Clean rivers in Portland");
    const problem = await post(
      base,
      ada,
      "problem",
      "Street runoff carries trash into the river",
      subject,
    );
    const ideas: string[] = [];
    for (let i = 1; i <= 11; i++) {
      ideas.push(await post(base, ada, "idea", `Idea number ${i} for the drains`, problem));
    }

    // The page: title on top, points, back, the Ideas button, the subject > problem trail.
    let page = await open(base, dana, `/posts/${problem}`);
    assert.match(page, /class="older-title kind-problem"/);
    assert.match(page, /class="older-points" href="#rate">0</);
    assert.match(page, new RegExp(`href="/posts/${subject}/problems">\\s*back`));
    assert.match(page, new RegExp(`href="/posts/${problem}/ideas"`));
    assert.match(page, />Clean rivers in Portland</);
    assert.doesNotMatch(page, /Objectives:/);

    // Rate 4 from the points pop-up: the points become 4.
    await send(base, dana, `/reactions/${problem}/rate`, { score: "4" });
    page = await open(base, dana, `/posts/${problem}`);
    assert.match(page, /class="older-points" href="#rate">4</);

    // Share, then flag with a reason.
    await send(base, dana, `/reactions/${problem}/share`, {});
    await send(base, dana, `/reactions/${problem}/flag`, { reason: "Test flag" });
    page = await open(base, dana, `/posts/${problem}`);
    assert.match(page, /Already Shared by me/);
    assert.match(page, /Un-Flag this post/);

    // Track Post: the tick box opens Notification Events; submitting ticks it.
    assert.match(page, /Notification Events/);
    await send(base, dana, `/notifications/track/${problem}`, { edits: "yes" });
    page = await open(base, dana, `/posts/${problem}`);
    assert.match(page, /Stop tracking this post/);

    // Comments: add, the count, reply, edit, delete.
    await send(base, dana, `/posts/${problem}/comment`, { body: "Drains on 82nd are worst" });
    page = await open(base, ada, `/posts/${problem}`);
    assert.match(page, /1 Comments/);
    const comment = /id="entry-([0-9a-z]{26})"/.exec(page)?.[1] ?? "";
    await send(base, ada, `/posts/${problem}/comment`, { body: "Agreed", parent: comment });
    page = await open(base, dana, `/posts/${problem}`);
    assert.match(page, /Agreed/);
    await send(base, dana, `/posts/${problem}/comment/${comment}/edit`, { body: "Changed words" });
    page = await open(base, dana, `/posts/${problem}`);
    assert.match(page, /Changed words/);
    await send(base, dana, `/posts/${problem}/comment/${comment}/delete`, {});
    page = await open(base, dana, `/posts/${problem}`);
    assert.doesNotMatch(page, /Changed words/);

    // An Idea page: plain black title, Subject - Problem - Idea under it, no chain map,
    // and Back goes to the problem's Ideas list.
    const idea = await open(base, dana, `/posts/${ideas[0] ?? ""}`);
    assert.match(idea, /<h1 class="post-title">/);
    assert.match(idea, /class="idea-trail"/);
    assert.match(idea, /Clean Rivers In Portland/);
    assert.doesNotMatch(idea, /class="map"/);
    assert.match(idea, new RegExp(`href="/posts/${problem}/ideas"`));

    // The Ideas button opens Search set to this problem's ideas, highest rated first.
    const r = await fetch(`${base}/posts/${problem}/ideas`, { redirect: "manual" });
    const ideasList = r.headers.get("location") ?? "";
    assert.match(ideasList, /post_type=idea&sorted_by=Highest-Rated&access_type=Public/);
    await send(base, dana, `/reactions/${ideas[10] ?? ""}/rate`, { score: "5", back: ideasList });
    let search = await open(base, dana, ideasList);
    assert.match(search, /11 posts and 0 users found/);
    assert.match(search, /<b>Search<\/b>/);
    const first = search.split('class="card result"')[1] ?? "";
    assert.match(first, /<a class="result-points" href="#rate-[0-9a-z]{26}">5</);
    assert.match(first, new RegExp(`class="result-link" href="/posts/${ideas[10] ?? ""}"`));
    // Ten a page, then page 2.
    assert.equal((search.match(/class="card result"/g) ?? []).length, 10);
    search = await open(base, dana, `${ideasList}&posts=2`);
    assert.equal((search.match(/class="card result"/g) ?? []).length, 1);

    // Keyword, sort, author, data tree and the People tab.
    search = await open(base, dana, `/posts?q=number+3&tab=posts`);
    assert.match(search, /Idea number 3 for the drains/);
    assert.doesNotMatch(search, /Idea number 4 for/);
    search = await open(base, dana, `/posts?post_type=All&author=dana`);
    assert.match(search, /0 posts and 0 users found/);
    search = await open(base, dana, `/posts?post_type=All&author=ada&sorted_by=New`);
    assert.match(search, /13 posts/);
    search = await open(
      base,
      dana,
      `/posts?post_type=All&tree_url=${encodeURIComponent(`${base}/posts/${ideas[0] ?? ""}`)}`,
    );
    assert.match(search, /13 posts/);
    search = await open(base, dana, `/posts?tab=people&name=da`);
    assert.match(search, /href="\/posts\/by\/dana"/);
    // The old Search results address opens the same page.
    search = await open(base, dana, `/posts/search_result?q=number+3&tab=posts`);
    assert.match(search, /Idea number 3 for the drains/);
    search = await open(base, dana, `/posts?q=nothing+like+this`);
    assert.match(search, /would you like to be/);
  } finally {
    await rig.stop();
  }
});
