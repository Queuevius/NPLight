// Jolty's small pieces (LNP50): reading the AI's reply, the post's text (linked name, -Jolty),
// new sessions from GitHub, the Nexus article list, a page's words, Portland's day, what to cover.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  articlePaths,
  pageWords,
  portlandNow,
  readReply,
  newSessions,
  postHtml,
  worthCovering,
  JOLTY_FACTS,
  NAME_MASTER_ADMINS,
} from "./jolty.tsx";

test("the AI's reply gives a title and a post", () => {
  assert.deepEqual(readReply("# Title: A good day\n\nWe did a thing."), {
    title: "A good day",
    body: "We did a thing.",
  });
  assert.equal(readReply("   "), null);
});

test("a post names the person with a link to their Wall, and ends with -Jolty", () => {
  const who = { id: "p1", name: "Tony" };
  assert.equal(
    postHtml("Go Tony!\n\n-Jolty", who, null, "j1"),
    '<p>Go <a href="/posts/wall?uuid=p1">Tony</a>!</p><p><a href="/posts/wall?uuid=j1">-Jolty</a></p>',
  );
  assert.equal(
    postHtml("A <great> day", who, { href: "/posts/l2", title: "Gardens" }, "j1"),
    '<p>A &lt;great&gt; day</p><p>Made by <a href="/posts/wall?uuid=p1">Tony</a>.</p>' +
      '<p>The post: <a href="/posts/l2">Gardens</a></p><p><a href="/posts/wall?uuid=j1">-Jolty</a></p>',
  );
});

test("new build sessions come from GitHub's commits, newer ones only", () => {
  const json = JSON.stringify([
    { commit: { message: "LNP51: maps for groups", author: { date: "2026-12-22T10:00:00Z" } } },
    { commit: { message: "LNP50b: Jolty answers", author: { date: "2026-12-20T10:00:00Z" } } },
    { commit: { message: "Box: tidy", author: { date: "2026-12-19T10:00:00Z" } } },
  ]);
  assert.deepEqual(newSessions(json), [
    { key: "LNP51", day: "2026-12-22", words: "maps for groups" },
  ]);
  assert.deepEqual(newSessions("not json"), []);
});

test("the article list keeps plain article paths only", () => {
  const list = "articles/a.html\n/articles/b.txt\n../secret.html\narticles/c.md\narticles/a.html\n";
  assert.deepEqual(articlePaths(list), ["articles/a.html", "articles/b.txt"]);
});

test("a page's words leave out scripts and tags", () => {
  assert.equal(pageWords("<script>x()</script><h1>Hi</h1><p>A &amp; B</p>"), "Hi A & B");
});

test("Portland's day and hour", () => {
  assert.deepEqual(portlandNow(new Date("2026-12-21T17:30:00Z")), { day: "2026-12-21", hour: 9 });
});

test("test posts and very short ones are not covered", () => {
  assert.equal(worthCovering("image test", "x".repeat(200)), false);
  assert.equal(worthCovering("Hi", "short"), false);
  assert.equal(worthCovering("Tool library", "x".repeat(100)), true);
});

// LNP51: Jolty knows how to reach Needpedia, and leaves master admins unnamed for now.
test("Jolty's answers carry Needpedia's contact, and master admins go unnamed", () => {
  assert.match(JOLTY_FACTS, /Info@Needpedia\.org/);
  assert.equal(NAME_MASTER_ADMINS, false);
});
