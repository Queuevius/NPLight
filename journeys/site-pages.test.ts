// Opens the old footer pages (Contact Us, About Us, Terms of Service, Privacy, Careers) at their
// needpedia.org addresses, signed out, and follows the footer's links the way a person would.
import { test } from "node:test";
import assert from "node:assert/strict";
import { startRig } from "../tools/rig.ts";

test("the footer pages open with the old site's words", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const open = async (path: string) => {
    const r = await fetch(base + path);
    assert.equal(r.status, 200, path);
    return r.text();
  };
  try {
    // The footer on every page links to all five.
    const home = await open("/posts");
    for (const [path, label] of [
      ["/contact_us", "Contact Us"],
      ["/about_us", "About Us"],
      ["/terms", "Terms of Service"],
      ["/privacy", "Privacy"],
      ["/careers", "Careers"],
    ]) {
      assert.ok(home.includes(`<a href="${path}">${label}</a>`), `footer link ${label}`);
    }

    let page = await open("/contact_us");
    assert.match(page, /<b>Contact Us<\/b>/);
    assert.match(page, /Needpedia@gmail\.com/);

    page = await open("/about_us");
    assert.match(page, /<b>About Needpedia<\/b>/);
    assert.match(page, /Our\s+Mission/);
    assert.match(page, /Anthony\s+Brasher/);
    assert.match(page, /Lotte\s+Bergtel-Schleif/);
    assert.match(page, /src="\/site-pages\/picture\/founder"/);
    const missing = await fetch(`${base}/site-pages/picture/nobody`);
    assert.equal(missing.status, 404);

    page = await open("/terms");
    assert.match(page, /<b>Terms of Service<\/b>/);
    assert.match(page, /ACCEPTANCE\s+OF\s+TERMS/);
    assert.match(page, /<ol type="a">/);

    page = await open("/privacy");
    assert.match(page, /<b>Privacy Policy<\/b>/);
    assert.match(page, /INTRODUCTION/);
    assert.match(page, /COLLECTION\s+OF\s+YOUR\s+INFORMATION/);

    page = await open("/careers");
    assert.match(page, /<b>Careers at Needpedia<\/b>/);
    assert.match(page, /Volunteer\s+Opportunities/);
    assert.match(page, /Government-Required Posters/);
    assert.match(page, /target="_blank" rel="noopener">EEOC: Know Your Rights<\/a>/);
  } finally {
    await rig.stop();
  }
});
