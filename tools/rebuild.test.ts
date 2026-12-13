// Tests for the rebuild helper, and checks that the page list stays true.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  earlierTryNote,
  nextTryName,
  pageLine,
  prepFile,
  prepTaskFor,
  exampleAddress,
  readPages,
  roadmapPage,
  roomFor,
  STATUSES,
  statusPage,
  taskFor,
  waiting,
  type Page,
} from "./rebuild.ts";

const LIST = readFileSync("docs/rebuild/pages.md", "utf8");
const pages = readPages(LIST);

// The old addresses this copy answers, read from the list in src/old-addresses.ts.
function oldAddressPatterns(): RegExp[] {
  const text = readFileSync("src/old-addresses.ts", "utf8");
  return [...text.matchAll(/^\s*\[\s*\/(\^.*?\$)\/,/gm)].map((m) => new RegExp(m[1] ?? ""));
}

test("the page list reads, and every line has a known status", () => {
  assert.ok(pages.length > 100, "every old page is listed");
  for (const p of pages) {
    assert.ok(STATUSES.includes(p.status), `${p.name}: unknown status ${p.status}`);
    assert.ok(p.old.startsWith("/"), `${p.name}: old address`);
    assert.equal(pageLine(p), LIST.split("\n")[p.line], `${p.name}: line shape`);
  }
  const names = pages.map((p) => p.name);
  assert.equal(new Set(names).size, names.length, "each page listed once");
});

test("each done page names a journey that tests it, and its old address opens it", () => {
  const patterns = oldAddressPatterns();
  const wrong: string[] = [];
  const stem = (a: string): string => (a.split(/[?:]/)[0] ?? "").replace(/\/$/, "");
  for (const p of pages.filter((x) => x.status === "done")) {
    const file = `journeys/${p.journey}.test.ts`;
    if (p.journey === "" || !existsSync(file)) {
      wrong.push(`${p.name}: no journey ${file}`);
      continue;
    }
    const text = readFileSync(file, "utf8");
    const room = `/${p.here.split("/")[1] ?? ""}`;
    const opens = [stem(p.here), stem(p.old), room].some(
      (a) => a.length > 1 && (text.includes(`"${a}`) || text.includes(`\`${a}`)),
    );
    if (!opens && stem(p.here) !== "") wrong.push(`${p.name}: ${file} never opens ${p.here}`);
    const sample = p.old.replace(/:id/g, "12").replace(/:tag/g, "water");
    if (p.old !== p.here && !patterns.some((r) => r.test(sample))) {
      wrong.push(`${p.name}: ${p.old} is not in OLD_ADDRESSES`);
    }
  }
  assert.deepEqual(wrong, []);
});

test("the next page is the first one to do, and its task carries the rules", () => {
  // Once every page is built, the task is checked on a page set back to "to do".
  const first = waiting(pages)[0] ?? { ...(pages[0] as Page), status: "to do" };
  assert.equal(first.status, "to do");
  const task = taskFor(first, "/nowhere");
  assert.match(task, /OLD_ADDRESSES/);
  assert.match(task, /GATE PASSED/);
  assert.match(task, /Rules every task follows/);
  assert.match(task, /clone it there first/);
  assert.equal(roomFor("admin/users/index"), "admin");
  assert.equal(roomFor("master_admin/chat_threads/show"), "assistants");
  assert.equal(roomFor("gigs/my_accepted"), "bartering");
  const fresh = pages.map((p) => ({ ...p, status: "to do" }));
  assert.equal(waiting(fresh, "people and profiles")[0]?.area, "People and profiles");
});

test("the status page counts the list, and notes tasks change only their notes file", () => {
  const html = statusPage(pages, "now");
  const left = pages.filter((p) => p.status === "to do" || p.status === "partly").length;
  assert.ok(html.includes(`<b>${left} pages left to build</b>`));
  const admin = pages.find((p) => p.name.startsWith("dashboards/") && p.status !== "done");
  assert.ok(admin !== undefined);
  const task = prepTaskFor(admin, "../Needpedia");
  assert.ok(task.includes(`Write one file, ${prepFile(admin)}, and nothing else.`));
  assert.ok(taskFor(admin, "../Needpedia").includes("Looks do not matter on admin"));
});

test("an area starting with ! picks every other area", () => {
  const fresh = pages.map((p) => ({ ...p, status: "to do" }));
  const notAdmin = waiting(fresh, "!admin");
  assert.ok(notAdmin.length > 0);
  assert.ok(notAdmin.every((p) => !p.area.toLowerCase().includes("admin")));
  assert.equal(notAdmin.length + waiting(fresh, "admin").length, waiting(fresh).length);
});

test("a retry gets the next branch name and is told what the earlier try's check said", () => {
  assert.equal(
    nextTryName("rebuild/dashboards-gig", "rebuild/dashboards-gig"),
    "rebuild/dashboards-gig-2",
  );
  assert.equal(
    nextTryName("rebuild/dashboards-gig-2", "rebuild/dashboards-gig"),
    "rebuild/dashboards-gig-3",
  );
  const failed = earlierTryNote("rebuild/dashboards-gig", true, "x\nInternal Server Error");
  assert.match(failed, /git show rebuild\/dashboards-gig/);
  assert.match(failed, /Internal Server Error/);
  assert.match(
    earlierTryNote("rebuild/dashboards-comment", false, ""),
    /Build the page from the start/,
  );
});

test("the full roadmap has a row for every page, with links, and each post type", () => {
  const html = roadmapPage(pages, "now");
  assert.equal([...html.matchAll(/<tr class="/g)].length, pages.length);
  assert.ok(html.includes('href="https://needpedia.org/posts/179/edit"'));
  assert.ok(html.includes('href="https://l.needpedia.org/posts/179/edit"'));
  assert.ok(html.includes("app/dashboards/comment_dashboard.rb"));
  assert.ok(html.includes("examples/admin.html#comments-list"));
  for (const t of ["subject", "problem", "idea", "layer", "social_media"])
    assert.ok(html.includes(`posts/new?post_type=${t}`), t);
  for (const n of [179, 197, 298, 125, 618, 183, 34, 311, 434, 43, 45]) {
    assert.ok(html.includes(`href="https://needpedia.org/posts/${n}"`), `example ${n}`);
    assert.ok(html.includes(`href="https://l.needpedia.org/posts/${n}"`), `NP Light ${n}`);
  }
  assert.equal(exampleAddress("/gigs/:id/edit"), "/gigs/2/edit");
  assert.equal(exampleAddress("/admin/users/:id"), null);
});
