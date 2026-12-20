// Tours: an admin writes one, a person finds it on /tutorials and walks it page by page with
// the AI helper beside them; the AI helper also makes a tour for someone who asks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";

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
  // The one-time notice about Yvonne comes first; tutorials wait until it is answered.
  await send(base, p, "/accounts/rules", { answer: "ok", back: "/" });
  return p;
}

test("tours walk people page by page, and the AI helper makes them", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const cid = await join(base, "cid");
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));
    assert.ok(
      (await open(base, ada, "/master_admin")).includes('href="/admin/tutorials">Tutorials<'),
    );
    assert.ok(
      (await open(base, ada, "/admin/tutorials")).includes("Make one with AI"),
      "admin page",
    );

    // The AI drafts one: not on /tutorials until posted, but admins can try it.
    let to = await send(base, ada, "/onboarding/tours/admin/ai", {
      ask: "[[TOUR Draft tour]]\n/groups | Draft step words.\n[[/TOUR]]",
    });
    const draft = /^\/admin\/tutorials\/([0-9a-z]{26})\/edit\?note=Draft/.exec(to);
    assert.ok(draft !== null, "AI draft opens for editing");
    let page = await open(base, ada, to);
    assert.ok(page.includes("Draft step words.") && page.includes("Try it"), "draft shown");
    assert.ok(!(await open(base, bea, "/tutorials")).includes("Draft tour"), "draft not posted");
    assert.equal(
      (
        await fetch(base + `/onboarding/tours/${draft?.[1] ?? ""}/start`, {
          method: "POST",
          redirect: "manual",
          headers: { cookie: cookie(bea) },
        })
      ).status,
      404,
      "others can't start a draft",
    );
    assert.equal(
      await send(base, ada, `/onboarding/tours/${draft?.[1] ?? ""}/start`, {}),
      "/groups",
    );
    await send(base, ada, "/onboarding/tour/end", {});
    await send(base, ada, `/onboarding/tours/admin/${draft?.[1] ?? ""}`, {
      title: "Draft tour",
      steps: "/groups | Changed words.",
      listed: "yes",
    });
    page = await open(base, bea, "/tutorials");
    assert.ok(page.includes("Draft tour") && page.includes("Changed words."), "posted");
    await send(base, ada, `/onboarding/tours/admin/${draft?.[1] ?? ""}/destroy`, {});

    const made = await send(base, ada, "/onboarding/tours/admin", {
      title: "Getting started",
      steps:
        "/groups | Here you find groups to join.\nnot an address\n/users/edit | Your settings.",
      listed: "yes",
    });
    assert.match(made, /successfully%20created/);

    // Bea finds it, searches, and starts it.
    page = await open(base, bea, "/tutorials");
    assert.ok(page.includes("Getting started") && page.includes("(2 steps)"), "listed");
    assert.ok((await open(base, bea, "/tutorials?q=groups")).includes("Getting started"), "found");
    assert.ok(!(await open(base, bea, "/tutorials?q=zzzz")).includes("Getting started"), "search");
    const [t] = await db.sql<{ id: string }[]>`select id from onboarding_tours`;
    to = await send(base, bea, `/onboarding/tours/${t?.id ?? ""}/start`, {});
    assert.equal(to, "/groups", "starts on step 1's page");
    page = await open(base, bea, "/groups");
    assert.ok(
      page.includes('class="tour-panel"') &&
        /Step (<!-- -->)?1(<!-- -->)? of (<!-- -->)?2/.test(page),
      "panel",
    );
    page = await open(base, bea, "/assistants/chat?sidebar=false");
    assert.ok(
      page.includes("Step 1 of 2: Here you find groups to join."),
      "the helper says the step in the usual chat",
    );
    to = await send(base, bea, "/assistants/send", {
      body: "How do I join one?",
      sidebar: "false",
      thread: "",
      post: "",
    });
    page = await open(base, bea, to.replace("#end", ""));
    assert.ok(page.includes("Stand-in reply to: How do I join one?"), "answers during the tour");
    assert.ok(!(await open(base, cid, "/groups")).includes("tour-panel"), "only Bea is on it");

    to = await send(base, bea, "/onboarding/tour/next", {});
    assert.equal(to, "/users/edit");
    page = await open(base, bea, "/assistants/chat?sidebar=false");
    assert.ok(page.includes("Your settings."), "step 2");
    assert.ok(page.includes("How do I join one?"), "the same chat carries on");
    assert.ok(page.includes("Step 2 of 2: Your settings."), "step 2 said in it");
    assert.equal(await send(base, bea, "/onboarding/tour/back", {}), "/groups");
    await send(base, bea, "/onboarding/tour/next", {});
    assert.equal(await send(base, bea, "/onboarding/tour/next", {}), "/tutorials?done=1", "Finish");
    assert.ok(!(await open(base, bea, "/groups")).includes("tour-panel"), "tour over");

    // The AI helper makes a tour only for Bea (TOUR-ONLY-ME); it is hers alone.
    to = await send(base, bea, "/assistants/send", {
      body: "Sure. [[TOUR-ONLY-ME Your Wall]]\n/wall | This is your Wall.\n/pictures | Pics.\n[[/TOUR]]",
      sidebar: "false",
      thread: "",
      post: "",
    });
    page = await open(base, bea, to.replace("#end", ""));
    const start = /action="\/onboarding\/tours\/([0-9a-z]{26})\/start" target="_top"/.exec(page);
    assert.ok(start !== null, "Start tour button in the answer");
    assert.ok(page.includes("Start tour"), "Start tour words");
    assert.ok(
      !(await open(base, bea, "/tutorials")).includes("Your Wall"),
      "chat tours stay in chat",
    );
    assert.ok(!(await open(base, cid, "/tutorials")).includes("Your Wall"), "not for Cid");
    assert.equal(
      (
        await fetch(base + `/onboarding/tours/${start?.[1] ?? ""}/start`, {
          method: "POST",
          redirect: "manual",
          headers: { cookie: cookie(cid) },
        })
      ).status,
      404,
      "Cid can't start Bea's tour",
    );
    assert.equal(await send(base, bea, `/onboarding/tours/${start?.[1] ?? ""}/start`, {}), "/wall");
    assert.equal(await send(base, bea, "/onboarding/tour/end", {}), "/tutorials");
    assert.ok(!(await open(base, bea, "/wall")).includes("tour-panel"), "ended");

    // A new helper tour is kept for everyone to reuse, and picking it again makes no new one.
    to = await send(base, bea, "/assistants/send", {
      body: "OK. [[TOUR Find groups]]\n/groups | Here are the groups.\n[[/TOUR]]",
      sidebar: "false",
      thread: "",
      post: "",
    });
    page = await open(base, bea, to.replace("#end", ""));
    const shared = /tours\/([0-9a-z]{26})\/start" target="_top"/.exec(page)?.[1] ?? "";
    assert.equal(await send(base, cid, `/onboarding/tours/${shared}/start`, {}), "/groups");
    await send(base, cid, "/onboarding/tour/end", {});
    const before = await db.sql`select id from onboarding_tours`;
    to = await send(base, cid, "/assistants/send", {
      body: `Here you go. [[USE TOUR ${shared}]]`,
      sidebar: "false",
      thread: "",
      post: "",
    });
    page = await open(base, cid, to.replace("#end", ""));
    assert.ok(page.includes(`tours/${shared}/start`), "the saved tour is used again");
    assert.equal((await db.sql`select id from onboarding_tours`).length, before.length, "none new");

    // Take me there (LNP45b): a page instead of a link, with the helper beside it; Close stays.
    to = await send(base, bea, "/assistants/send", {
      body: "It's on your key page. [[go: /groups | Pick a group here.]]",
      sidebar: "false",
      thread: "",
      post: "",
    });
    page = await open(base, bea, to.replace("#end", ""));
    const go = /action="\/onboarding\/tours\/([0-9a-z]{26})\/start" target="_top"/.exec(page);
    assert.ok(go !== null && page.includes("Take me there"), "Take me there button");
    assert.ok(!page.includes("[[go-tour"), "no mark left in the answer");
    assert.equal(await send(base, bea, `/onboarding/tours/${go?.[1] ?? ""}/start`, {}), "/groups");
    assert.ok((await open(base, bea, "/groups")).includes("tour-panel"), "her chat beside it");
    page = await open(base, bea, "/assistants/chat?sidebar=false");
    assert.ok(/<p>Pick a group here\.<\/p>|>Pick a group here\.</.test(page), "words said in it");
    assert.equal(await send(base, bea, "/onboarding/tour/next", {}), "/groups", "Close stays");
    assert.ok(!(await open(base, cid, "/tutorials")).includes("Taking you there"), "not listed");

    // LNP46: go-now (or a plain [[go:]] once they've asked) moves them by itself, once; an
    // address written with needpedia.org in front still works.
    to = await send(base, bea, "/assistants/send", {
      body: "Your wall is here. [[go-now: www.needpedia.org/wall | 1. Press Write.]]",
      sidebar: "false",
      thread: "",
      post: "",
    });
    page = await open(base, bea, to.replace("#end", ""));
    const now = /tours\/([0-9a-z]{26})\/start" target="_top" data-go-now="[0-9a-z]+"/.exec(page);
    assert.ok(now !== null, "pressed by itself");
    assert.equal(await send(base, bea, `/onboarding/tours/${now?.[1] ?? ""}/start`, {}), "/wall");
    to = await send(base, bea, "/assistants/send", {
      body: "take me to groups [[go: needpedia.org/groups | Here.]]",
      sidebar: "false",
      thread: "",
      post: "",
    });
    page = await open(base, bea, to.replace("#end", ""));
    assert.ok(page.includes("data-go-now"), "their own words say go");
    to = await send(base, cid, "/assistants/send", {
      body: "Maybe this helps. [[go: /groups | Groups.]]",
      sidebar: "false",
      thread: "",
      post: "",
    });
    page = await open(base, cid, to.replace("#end", ""));
    assert.ok(page.includes("Take me there") && !page.includes("data-go-now"), "just offered");
  } finally {
    await db.close();
    await rig.stop();
  }
});

test("tutorials pop up once on their page, as on the old site", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));
    assert.equal(
      (await fetch(base + "/onboarding/admin", { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    assert.ok(
      (await open(base, ada, "/master_admin")).includes('href="/master_admin/tutorials">Pop-ups<'),
    );
    assert.ok((await open(base, ada, "/master_admin/tutorials/new")).includes("Create Pop-up"));

    let to = await send(base, ada, "/onboarding/admin", {
      body: "Welcome to your Wall.",
      link: "/wall",
      show: "yes",
    });
    assert.match(to, /successfully%20created/);
    let list = await open(base, ada, "/admin/pop-ups");
    assert.ok(list.includes("Welcome to your Wall."), "listed");
    const [t] = await db.sql<{ id: string }[]>`select id from onboarding_tutorials`;
    const id = t?.id ?? "";

    // Bea sees it on /wall, not elsewhere; closing it keeps it away.
    let page = await open(base, bea, "/wall");
    assert.ok(
      page.includes('id="tutorialModal"') && page.includes("Welcome to your Wall."),
      "pops up",
    );
    assert.ok(!(await open(base, bea, "/groups")).includes('id="tutorialModal"'), "only its page");
    assert.equal(
      await send(base, bea, `/onboarding/tutorials/${id}/seen`, { back: "/wall" }),
      "/wall",
    );
    assert.ok(!(await open(base, bea, "/wall")).includes('id="tutorialModal"'), "seen once");
    assert.ok(
      (await open(base, bea, "/user_tutorials")).includes("Welcome to your Wall."),
      "in list",
    );

    // Changing it shows it again; Show off hides it.
    await send(base, ada, `/onboarding/admin/${id}`, {
      body: "Your Wall, new words.",
      link: "/wall",
      show: "yes",
    });
    page = await open(base, bea, "/wall");
    assert.ok(page.includes("Your Wall, new words."), "changed tutorial pops up again");
    await send(base, ada, `/onboarding/admin/${id}`, { body: "Hidden now.", link: "/wall" });
    assert.ok(!(await open(base, bea, "/wall")).includes('id="tutorialModal"'), "Show off");

    // Destroy.
    to = await send(base, ada, `/onboarding/admin/${id}/destroy`, {});
    assert.match(to, /successfully%20destroyed/);
    list = await open(base, ada, "/admin/pop-ups");
    assert.ok(!list.includes("Hidden now."), "gone");
  } finally {
    await db.close();
    await rig.stop();
  }
});
