// Copies the old site's pictures into this copy: post pictures, Time Gig pictures, task
// pictures, group logos, profile pictures and each person's album (the Pictures page).
// The old site keeps its pictures in Amazon storage. A short program run on the old server
// (printed by: node tools/import-pictures.ts --old-server-list) lists every picture with a
// download address that works for two days; this reads that list, fetches each picture and
// files it the way this copy keeps them.
// Safe to run again: each old picture always gets the same ID here, so pictures already
// copied are skipped, and nothing anyone added here is changed. A group or person that already
// has a logo or profile picture here keeps it. Pictures whose post, gig, task, group or person
// is not in this copy are skipped.
// Use: OLD_DATABASE_URL=... NP_DATABASE_URL=... NP_FILES_DIR=... node tools/import-pictures.ts LIST
import { readFileSync, statfsSync, mkdirSync } from "node:fs";
import postgres from "postgres";
import { openDatabase } from "../src/core/db/offers.ts";
import { oldSiteId } from "../src/core/ids/offers.ts";
import { diskFiles } from "../src/core/adapters/offers.ts";

// The program for the old server (Rails 6.0), run there with: bundle exec rails runner FILE
const OLD_SERVER_LIST = `# Run on the old Needpedia server (Rails 6.0) to list its pictures for tools/import-pictures.ts.
# Prints one line per picture, oldest first: NPPIC, attachment number, record type, record
# number, attachment name, size in bytes, and a download address that works for two days.
# The storage keys never leave the server; only the two-day addresses do.
STDOUT.sync = true
kinds = { 'Post' => 'images', 'Gig' => 'images', 'Task' => 'images', 'Group' => 'logo',
          'User' => %w[profile_image pictures] }
n = 0
ActiveStorage::Attachment.where(record_type: kinds.keys).includes(:blob).find_each do |a|
  next unless Array(kinds[a.record_type]).include?(a.name)
  b = a.blob
  next if b.nil?
  url = begin
    b.service_url(expires_in: 2.days, disposition: :inline)
  rescue StandardError
    nil
  end
  next if url.nil?
  puts ['NPPIC', a.id, a.record_type, a.record_id, a.name, b.byte_size, url].join("\\t")
  n += 1
end
warn "Listed #{n} pictures."
`;
if (process.argv[2] === "--old-server-list") {
  process.stdout.write(OLD_SERVER_LIST);
  process.exit(0);
}

const oldUrl = process.env["OLD_DATABASE_URL"] ?? "";
const newUrl = process.env["NP_DATABASE_URL"] ?? "";
const dir = process.env["NP_FILES_DIR"] ?? "";
const listFile = process.argv[2] ?? "";
if (oldUrl === "" || newUrl === "" || dir === "" || listFile === "") {
  throw new Error(
    "Use: OLD_DATABASE_URL=... NP_DATABASE_URL=... NP_FILES_DIR=... node tools/import-pictures.ts LIST",
  );
}

// Room space to leave free on the disk, so the copy never fills it.
const KEEP_FREE = 2 * 1024 * 1024 * 1024;
const AT_ONCE = 6;

type Line = {
  oldId: string;
  kind: string;
  recordId: string;
  size: number;
  url: string;
};
type Job = Line & { id: string; key: string; owner: string; to: string };

// The picture kinds this copy keeps, by the old record type and attachment name.
const KINDS: Record<string, string> = {
  "Post/images": "post",
  "Gig/images": "gig",
  "Task/images": "task",
  "Group/logo": "logo",
  "User/profile_image": "profile",
  "User/pictures": "album",
};

// JPEG, PNG, GIF or WebP, by the first bytes of the file. Anything else is not kept.
export function pictureKind(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  const riff = b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46;
  if (riff && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50)
    return "image/webp";
  return null;
}

// Lines the old server printed start with NPPIC; its other output is left out.
export function readList(text: string): Line[] {
  const out: Line[] = [];
  for (const raw of text.split("\n")) {
    const p = raw.trim().split("\t");
    if (p[0] !== "NPPIC" || p.length < 7) continue;
    const kind = KINDS[`${p[2]}/${p[4]}`];
    const url = p[6] ?? "";
    if (kind === undefined || !/^https?:\/\//u.test(url)) continue;
    out.push({ oldId: p[1] ?? "", kind, recordId: p[3] ?? "", size: Number(p[5]) || 0, url });
  }
  return out;
}

const counts: Record<string, number> = {};
const add = (what: string, n = 1): void => {
  counts[what] = (counts[what] ?? 0) + n;
};

const lines = readList(readFileSync(listFile, "utf8"));
const old = postgres(oldUrl, { max: 1, onnotice: () => {} });
const db = openDatabase(newUrl);
const sql = db.sql;
const files = diskFiles(dir);

// Old person number to this copy's person, by email, the way the main import matched them.
const personOf = new Map<string, string>();
for (const u of await old`select id, email from users`) {
  const email = String(u["email"] ?? "")
    .trim()
    .toLowerCase();
  if (email === "") continue;
  const found = await sql<{ person_id: string }[]>`
    select person_id from auth_logins where email = ${email}`;
  if (found[0] !== undefined) personOf.set(String(u["id"]), found[0].person_id);
}

const exists = async (q: Promise<readonly unknown[]>): Promise<boolean> => (await q).length > 0;

// Works out where each picture goes, leaving out ones already here or with nowhere to go.
const jobs: Job[] = [];
for (const l of lines) {
  const id = oldSiteId("picture", l.oldId);
  if (l.kind === "post") {
    const owner = oldSiteId("post", l.recordId);
    if (await exists(sql`select 1 from posts_pictures where id = ${id}`)) add("already here");
    else if (!(await exists(sql`select 1 from posts_posts where id = ${owner}`)))
      add("no such post here");
    else jobs.push({ ...l, id, owner, key: `posts/${owner}/${id}`, to: "post" });
  } else if (l.kind === "gig") {
    const owner = oldSiteId("gig", l.recordId);
    if (await exists(sql`select 1 from bartering_pictures where id = ${id}`)) add("already here");
    else if (!(await exists(sql`select 1 from bartering_gigs where id = ${owner}`)))
      add("no such gig here");
    else jobs.push({ ...l, id, owner, key: `bartering/${owner}/${id}`, to: "gig" });
  } else if (l.kind === "task") {
    const owner = oldSiteId("task", l.recordId);
    if (await exists(sql`select 1 from task_cards_pictures where id = ${id}`)) add("already here");
    else if (!(await exists(sql`select 1 from task_cards_tasks where id = ${owner}`)))
      add("no such task here");
    else jobs.push({ ...l, id, owner, key: `task-cards/${owner}/${id}`, to: "task" });
  } else if (l.kind === "logo") {
    const owner = oldSiteId("group", l.recordId);
    const g = await sql<
      { logo_key: string | null }[]
    >`select logo_key from groups_groups where id = ${owner}`;
    if (g[0] === undefined) add("no such group here");
    else if (g[0].logo_key !== null) add("already here");
    else jobs.push({ ...l, id, owner, key: `groups/${owner}/logo-${id}`, to: "logo" });
  } else {
    const owner = personOf.get(l.recordId);
    if (owner === undefined) add("no such person here");
    else if (l.kind === "profile") {
      if (await exists(sql`select 1 from accounts_pictures where person_id = ${owner}`))
        add("already here");
      else jobs.push({ ...l, id, owner, key: `accounts/${owner}/picture-${id}`, to: "profile" });
    } else if (await exists(sql`select 1 from accounts_album where id = ${id}`))
      add("already here");
    else jobs.push({ ...l, id, owner, key: `accounts/${owner}/album/${id}`, to: "album" });
  }
}

// A person with more than one old profile picture keeps the newest (the list is oldest first).
const lastProfile = new Map<string, Job>();
for (const j of jobs) if (j.to === "profile") lastProfile.set(j.owner, j);
const todo = jobs.filter((j) => j.to !== "profile" || lastProfile.get(j.owner) === j);

const need = todo.reduce((n, j) => n + j.size, 0);
mkdirSync(dir, { recursive: true });
const fs = statfsSync(dir);
const free = fs.bavail * fs.bsize;
const mb = (n: number): string => `${Math.round(n / 1048576)} MB`;
console.log(
  `${lines.length} old pictures listed, ${todo.length} to copy (${mb(need)}), ${mb(free)} free.`,
);
if (need > free - KEEP_FREE) {
  console.log("Not enough free disk space: nothing copied. Free some space and run it again.");
  await old.end();
  await db.close();
  process.exit(1);
}

// Files one picture: the file first, then the record that shows it, so a stop part way
// through leaves nothing half shown, and the next run files it again.
async function keep(j: Job): Promise<void> {
  let bytes: Uint8Array;
  try {
    const r = await fetch(j.url, { signal: AbortSignal.timeout(120000) });
    if (!r.ok) {
      add(`old server said ${r.status}`);
      return;
    }
    bytes = new Uint8Array(await r.arrayBuffer());
  } catch {
    add("could not download");
    return;
  }
  const type = pictureKind(bytes);
  if (type === null) {
    add("not a picture");
    return;
  }
  await files.put(j.key, { bytes, type });
  if (j.to === "post") {
    await sql`insert into posts_pictures (id, post_id, file_key, file_type)
      values (${j.id}, ${j.owner}, ${j.key}, ${type}) on conflict do nothing`;
  } else if (j.to === "gig") {
    await sql`insert into bartering_pictures (id, gig_id, file_key, file_type)
      values (${j.id}, ${j.owner}, ${j.key}, ${type}) on conflict do nothing`;
  } else if (j.to === "task") {
    await sql`insert into task_cards_pictures (id, task_id, file_key, file_type)
      values (${j.id}, ${j.owner}, ${j.key}, ${type}) on conflict do nothing`;
  } else if (j.to === "logo") {
    await sql`update groups_groups set logo_key = ${j.key}, logo_type = ${type}
      where id = ${j.owner} and logo_key is null`;
  } else if (j.to === "profile") {
    await sql`insert into accounts_pictures (person_id, file_key, file_type)
      values (${j.owner}, ${j.key}, ${type}) on conflict do nothing`;
  } else {
    await sql`insert into accounts_album (id, person_id, file_key, file_type)
      values (${j.id}, ${j.owner}, ${j.key}, ${type}) on conflict do nothing`;
  }
  add(`copied: ${j.to}`);
}

let next = 0;
let done = 0;
let shown = 0;
async function worker(): Promise<void> {
  while (next < todo.length) {
    const j = todo[next];
    next += 1;
    if (j !== undefined) await keep(j);
    done += 1;
    const tenth = Math.floor((done * 10) / Math.max(todo.length, 1));
    if (tenth > shown && done < todo.length) {
      shown = tenth;
      console.log(`${tenth * 10}% done (${done} of ${todo.length})`);
    }
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, () => worker()));

console.log(
  "Pictures: " +
    (Object.entries(counts)
      .map(([k, v]) => `${v} ${k}`)
      .join(", ") || "nothing to do"),
);
await old.end();
await db.close();
