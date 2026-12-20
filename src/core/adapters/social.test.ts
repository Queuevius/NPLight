// Tests for posting on social media too (LNP47): the keys file, and how a post is cut to fit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIMITS, MOST_PIECES, piecesFor, postAddress, readKeys, shortPiece } from "./social.ts";

const LINK = postAddress("needpedia.org", "1234");

test("the keys file names the places, and skips X and unknown lines", () => {
  const keys = readKeys(
    [
      "# a note",
      "mastodon https://mastodon.social/ TOKEN1",
      "bluesky @clearcrow.bsky.social abcd-efgh",
      "night facebook",
      "night x",
      "night mastodon",
      "twitter someone key",
    ].join("\n"),
  );
  assert.deepEqual(
    keys.places.map((p) => `${p.platform} ${p.night}`),
    ["mastodon false", "bluesky false", "facebook true"],
  );
  assert.equal(keys.mastodon?.host, "mastodon.social");
  assert.equal(keys.bluesky?.handle, "clearcrow.bsky.social");
});

test("a post that fits goes whole, with the link", () => {
  assert.equal(LINK, "https://needpedia.org/posts/1234");
  assert.deepEqual(piecesFor("bluesky", "Hello", LINK), [`Hello\n\n${LINK}`]);
});

test("a long post becomes a marked thread on Mastodon and Bluesky, each within the limit", () => {
  const text = Array.from({ length: 150 }, (_, i) => `word${i}`).join(" ");
  for (const platform of ["mastodon", "bluesky"] as const) {
    const pieces = piecesFor(platform, text, LINK);
    assert.ok(pieces !== null && pieces.length >= 2 && pieces.length <= MOST_PIECES);
    assert.ok(pieces.every((p) => p.length <= LIMITS[platform]));
    assert.ok((pieces[0] ?? "").endsWith(`(1/${pieces.length})\n\n${LINK}`));
    const back = pieces.map((p) => p.replace(/ \(\d\/\d\)(\n\n\S+)?$/, "")).join(" ");
    assert.equal(back, text);
  }
});

test("too long for a thread, or a platform without threads: a short version is needed", () => {
  const huge = "a ".repeat(3000);
  assert.equal(piecesFor("bluesky", huge, LINK), null);
  assert.equal(piecesFor("linkedin", "b ".repeat(2000), LINK), null);
  const short = shortPiece("bluesky", "c ".repeat(400), LINK);
  assert.ok(short.length <= LIMITS.bluesky);
  assert.ok(short.endsWith(`\n\n${LINK}`));
});
