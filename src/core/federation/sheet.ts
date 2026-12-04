// The shared sheet: one vocabulary every Needpedia copy uses for the extras on a post, as a
// JSON-LD context. Basic readers (Mastodon and friends) skip these fields; Needpedia copies
// read them. A filled slot never changes meaning. x1 to x10 are blank on purpose, for features
// nobody has thought of yet: a copy tries a new field under its own prefix first, and once two
// copies use it and its meaning is written down, the sheet's keepers give it the next blank slot.

export const NP_NS = "https://needpedia.org/ns#";
export const SHEET_PATH = "/ns";
export const SHEET_VERSION = 1;

// The kinds of post, as basic readers will show them.
export const POST_TYPES = [
  "Subject",
  "Problem",
  "Idea",
  "Have",
  "Want",
  "Map",
  "Quick share",
  "Social",
] as const;

// The filled slots. Slots holding a link to something are marked as links.
export const SLOTS = [
  "postType",
  "parent",
  "layer",
  "version",
  "vibeMeter",
  "tokens",
  "taskCard",
  "barter",
  "place",
  "impact",
] as const;
const LINKS = ["parent", "layer", "taskCard", "impact"];

// The blank slots, x1 to x10.
export const BLANK_SLOTS = ["x1", "x2", "x3", "x4", "x5", "x6", "x7", "x8", "x9", "x10"] as const;

// A fresh copy of the sheet each time, so nothing can change the one every copy serves.
export function sheet(): { "@context": Record<string, unknown> } {
  const context: Record<string, unknown> = { np: NP_NS };
  for (const slot of SLOTS) {
    context[slot] = LINKS.includes(slot) ? { "@id": `np:${slot}`, "@type": "@id" } : `np:${slot}`;
  }
  for (const slot of BLANK_SLOTS) context[slot] = `np:${slot}`;
  return { "@context": context };
}
