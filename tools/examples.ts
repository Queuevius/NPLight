// Fills a fresh copy with example posts, people and a group, so every feature has something
// to look at and test. Uses the site's own pages, like a person would. Runs once: if the
// example person "ada" already exists, it does nothing.
// Use: node tools/examples.ts ADDRESS   (for example the local address of copy A)
import { randomBytes } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";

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
  const password = `Aa1!${randomBytes(18).toString("base64url")}`;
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
  if (!/^(?:[0-9a-z]{26}|[a-z]{0,4}[0-9]{1,15})$/.test(id))
    throw new Error(`Could not post "${title}"`);
  return id;
}

// Sends a form with files, such as a post with pictures.
async function sendFiles(
  p: Person,
  path: string,
  fields: Record<string, string>,
  files: { name: string; bytes: Uint8Array; type: string }[],
): Promise<string> {
  const cookie = [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (const f of files)
    form.append("pictures", new Blob([f.bytes.slice()], { type: f.type }), f.name);
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { cookie },
    body: form,
  });
  return r.headers.get("location") ?? "";
}

// The page at a path, as this person sees it.
async function page(p: Person, path: string): Promise<string> {
  const cookie = [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");
  return (await fetch(base + path, { headers: { cookie } })).text();
}

// A small PNG picture: stripes of one color on a lighter one.
function png(r: number, g: number, b: number): Uint8Array {
  const w = 240;
  const h = 160;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const stripe = Math.floor((x + y) / 20) % 2 === 0;
      const at = y * (w * 3 + 1) + 1 + x * 3;
      raw[at] = stripe ? r : 255 - (255 - r) / 3;
      raw[at + 1] = stripe ? g : 255 - (255 - g) / 3;
      raw[at + 2] = stripe ? b : 255 - (255 - b) / 3;
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 8;
  head[9] = 2;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return new Uint8Array(
    Buffer.concat([
      sig,
      chunk("IHDR", head),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

// Second batch (NP39): the Subject page features. Runs once: skipped when "dana" exists.
// Third batch (NP39 part 2): tokens placed while editing, and speaking as a group from the top
// bar, for copies that already had the second batch. Runs once: skipped when "gus" exists.
// Map examples: two Geomaxing posts by Mila, one in Portland with a comment and one in Lagos,
// so the map pages have pins. Runs once: skipped when "mila" exists.
async function mapExamples(): Promise<void> {
  const mila = await person("mila");
  if (mila === null) {
    console.log("Map examples are already in place.");
    return;
  }
  const park = await send(mila, "/posts/new", {
    type: "geomaxing",
    title: "Community garden at Laurelhurst",
    body: "Example Geomaxing post: turn the empty corner lot into a shared garden. #PDX",
    lat: "45.5226",
    long: "-122.6260",
  });
  await send(mila, "/posts/new", {
    type: "geomaxing",
    title: "Shade trees for the market",
    body: "Example Geomaxing post: plant trees along the market road.",
    lat: "6.4541",
    long: "3.3947",
  });
  const number = park.split("/").pop() ?? "";
  await send(mila, `/posts/${number}/comment`, { body: "Example comment on a map post." });
  console.log(`Map examples are in place: /posts/geo_maxing_posts and /posts/${number}/map`);
}

// Wall examples: Wren's own Social media post and one Yara put on Wren's Wall, with a comment.
async function wallExamples(): Promise<void> {
  const wren = await person("wren");
  if (wren === null) {
    console.log("Wall examples are already in place.");
    await mapExamples();
    return;
  }
  const yara = await person("yara");
  if (yara === null) throw new Error("Could not make the Wall example people");
  const wallOf = async (name: string) => {
    const r = await fetch(`${base}/posts/by/${name}`, { redirect: "manual" });
    return new URL(r.headers.get("location") ?? "/", base).searchParams.get("uuid") ?? "";
  };
  const mine = await send(wren, "/posts/new", {
    type: "social",
    title: "Hello from my Wall",
    body: "Example Social media post on my own Wall. #PDX",
  });
  const id = mine.split("#post-").pop() ?? "";
  await send(yara, "/posts/new", {
    type: "social",
    uuid: await wallOf("wren"),
    title: "Hi Wren",
    body: "Example Social media post Yara put on Wren's Wall.",
  });
  await send(yara, `/posts/${id}/comment`, { body: "Example comment on a Wall post." });
  console.log("Wall examples are in place: /posts/by/wren");
  await mapExamples();
}

async function editModeExamples(): Promise<void> {
  const gus = await person("gus");
  if (gus === null) {
    console.log("Edit-mode token examples are already in place.");
    await wallExamples();
    return;
  }
  const hana = await person("hana");
  if (hana === null) throw new Error("Could not make the third example people");
  let body =
    "Example Subject for tokens. Press Edit, then N, ? or D above the text box to drop a token " +
    "where the cursor is. Saving opens the token's page to write it. #PDX";
  const to = await send(gus, "/posts/new", {
    type: "subject",
    title: "Bike lanes on every street",
    body,
  });
  const id = to.split("/").pop()?.split("?")[0] ?? "";
  const place = async (kind: string, after: string, words: string) => {
    body = body.replace(after, `${after} [[${kind}]]`);
    const at = await send(gus, `/posts/${id}/edit`, { title: "Bike lanes on every street", body });
    const token = at.split("/").pop() ?? "";
    body = body.replace(`[[${kind}]]`, `[[token:${token}]]`);
    await send(gus, `/tokens/${token}/write`, { body: words });
    return token;
  };
  await place(
    "note",
    "Example Subject for tokens.",
    "Example Note: Portland has 400 miles of bikeways.",
  );
  const q = await place(
    "question",
    "where the cursor is.",
    "Example Question: which street first?",
  );
  await send(hana, `/tokens/${q}/reply`, { side: "answer", body: "Division Street." });
  const d = await place(
    "debate",
    "to write it.",
    "Example Debate: protected lanes or painted lanes?",
  );
  await send(hana, `/tokens/${d}/reply`, { side: "for", body: "Protected lanes keep kids safe." });
  const groupTo = await send(gus, "/groups/new", {
    name: "Bike Crew",
    about: "An example open group, used to show speaking as a group from the top bar.",
    join: "open",
  });
  const group = groupTo.split("/").pop() ?? "";
  await send(gus, "/groups/act-as", { group });
  await send(gus, `/posts/${id}/comment`, {
    body: "Example comment written as the Bike Crew group.",
  });
  await send(gus, "/groups/act-as", { group: "" });
  console.log("Edit-mode token examples are in place.");
  await wallExamples();
}

async function subjectExamples(): Promise<void> {
  const dana = await person("dana");
  if (dana === null) {
    console.log("Subject page examples are already in place.");
    await editModeExamples();
    return;
  }
  const eli = await person("eli");
  const fern = await person("fern");
  if (eli === null || fern === null) throw new Error("Could not make the second example people");
  const groupTo = await send(dana, "/groups/new", {
    name: "River Keepers",
    about: "An example open group, used to show posting and commenting as a group.",
    join: "open",
  });
  const group = groupTo.split("/").pop() ?? "";
  await send(eli, `/groups/${group}/join`, {});
  const colors: [number, number, number][] = [
    [37, 99, 235],
    [22, 163, 74],
    [217, 119, 6],
    [190, 24, 93],
    [124, 58, 237],
    [8, 145, 178],
  ];
  const pics = (n: number) =>
    colors.slice(0, n).map(([r, g, b], i) => ({
      name: `river-${i + 1}.png`,
      bytes: png(r, g, b),
      type: "image/png",
    }));
  const filler =
    "Rivers carry rain from the hills through the neighborhoods and out to the sea. " +
    "Along the way they pick up whatever the city leaves on the streets. ";
  const longBody =
    "This is the example Subject page. Every feature copied from needpedia.org has something to try here. " +
    "#PDX #water\n\n" +
    "Storm drains carry street runoff straight into the river. Tokens are pinned to some of these words.\n\n" +
    `${filler.repeat(12)}\n\n` +
    "This part is past the first 2000 letters, so it sits under See more. You found it.";
  const riversTo = await sendFiles(
    dana,
    "/posts/new",
    { type: "subject", title: "Clean rivers in Portland", body: longBody },
    pics(6),
  );
  const rivers = riversTo.split("/").pop()?.split("?")[0] ?? "";
  if (!/^(?:[0-9a-z]{26}|[a-z]{0,4}[0-9]{1,15})$/.test(rivers))
    throw new Error("Could not post the Subject example");
  const runoff = await post(
    eli,
    "problem",
    "Street runoff carries trash into the river",
    "After big rains the river fills with plastic. Example Problem under the example Subject.",
    rivers,
  );
  await post(
    fern,
    "idea",
    "Rain gardens on every block",
    "Plants soak up runoff before it reaches drains.",
    runoff,
  );

  // Sections: objectives, interested people, related content, with replies and a group voice.
  await send(dana, `/sections/${rivers}/objective/add`, {
    body: "Example objective: cut river trash in half by 2030.",
  });
  // eli speaks as the River Keepers group (picked in the top bar), then as himself again.
  await send(eli, "/groups/act-as", { group });
  await send(eli, `/sections/${rivers}/objective/add`, {
    body: "Example objective: a cleanup every month.",
  });
  await send(eli, "/groups/act-as", { group: "" });
  await send(eli, `/sections/${rivers}/interest/add`, {
    body: "I kayak on the Willamette every week and want to help.",
  });
  await send(fern, `/sections/${rivers}/related/add`, {
    body: "Related: the Food access subject has a similar setup.",
  });
  await send(dana, `/posts/${rivers}/resources`, {
    resources: "kayaks, trash grabbers, volunteers",
  });

  // Seven comments, so Load more shows; a reply, a group comment and an edited one.
  for (let i = 1; i <= 7; i++) {
    const who = [dana, eli, fern][i % 3] ?? dana;
    await send(who, `/posts/${rivers}/comment`, { body: `Example comment number ${i}.` });
  }
  await send(eli, "/groups/act-as", { group });
  await send(eli, `/posts/${rivers}/comment`, { body: "Example comment written as a group." });
  await send(eli, "/groups/act-as", { group: "" });

  // Ratings, Lol, share, and tracking choices.
  await send(eli, `/reactions/${rivers}/rate`, { score: "5" });
  await send(fern, `/reactions/${rivers}/rate`, { score: "4" });
  await send(fern, `/reactions/${rivers}/lol`, {});
  await send(eli, `/reactions/${rivers}/share`, {});
  await send(fern, `/notifications/track/${rivers}`, { edits: "yes" });

  // Tokens, placed as on the old site: while editing, N, ? or D drops a token at the cursor;
  // saving opens the token's page, where its writer fills in the words.
  let body = longBody;
  const placeToken = async (p: Person, kind: string, after: string, words: string) => {
    body = body.replace(after, `${after} [[${kind}]]`);
    const to = await send(p, `/posts/${rivers}/edit`, { title: "Clean rivers in Portland", body });
    const id = to.split("/").pop() ?? "";
    body = body.replace(`[[${kind}]]`, `[[token:${id}]]`);
    await send(p, `/tokens/${id}/write`, { body: words });
    return id;
  };
  await placeToken(
    dana,
    "note",
    "carry street runoff",
    "Example Note: Portland has over 50,000 storm drains.",
  );
  const question = await placeToken(
    eli,
    "question",
    "straight into the river.",
    "Example Question: who cleans the storm drains now?",
  );
  await send(fern, `/tokens/${question}/reply`, {
    side: "answer",
    body: "The city's environmental services bureau.",
  });
  await send(dana, `/tokens/${question}/reply`, {
    side: "answer",
    body: "Neighbors can adopt a drain too.",
  });
  const debate = await placeToken(
    fern,
    "debate",
    "Tokens are pinned",
    "Example Debate: should the city fine businesses for runoff?",
  );
  await send(dana, `/tokens/${debate}/reply`, { side: "for", body: "Fines pay for cleanup." });
  await send(eli, `/tokens/${debate}/reply`, { side: "against", body: "Help them fix it first." });
  await send(fern, `/tokens/${debate}/reply`, {
    side: "neutral",
    body: "Start with the biggest sources.",
  });

  // One more edit, so there are several old versions to look at.
  await send(eli, `/posts/${rivers}/edit`, {
    title: "Clean rivers in Portland",
    body: body + " (Edited by eli.)",
  });

  // eli edits one of his comments; fern replies to one of dana's and flags the oldest version.
  const asEli = await page(eli, `/posts/${rivers}`);
  const eliComment = /\/comment\/([0-9a-z]{26})\/edit/.exec(asEli)?.[1];
  if (eliComment !== undefined) {
    await send(eli, `/posts/${rivers}/comment/${eliComment}/edit`, {
      body: "Example comment, edited after it was written.",
    });
  }
  const asDana = await page(dana, `/posts/${rivers}`);
  const danaComment = /\/comment\/([0-9a-z]{26})\/edit/.exec(asDana)?.[1] ?? "";
  await send(fern, `/posts/${rivers}/comment`, {
    body: "Example reply to a comment.",
    parent: danaComment,
  });
  const oldVersion = /\/restore\/([0-9a-z]{26})/.exec(asDana)?.[1] ?? "";
  await send(fern, `/reactions/${rivers}/item/version/${oldVersion}`, {
    reason: "Example flag on an old version.",
  });
  await send(fern, `/versions/${oldVersion}/ask-delete`, {
    reason: "Example request to delete an old version.",
  });
  await send(dana, `/reactions/${rivers}/like`, {});

  // A private subject only eli may see; fern asks to see it.
  const secretTo = await send(dana, "/posts/new", {
    type: "subject",
    title: "Private planning subject",
    body: "Example private Subject. Only dana and eli can see it. Others are asked if they want access.",
    private: "yes",
    see: "eli",
  });
  void secretTo;

  // A curated subject only dana and eli may edit, posted as a group, with three pictures.
  await send(dana, "/groups/act-as", { group });
  await sendFiles(
    dana,
    "/posts/new",
    {
      type: "subject",
      title: "River cleanup crew",
      body: "Example curated Subject, posted as the River Keepers group. Only dana and eli can edit it.",
      curated: "yes",
      editors: "eli",
    },
    pics(3),
  );
  await send(dana, "/groups/act-as", { group: "" });
  await post(
    dana,
    "subject",
    "Admin Area example",
    "Example Subject for admins. In the Admin Area, open Posts, pick this one, and tick Disabled, Editing disabled or Layering disabled.",
  );
  console.log("Subject page examples are in place.");
}

const ada = await person("ada");
if (ada === null) {
  console.log("Examples are already in place.");
  await subjectExamples();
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

await post(
  ada,
  "have",
  "Extra garden tools",
  "Example Have post: two shovels and a rake to lend. #garden",
);
await post(
  ben,
  "want",
  "A bike pump",
  "Example Want post: looking to borrow a bike pump for a day.",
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
await subjectExamples();
await wallExamples();
