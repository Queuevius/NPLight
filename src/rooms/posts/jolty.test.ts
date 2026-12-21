// Jolty's small pieces (LNP50): reading the AI's reply, the sign-off, the Nexus article list,
// a page's words, Portland's day and what is worth covering.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  articlePaths,
  pageWords,
  portlandNow,
  readReply,
  signed,
  worthCovering,
} from "./jolty.tsx";

test("the AI's reply gives a title and a post", () => {
  assert.deepEqual(readReply("# Title: A good day\n\nWe did a thing."), {
    title: "A good day",
    body: "We did a thing.",
  });
  assert.equal(readReply("   "), null);
});

test("every post ends with -Jolty, once", () => {
  assert.equal(signed("Hello"), "Hello\n\n-Jolty");
  assert.equal(signed("Hello\n\n-Jolty"), "Hello\n\n-Jolty");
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
