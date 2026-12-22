// How a post Yvonne wrote is read out of her answer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { draftsIn, withoutDrafts } from "./write-post.tsx";

const head = "[[write-post: type=idea; under=needpedia.org/posts/48; tags=water, parks;";
const answer = `Here it is:\n${head} title=Rain; gardens]]\nDig.\n\nPlant.\n[[/write-post]]\nOK?`;

test("a written post is cut out with its kind, place, tags and title", () => {
  const [before, post, after] = draftsIn(answer);
  assert.deepEqual(before, { text: "Here it is:" });
  assert.deepEqual(post, {
    draft: {
      type: "idea",
      under: "48",
      tags: "water, parks",
      title: "Rain; gardens",
      body: "Dig.\n\nPlant.",
    },
  });
  assert.deepEqual(after, { text: "OK?" });
  assert.equal(withoutDrafts(answer).includes("[["), false);
  assert.deepEqual(draftsIn("Just words"), [{ text: "Just words" }]);
});
