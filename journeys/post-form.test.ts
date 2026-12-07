// Presses every part of the new and edit post form the way a person would, and checks it
// works like the old site's (posts/_form): kinds, pickers, formatted text, tags, tokens, pictures.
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

const idOf = (to: string) => to.split("?")[0]?.split("/").pop() ?? "";

// The smallest real PNG picture: one see-through dot.
const PNG = Buffer.from(
  [
    "89504e470d0a1a0a0000000d4948445200000001",
    "0000000108060000001f15c4890000000d494441",
    "54789c6360000002000154a24f5d000000004945",
    "4e44ae426082",
  ].join(""),
  "hex",
);

test("the new and edit post form works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const ada = await join(base, "ada");
    let page = await open(base, ada, "/posts/new");
    for (const want of [
      "Create Wiki Post",
      "This post is about:",
      'placeholder="Title"',
      "Select Subject",
      "Select Problem",
      'data-editor="short"',
      "Tags (separated by commas)",
      "Resource Tags (separated by commas)",
      "Make this subject private?",
      "Make this subject curated?",
      "Create Post",
      "Cancel",
      'src="/browser/editor.js?v=',
    ])
      assert.ok(page.includes(want), `new form shows ${want}`);
    const js = await fetch(`${base}/browser/editor.js`);
    assert.equal(js.status, 200, "the editor's code is served");
    assert.ok((await js.text()).includes("note-toolbar"));

    // A Subject with formatted text: kept formatting, dropped scripts, tags from the Tags box.
    const subject = idOf(
      await send(base, ada, "/posts/new", {
        type: "subject",
        title: "Clean rivers",
        body: '<p>Rivers <b>matter</b> <a href="javascript:x">bad</a></p><script>alert(1)</script>',
        tags: "water, Portland",
      }),
    );
    page = await open(base, ada, `/posts/${subject}`);
    assert.ok(page.includes("Rivers <b>matter</b>"), "bold kept");
    assert.ok(!page.includes("alert(1)") && !page.includes("javascript:"), "scripts dropped");

    // A Problem picked under the Subject, then an Idea under the Problem.
    const problem = idOf(
      await send(base, ada, "/posts/new", {
        type: "problem",
        title: "Runoff",
        body: "Plain words\n\nSecond part",
        subject_id: subject,
        tags: "",
      }),
    );
    page = await open(base, ada, `/posts/${problem}`);
    assert.ok(
      page.includes("<p>Plain words</p><p>Second part</p>"),
      "plain words become paragraphs",
    );
    assert.ok(page.includes(`/posts/${subject}`), "problem sits under the subject");
    const idea = idOf(
      await send(base, ada, "/posts/new", {
        type: "idea",
        title: "Rain gardens",
        body: "Plant them",
        subject_id: subject,
        problem_id: problem,
        tags: "",
        resource_tags: "guide",
      }),
    );
    assert.ok((await open(base, ada, `/posts/${idea}`)).includes("Rain gardens"), "idea made");
    const noPick = await send(base, ada, "/posts/new", { type: "idea", title: "X", body: "Y" });
    assert.equal(noPick, "", "an idea with no problem picked is refused");

    // Editing: the full toolbar, the tags kept, Update Post, and the trash for the owner.
    page = await open(base, ada, `/posts/${subject}/edit`);
    for (const want of [
      "Edit Subject Post",
      'data-editor="full"',
      `data-post="${subject}"`,
      'value="portland, water"',
      "Update Post",
      'title="Delete this post"',
    ])
      assert.ok(page.includes(want), `edit form shows ${want}`);

    // A picture put in the text with the Picture button.
    const form = new FormData();
    form.append("picture", new Blob([PNG], { type: "image/png" }), "dot.png");
    const up = await fetch(`${base}/posts/${subject}/text-picture`, {
      method: "POST",
      headers: { cookie: cookie(ada) },
      body: form,
    });
    const got = (await up.json()) as { url?: string };
    assert.ok(got.url?.startsWith("/posts/picture/"), "picture address given back");
    assert.equal(
      (await fetch(base + (got.url ?? ""), { headers: { cookie: cookie(ada) } })).status,
      200,
    );

    // Saving with a new Note token from the toolbar opens the token to write it.
    const to = await send(base, ada, `/posts/${subject}/edit`, {
      type: "subject",
      title: "Clean rivers",
      body: `<p>Rivers <b>matter</b> <span class="letter" data-new="note">N</span></p><p><img src="${got.url}"></p>`,
      tags: "water",
    });
    assert.ok(to.startsWith("/tokens/"), "new token opens");
    page = await open(base, ada, `/posts/${subject}`);
    assert.ok(page.includes('class="token-icon"'), "token icon in the text");
    assert.ok(page.includes(`<img src="${got.url}">`), "picture in the text");
    page = await open(base, ada, `/posts/${subject}/edit`);
    assert.ok(page.includes("data-token="), "the editor shows the token as its letter");
    assert.ok(page.includes('value="water"'), "tags saved from the Tags box");

    // The look of the old form: search pickers, framed tick boxes, people lists with pictures.
    page = await open(base, ada, "/posts/new");
    for (const want of [
      'data-picker="Select Problem"',
      'data-picker="Select Subject"',
      'class="tick-frame"',
      'data-show="subject problem idea"',
      "Who can see this post:",
      "Who can edit this curated post:",
      "Add User:",
      'class="face"',
      'data-name="ada"',
      "autofocus",
    ])
      assert.ok(page.includes(want), `new form shows ${want}`);
    const code = await (await fetch(`${base}/browser/editor.js`)).text();
    for (const want of ["note-icon-", "Insert Link", "Open in new window", "note-resizebar"])
      assert.ok(code.includes(want), `the editor's code has ${want}`);

    // Add User searches names starting with the letters typed, for signed-in people only.
    await join(base, "adam");
    const names = await fetch(`${base}/posts/people-names?term=ad`, {
      headers: { cookie: cookie(ada) },
    });
    const found = ((await names.json()) as { name: string }[]).map((n) => n.name).sort();
    assert.deepEqual(found, ["ada", "adam"], "names starting with ad");
    const one = await fetch(`${base}/posts/people-names?term=a`, {
      headers: { cookie: cookie(ada) },
    });
    assert.deepEqual(await one.json(), [], "one letter is not enough");
    const away = await fetch(`${base}/posts/people-names?term=ad`);
    assert.equal(away.status, 403, "signed-out people get no names");

    // A private Subject keeps who can see it; the edit form lists them with Remove.
    const secret = idOf(
      await send(base, ada, "/posts/new", {
        type: "subject",
        title: "Quiet plans",
        body: "Hidden",
        private: "yes",
        see: "ada, adam",
      }),
    );
    page = await open(base, ada, `/posts/${secret}/edit`);
    assert.ok(page.includes("Edit Subject Post (Private)"), "private in the heading");
    assert.ok(page.includes('data-name="adam"') && page.includes("Remove"), "people listed");
    assert.ok(page.includes("Resources:"), "Resources shows when editing a Subject");
    assert.ok(page.includes('class="trash-plain"'), "the plain trash button");

    // As on the old site, Problems and Ideas can be made private too.
    const hush = idOf(
      await send(base, ada, "/posts/new", {
        type: "problem",
        title: "Quiet problem",
        body: "Hidden",
        subject_id: subject,
        private: "yes",
      }),
    );
    page = await open(base, ada, `/posts/${hush}/edit`);
    assert.ok(page.includes("Edit Problem Post (Private)"), "a private problem");
    assert.ok(!page.includes("Resources:"), "no Resources when editing a Problem");
  } finally {
    await rig.stop();
  }
});
