// Checks for the theme's page frame and building blocks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Button, Field, LinkButton, Page, VIEWS, dirFor, viewFor } from "./offers.tsx";

type Renderable = { toString(): string | Promise<string> };
async function html(node: unknown): Promise<string> {
  return await (node as Renderable).toString();
}

test("dirFor finds right to left languages", () => {
  for (const lang of ["ar", "fa", "he", "ur", "ps", "sd", "ug", "yi", "ckb", "dv"]) {
    assert.equal(dirFor(lang), "rtl", lang);
  }
  assert.equal(dirFor("ur-PK"), "rtl");
  assert.equal(dirFor("ar-EG"), "rtl");
});

test("dirFor leaves the rest left to right", () => {
  for (const lang of ["en", "fr", "de", "en-US", "zh", "ja"]) {
    assert.equal(dirFor(lang), "ltr", lang);
  }
});

test("Page sets language, direction and stylesheets", async () => {
  const out = await html(Page({ title: "Home", lang: "ur", look: "rich", children: "Hi" }));
  assert.match(out, /<html lang="ur" dir="rtl"/);
  assert.match(out, /<meta charset="utf-8"\/>/);
  assert.match(out, /name="viewport"/);
  assert.match(out, /<title>Home - Needpedia<\/title>/);
  const theme = out.indexOf("/theme/theme.css");
  const fonts = out.indexOf("/theme/fonts.css");
  const light = out.indexOf("/theme/look-light.css");
  const rich = out.indexOf("/theme/look-rich.css");
  assert.ok(theme !== -1 && fonts !== -1 && light !== -1 && rich !== -1);
  assert.ok(theme < fonts && fonts < light && light < rich);
  assert.match(out, /<main>Hi<\/main>/);
});

test("Page keeps the rich layer out of the light look", async () => {
  const out = await html(Page({ title: "Home", lang: "en", look: "light" }));
  assert.equal(out.includes("look-rich.css"), false);
});

test("Page sets data-mode to light unless mode is dark", async () => {
  const light = await html(Page({ title: "Home", lang: "en", look: "light" }));
  assert.match(light, /data-mode="light"/);
  const dark = await html(Page({ title: "Home", lang: "en", look: "light", mode: "dark" }));
  assert.match(dark, /data-mode="dark"/);
});

test("Page sets data-mode to dark only when mode is exactly dark", async () => {
  const out = await html(
    Page({ title: "Home", lang: "en", look: "light", mode: "light" as "light" }),
  );
  assert.match(out, /data-mode="light"/);
  assert.equal(out.includes('data-mode="dark"'), false);
});

test("Page sets data-view from the view name, plain by default", async () => {
  const plain = await html(Page({ title: "Home", lang: "en", look: "light" }));
  assert.match(plain, /data-view="plain"/);
  const readouts = await html(Page({ title: "Home", lang: "en", look: "light", view: "readouts" }));
  assert.match(readouts, /data-view="readouts"/);
});

test("Page ignores an unknown view name", async () => {
  const out = await html(Page({ title: "Home", lang: "en", look: "light", view: "not-a-view" }));
  assert.match(out, /data-view="plain"/);
  assert.equal(out.includes("view-not-a-view.css"), false);
});

test("Page leaves the plain view's stylesheet out", async () => {
  const out = await html(Page({ title: "Home", lang: "en", look: "light", view: "plain" }));
  assert.equal(out.includes("view-plain.css"), false);
});

test("Page loads the picked view's stylesheet", async () => {
  const out = await html(Page({ title: "Home", lang: "en", look: "light", view: "readouts" }));
  assert.equal(out.includes("/theme/view-readouts.css"), true);
});

test("Page leaves fonts.css out when fonts is device", async () => {
  const out = await html(Page({ title: "Home", lang: "en", look: "light", fonts: "device" }));
  assert.equal(out.includes("/theme/fonts.css"), false);
  assert.equal(out.includes("/theme/theme.css"), true);
  assert.equal(out.includes("/theme/look-light.css"), true);
});

test("Page keeps fonts.css when fonts is site", async () => {
  const out = await html(Page({ title: "Home", lang: "en", look: "light", fonts: "site" }));
  assert.equal(out.includes("/theme/fonts.css"), true);
});

test("viewFor returns the name only when it is a known view", () => {
  assert.equal(viewFor("plain"), "plain");
  assert.equal(viewFor("readouts"), "readouts");
  assert.equal(viewFor(undefined), "plain");
  assert.equal(viewFor(""), "plain");
  assert.equal(viewFor("nope"), "plain");
  assert.equal(viewFor("../secret"), "plain");
});

test("VIEWS holds exactly plain and readouts", () => {
  assert.deepEqual(VIEWS, [
    { key: "plain", label: "Plain", moving: false, light: true },
    { key: "readouts", label: "Screen readouts", moving: true, light: false },
  ]);
});

test("Button carries a submit type and a kind class", async () => {
  const out = await html(Button({ label: "Save" }));
  assert.match(out, /type="submit"/);
  assert.match(out, /class="button button-main"/);
  assert.match(out, />Save</);
});

test("Button kind and name are passed through", async () => {
  const out = await html(Button({ label: "Delete", kind: "danger", name: "act", value: "del" }));
  assert.match(out, /class="button button-danger"/);
  assert.match(out, /name="act"/);
  assert.match(out, /value="del"/);
});

test("Button escapes its label", async () => {
  const out = await html(Button({ label: "<b>bold</b>" }));
  assert.equal(out.includes("<b>bold</b>"), false);
  assert.match(out, /&lt;b&gt;bold&lt;\/b&gt;/);
});

test("LinkButton accepts a site path and a web address", async () => {
  const path = await html(LinkButton({ href: "/about", label: "About" }));
  assert.match(path, /href="\/about"/);
  assert.match(path, /class="button button-main"/);
  const web = await html(
    LinkButton({ href: "https://example.com/x", label: "Out", kind: "plain" }),
  );
  assert.match(web, /href="https:\/\/example.com\/x"/);
  assert.match(web, /class="button button-plain"/);
});

test("LinkButton refuses unsafe addresses", () => {
  assert.throws(() => LinkButton({ href: "javascript:alert(1)", label: "x" }));
  assert.throws(() => LinkButton({ href: "data:text/html,hi", label: "x" }));
  assert.throws(() => LinkButton({ href: "//evil.com", label: "x" }));
  assert.throws(() => LinkButton({ href: "ftp://evil.com", label: "x" }));
  assert.throws(() => LinkButton({ href: "relative/path", label: "x" }));
});

test("Field wires label and input together", async () => {
  const out = await html(Field({ label: "Email", name: "email", type: "email", value: "a@b.c" }));
  assert.match(out, /class="field"/);
  assert.match(out, /for="field-email"/);
  assert.match(out, /id="field-email"/);
  assert.match(out, /name="email"/);
  assert.match(out, /type="email"/);
  assert.match(out, /value="a@b.c"/);
});

test("Field defaults to a text box", async () => {
  const out = await html(Field({ label: "Name", name: "full_name" }));
  assert.match(out, /type="text"/);
  assert.match(out, /id="field-full_name"/);
});

test("Field refuses a bad name", () => {
  assert.throws(() => Field({ label: "x", name: "Bad Name" }));
  assert.throws(() => Field({ label: "x", name: "UPPER" }));
  assert.throws(() => Field({ label: "x", name: "dot.name" }));
});
