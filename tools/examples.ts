// Fills a fresh copy with example posts, people and a group, so every feature has something
// to look at and test. Uses the site's own pages, like a person would. Runs once: if the
// example person "ada" already exists, it does nothing.
// Use: node tools/examples.ts ADDRESS   (for example the local address of copy A)
import { randomBytes } from "node:crypto";

const base = (process.argv[2] ?? "http://localhost:8801").replace(/\/$/, "");

type Person = { name: string; jar: Map<string, string> };

async function send(p: Person, path: string, form: Record<string, string>): Promise<string> {
  const cookie = [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie },
    body: new URLSearchParams(form).toString(),
  });
  for (const line of r.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const at = (pair ?? "").indexOf("=");
    if (at > 0) p.jar.set((pair ?? "").slice(0, at), (pair ?? "").slice(at + 1));
  }
  return r.headers.get("location") ?? "";
}

async function person(name: string): Promise<Person | null> {
  const p: Person = { name, jar: new Map() };
  const password = randomBytes(18).toString("base64url");
  const to = await send(p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password,
  });
  return to.endsWith("/posts") ? p : null;
}

async function post(
  p: Person,
  type: string,
  title: string,
  body: string,
  parent = "",
  layer = "",
): Promise<string> {
  const to = await send(p, "/posts/new", { type, parent, layer, title, body });
  const id = to.split("/").pop() ?? "";
  if (!/^[0-9a-z]{26}$/.test(id)) throw new Error(`Could not post "${title}"`);
  return id;
}

const ada = await person("ada");
if (ada === null) {
  console.log("Examples are already in place.");
  process.exit(0);
}
const ben = await person("ben");
const cleo = await person("cleo");
if (ben === null || cleo === null) throw new Error("Could not make the example people");

const housing = await post(
  ada,
  "subject",
  "Housing in Portland",
  "Everything about keeping people housed in Portland. #PDX #housing\n\n" +
    "This is an example Subject. Problems sit under it, and ideas sit under each problem.",
);
const rent = await post(
  ada,
  "problem",
  "Rents are rising faster than wages",
  "Many renters spend more than half their pay on rent. #PDX\n\n" +
    "This is an example Problem. Its ideas are ranked by their ratings.",
  housing,
);
const trust = await post(
  ben,
  "idea",
  "Community land trusts",
  "A nonprofit owns the land and keeps homes on it affordable for good. #housing",
  rent,
);
const union = await post(
  cleo,
  "idea",
  "A tenant union hotline",
  "One phone number where renters get help with notices and repairs.",
  rent,
);
const vouchers = await post(ada, "idea", "Bigger rent vouchers", "Raise voucher amounts.", rent);
await post(
  cleo,
  "layer",
  "I was priced out of my building",
  "My rent went up 30 percent in one year, so I moved in with family.",
  rent,
  "lived",
);
await post(
  ben,
  "layer",
  "What the numbers say",
  "Median rent in the area rose much faster than median income over the last decade.",
  rent,
  "expert",
);
await post(
  ada,
  "layer",
  "Talking with landlords",
  "When I feel worried about rent, I need stability. Would you be willing to talk about a lease?",
  rent,
  "nvc",
);
await post(ben, "layer", "Where to start?", "Which of these ideas could start this year?", trust);

const food = await post(
  ben,
  "subject",
  "Food access",
  "Making sure everyone can get healthy food. #food #PDX",
);
const deserts = await post(
  ben,
  "problem",
  "Some neighborhoods have no grocery store",
  "People without cars travel an hour for fresh food.",
  food,
);
await post(
  cleo,
  "idea",
  "Neighborhood food co-ops",
  "Members run a small store together. #food",
  deserts,
);
await post(
  cleo,
  "quick",
  "Free fruit tree map",
  "A quick share: there are dozens of public fruit trees around #PDX. Example Quick share post.",
);

// Ratings: the land trust idea ranks first, then the hotline, then vouchers.
for (const [who, id, score] of [
  [ada, trust, "5"],
  [cleo, trust, "4"],
  [ada, union, "4"],
  [ben, union, "3"],
  [ben, vouchers, "2"],
] as const) {
  await send(who, `/reactions/${id}/rate`, { score });
}
await send(ben, `/reactions/${trust}/like`, {});
await send(cleo, `/reactions/${trust}/like`, {});
await send(ada, `/reactions/${union}/lol`, {});
await send(cleo, `/reactions/${vouchers}/flag`, { reason: "Example flag: is this a duplicate?" });

await send(ben, `/posts/${rent}/comment`, { body: "Example comment: thanks for starting this." });
await send(cleo, `/posts/${rent}/comment`, { body: "I can share more of my story here." });

// An edit, so the history page has two versions, and notices for ada.
await send(ben, `/posts/${rent}/edit`, {
  title: "Rents are rising faster than wages",
  body:
    "Many renters spend more than half their pay on rent. #PDX\n\n" +
    "This is an example Problem. Its ideas are ranked by their ratings. (Edited by ben.)",
});

const groupTo = await send(ada, "/groups/new", {
  name: "PDX Tenants",
  about: "An example group. Renters in Portland helping each other. Joining needs a yes.",
  join: "request",
});
const groupId = groupTo.split("/").pop() ?? "";
await send(ben, `/groups/${groupId}/join`, {});
await send(cleo, `/groups/${groupId}/join`, {});
const openTo = await send(ben, "/groups/new", {
  name: "Food Growers",
  about: "An example open group: anyone can join at once.",
  join: "open",
});
await send(cleo, `/groups/${openTo.split("/").pop() ?? ""}/join`, {});

console.log("Example posts, people and groups are in place.");
