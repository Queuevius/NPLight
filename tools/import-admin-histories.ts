// Copies needpedia.org's admin history (what each admin did there, the old AdminHistory records)
// into this copy, so a master admin sees it on each admin's page beside NP Light's own record.
// The words each entry shows are worked out here, as the old master admin user page did: the
// thing acted on is looked up on the old site, and an entry whose thing is gone says so.
// Safe to run again: an entry copied once is skipped. Nothing here changes posts or people.
// Use: OLD_DATABASE_URL=... NP_DATABASE_URL=... node tools/import-admin-histories.ts
import postgres from "postgres";
import { openDatabase } from "../src/core/db/offers.ts";
import { oldSiteId } from "../src/core/ids/offers.ts";

const oldUrl = process.env["OLD_DATABASE_URL"] ?? "";
const newUrl = process.env["NP_DATABASE_URL"] ?? "";
if (oldUrl === "" || newUrl === "") {
  throw new Error(
    "Use: OLD_DATABASE_URL=... NP_DATABASE_URL=... node tools/import-admin-histories.ts",
  );
}

type Row = Record<string, unknown>;
const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

// Rails' humanize: lower case, the first letter upper case, underscores as spaces.
function humanize(text: string): string {
  const t = text.replace(/_id$/, "").replace(/_/g, " ").trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// Rails' table name for a class name: PostToken becomes post_tokens.
function tableOf(type: string): string {
  const snake = type.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  if (/[^aeiou]y$/.test(snake)) return `${snake.slice(0, -1)}ies`;
  if (/(s|x|ch|sh)$/.test(snake)) return `${snake}es`;
  return `${snake}s`;
}

const old = postgres(oldUrl, { max: 1, onnotice: () => {} });
const db = openDatabase(newUrl);
const sql = db.sql;

const has = async (table: string): Promise<boolean> =>
  (await old`select 1 from pg_tables where schemaname = 'public' and tablename = ${table}`).length >
  0;

// An old person's account here (matched by email), and the name this copy shows for them.
const people = new Map<number, { pid: string; name: string } | null>();
async function personOf(oldId: number): Promise<{ pid: string; name: string } | null> {
  if (people.has(oldId)) return people.get(oldId) ?? null;
  const u = (await old`select email, first_name, last_name from users where id = ${oldId}`)[0];
  let found: { pid: string; name: string } | null = null;
  if (u !== undefined) {
    const email = str(u["email"]).trim().toLowerCase();
    const login = await sql<{ person_id: string }[]>`
      select person_id from auth_logins where email = ${email}`;
    const pid = login[0]?.person_id ?? "";
    if (pid !== "") {
      const named = await sql<{ name: string }[]>`
        select name from accounts_people where person_id = ${pid}`;
      const oldName = `${str(u["first_name"])} ${str(u["last_name"])}`.trim();
      found = { pid, name: named[0]?.name ?? oldName };
    }
  }
  people.set(oldId, found);
  return found;
}

async function exists(type: string, id: number): Promise<boolean> {
  const table = tableOf(type);
  if (!(await has(table))) return false;
  return (await old`select 1 from ${old(table)} where id = ${id}`).length > 0;
}

let copied = 0;
let skipped = 0;
let noAccount = 0;
if (await has("admin_histories")) {
  const all = await old`
    select id, user_id, action, target_type, target_id, message, ip_address, created_at,
      updated_at
    from admin_histories order by id`;
  for (const h of all as Row[]) {
    const id = oldSiteId("admin-history", Number(h["id"]));
    const there = await sql`select 1 from admin_old_histories where id = ${id}`;
    if (there.length > 0) {
      skipped += 1;
      continue;
    }
    const admin = await personOf(Number(h["user_id"]));
    if (admin === null) {
      noAccount += 1;
      continue;
    }
    const type = str(h["target_type"]);
    const targetId = Number(h["target_id"]);
    const message = humanize(str(h["message"]));
    let lead = "";
    let linkText = "";
    let linkHref = "";
    let tail = "";
    if (type === "Message") {
      // The old site kept the person the message went to as the target.
      const to = await personOf(targetId);
      lead = "send a message to";
      linkText = to === null ? "user doesn't exist anymore" : to.name;
      linkHref = to === null ? "" : `/posts/feed?uuid=${to.pid}`;
      tail = `'${message}'`;
    } else if (type === "User") {
      const user = await personOf(targetId);
      lead = user === null ? `${str(h["action"])} a ${message}` : `as ${message}`;
      linkText = user === null ? "User doesn't exist anymore" : user.name;
      linkHref = user === null ? "" : `/posts/feed?uuid=${user.pid}`;
    } else if (type !== "" && Number.isFinite(targetId) && (await exists(type, targetId))) {
      lead = "as";
      linkText = message;
      linkHref = `/admin/${tableOf(type)}/${targetId}`;
    } else {
      lead = `${str(h["action"])} a`;
      linkText = `${type} doesn't exist anymore`;
    }
    await sql`
      insert into admin_old_histories (id, old_number, person_id, action, target_type, target_id,
        message, ip_address, lead, link_text, link_href, tail, at, updated_at)
      values (${id}, ${Number(h["id"])}, ${admin.pid}, ${str(h["action"])}, ${type},
        ${str(h["target_id"])}, ${str(h["message"])}, ${str(h["ip_address"])}, ${lead},
        ${linkText}, ${linkHref}, ${tail}, ${h["created_at"] as Date},
        ${h["updated_at"] as Date})
      on conflict (id) do nothing`;
    copied += 1;
  }
}
console.log(
  `Admin history: ${copied} copied, ${skipped} already here, ${noAccount} by people with no account here.`,
);
await old.end();
await db.close();
