// Copies people's passwords from an old Needpedia (Rails) database, so everyone copied from
// needpedia.org signs in here with the password they already use there. Only the stored
// scrambled form is copied (it cannot be turned back into the password). On a person's first
// sign-in here it is swapped for this site's own kind. Only people who have no password here
// yet are touched; anyone who set one here keeps theirs. Safe to run again.
// Use: OLD_DATABASE_URL=... NP_DATABASE_URL=... node tools/import-passwords.ts
import postgres from "postgres";
import { isOldSiteHash } from "../src/core/auth/bcrypt.ts";

const oldUrl = process.env["OLD_DATABASE_URL"] ?? "";
const newUrl = process.env["NP_DATABASE_URL"] ?? "";
if (oldUrl === "" || newUrl === "") {
  throw new Error("Use: OLD_DATABASE_URL=... NP_DATABASE_URL=... node tools/import-passwords.ts");
}
const old = postgres(oldUrl, { max: 1, onnotice: () => {} });
const sql = postgres(newUrl, { max: 1, onnotice: () => {} });
let copied = 0;
let kept = 0;
for (const u of await old`select email, encrypted_password from users`) {
  const email = String(u["email"] ?? "")
    .trim()
    .toLowerCase();
  const hash = String(u["encrypted_password"] ?? "");
  if (email === "" || !isOldSiteHash(hash)) continue;
  const done = await sql`
    update auth_logins set password_hash = ${hash}
    where email = ${email} and password_hash like 'imported:%'
    returning person_id`;
  if (done.length > 0) copied += 1;
  else kept += 1;
}
const left =
  await sql`select count(*)::int as n from auth_logins where password_hash like 'imported:%'`;
console.log(
  `Passwords copied: ${copied}. Already had one here or not copied from the old site: ${kept}.` +
    ` Still on email-link sign-in only: ${left[0]?.["n"] ?? 0}.`,
);
await old.end();
await sql.end();
