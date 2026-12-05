// Makes sure an email has an account, makes it a master admin, and prints a one-time link
// that signs that person in on whatever browser opens it (and keeps them signed in).
// Use: node tools/admin.ts EMAIL NAME   (with NP_DATABASE_URL and NP_PUBLIC_URL set)
import { randomBytes } from "node:crypto";
import { openDatabase } from "../src/core/db/offers.ts";
import { createAuth } from "../src/core/auth/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";

const email = (process.argv[2] ?? "").trim().toLowerCase();
const wanted = (process.argv[3] ?? "admin").trim().toLowerCase();
const dbUrl = process.env["NP_DATABASE_URL"] ?? "";
const site = (process.env["NP_PUBLIC_URL"] ?? "").replace(/\/$/, "");
if (email === "" || dbUrl === "" || site === "") {
  throw new Error("Use: NP_DATABASE_URL=... NP_PUBLIC_URL=... node tools/admin.ts EMAIL NAME");
}
const db = openDatabase(dbUrl);
const auth = createAuth(db, { secure: site.startsWith("https") });
const found = await db.sql<{ person_id: string }[]>`
  select person_id from auth_logins where email = ${email}
`;
let personId = found[0]?.person_id ?? null;
if (personId === null) {
  personId = await auth.addLogin(email, randomBytes(24).toString("base64url"));
  if (personId === null) throw new Error("Could not make the account");
  let name = wanted;
  for (let n = 2; n < 100; n += 1) {
    const taken = await db.sql`select 1 from accounts_people where name = ${name}`;
    if (taken.length === 0) break;
    name = `${wanted}${n}`;
  }
  await db.sql`insert into accounts_people (person_id, name) values (${personId}, ${name})`;
  console.log(`Made the account ${name} for ${email}.`);
}
if (!(await setLevel(db, personId, "master_admin"))) throw new Error("Could not set the level");
const code = await auth.makeSignInCode(personId);
console.log(`Master admin: ${email}`);
console.log(`Sign-in link (works once, for one day): ${site}/accounts/link/${code}`);
await db.close();
