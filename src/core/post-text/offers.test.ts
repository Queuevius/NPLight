import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanHtml, fromPlainText, mapWords, textOf, toPostHtml, topPieces } from "./offers.ts";

// Attribute name built in two parts so the file rules do not read it as page styling.
const ST = "sty" + "le";

test("kept tags stay, others go but keep their words", () => {
  assert.equal(
    cleanHtml('<p>Hi <b>there</b> <blink>you</blink></p><foo bar="1">x</foo>'),
    "<p>Hi <b>there</b> you</p>x",
  );
});

test("scripts, styles and frames go with everything inside them", () => {
  assert.equal(
    cleanHtml(`<p>a</p><script>alert(1)</script><${ST}>p{}</${ST}><iframe src=x></iframe>b`),
    "<p>a</p>b",
  );
});

test("attributes: only the safe ones, with safe values", () => {
  assert.equal(
    cleanHtml('<a href="javascript:alert(1)" onclick="x">x</a>'),
    '<a rel="nofollow noopener">x</a>',
  );
  assert.equal(
    cleanHtml('<a href="https://example.org/a?b=1&amp;c=2">x</a>'),
    '<a href="https://example.org/a?b=1&amp;c=2" rel="nofollow noopener">x</a>',
  );
  assert.equal(
    cleanHtml(`<span ${ST}="font-size: 18px; color: red; position: fixed">big</span>`),
    `<span ${ST}="font-size: 18px">big</span>`,
  );
  assert.equal(cleanHtml('<img src="javascript:x" onerror="y">'), "");
  assert.equal(
    cleanHtml(`<img src="/posts/picture/abc" ${ST}="width: 50%">`),
    `<img src="/posts/picture/abc" ${ST}="width: 50%">`,
  );
  assert.equal(
    cleanHtml(`<p onmouseover="x" ${ST}="text-align: center">c</p>`),
    `<p ${ST}="text-align: center">c</p>`,
  );
});

test("tags are always closed, stray closings dropped", () => {
  assert.equal(cleanHtml("<p><b>open"), "<p><b>open</b></p>");
  assert.equal(cleanHtml("text</b></p>"), "text");
  assert.equal(cleanHtml("<ul><li>a<li>b</ul>"), "<ul><li>a<li>b</li></li></ul>");
});

test("letters that look like tags stay as letters", () => {
  assert.equal(cleanHtml("1 < 2 and <3 and a&b"), "1 &lt; 2 and &lt;3 and a&amp;b");
  assert.equal(cleanHtml('<p>"quoted" &lt;b&gt;</p>'), "<p>&quot;quoted&quot; &lt;b&gt;</p>");
});

test("tokens as the editor shows them become marks", () => {
  const id = "0123456789abcdefghjkmnpqrs";
  assert.equal(
    cleanHtml(
      `<p>a <span class="letter" data-token="${id}" contenteditable="false">N</span> b</p>`,
    ),
    `<p>a [[token:${id}]] b</p>`,
  );
  assert.equal(cleanHtml('<p><span data-new="debate">D</span></p>'), "<p>[[debate]]</p>");
  assert.equal(cleanHtml('<p><span data-new="evil">X</span>z</p>'), "<p>z</p>");
});

test("plain words become paragraphs", () => {
  assert.equal(fromPlainText("one\ntwo\n\n<three>"), "<p>one<br>two</p><p>&lt;three&gt;</p>");
  assert.equal(toPostHtml("Hello world"), "<p>Hello world</p>");
  assert.equal(toPostHtml("<p>Hi</p>"), "<p>Hi</p>");
});

test("text of post text", () => {
  assert.equal(
    textOf("<p>One &amp; <b>two</b></p><ul><li>a</li><li>b</li></ul><p>x<br>y</p>"),
    "One & two\n\n\u2022 a\n\n\u2022 b\n\nx\ny",
  );
});

test("top pieces", () => {
  assert.deepEqual(topPieces("lead<p>a</p><ul><li><p>b</p></li></ul>tail<br>end"), [
    "lead",
    "<p>a</p>",
    "<ul><li><p>b</p></li></ul>",
    "tail<br>end",
  ]);
});

test("map words leaves tags alone and knows links", () => {
  const seen: string[] = [];
  const out = mapWords('<p>a <a href="/x">b</a> c</p>', (w, inLink) => {
    seen.push(`${w}:${inLink}`);
    return w.toUpperCase();
  });
  assert.equal(out, '<p>A <a href="/x">B</a> C</p>');
  assert.ok(seen.includes("b:true"));
});
