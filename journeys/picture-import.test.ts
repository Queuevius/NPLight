// Runs the old-picture import the way it runs on the live copy: a list from the old server,
// pictures fetched from their addresses, filed as profile pictures and album pictures. Checks
// the newest old profile picture wins, files that are not pictures and people not here are
// skipped, a second run copies nothing again, and a picture someone set here is kept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { startDatabase, startCopy } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { diskFiles } from "../src/core/adapters/offers.ts";
import { oldSiteId } from "../src/core/ids/offers.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 4, 5, 6]);

async function signUp(base: string, name: string): Promise<void> {
  await fetch(base + "/accounts/sign-up", {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      name,
      email: `${name}@example.org`,
      password: `Aa1!${randomBytes(18).toString("base64url")}`,
    }).toString(),
  });
}

test("old pictures are copied once, into the right places", async () => {
  const pg = await startDatabase();
  const copy = await startCopy("a", pg.urlFor("copy_a"));
  const dir = mkdtempSync(join(tmpdir(), "np-pics-"));
  const server = createServer((req, res) => {
    const body = req.url === "/old.png" ? PNG : req.url === "/new.jpg" ? JPEG : "plain words";
    res.writeHead(200).end(body);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  const at = `http://127.0.0.1:${typeof addr === "object" && addr !== null ? addr.port : 0}`;
  const oldDb = postgres(pg.urlFor("copy_b"), { max: 1, onnotice: () => {} });
  const db = openDatabase(copy.databaseUrl);
  try {
    await signUp(copy.url, "ada");
    await signUp(copy.url, "ben");
    const idOf = async (name: string) =>
      (
        await db.sql<
          { person_id: string }[]
        >`select person_id from accounts_people where name = ${name}`
      )[0]?.person_id ?? "";
    const ada = await idOf("ada");
    const ben = await idOf("ben");
    await oldDb`create table users (id int primary key, email text)`;
    await oldDb`insert into users values (1, 'ADA@example.org'), (2, 'ben@example.org'), (3, 'gone@example.org')`;
    // Ben already has a picture here; it stays.
    await db.sql`insert into accounts_pictures (person_id, file_key, file_type) values (${ben}, 'kept', 'image/png')`;
    const line = (n: number, type: string, rec: number, name: string, path: string) =>
      ["NPPIC", n, type, rec, name, 10, at + path].join("\t");
    const list = join(dir, "list.tsv");
    writeFileSync(
      list,
      [
        "Rails said something first",
        line(10, "User", 1, "profile_image", "/old.png"),
        line(11, "User", 1, "profile_image", "/new.jpg"),
        line(12, "User", 1, "pictures", "/old.png"),
        line(13, "User", 1, "pictures", "/words.txt"),
        line(14, "User", 2, "profile_image", "/new.jpg"),
        line(15, "User", 3, "pictures", "/old.png"),
        line(16, "Post", 999, "images", "/old.png"),
        line(17, "User", 1, "avatar", "/old.png"),
      ].join("\n"),
    );
    const files = join(dir, "files");
    // Run without blocking, so the stand-in old server here can answer.
    const run = async (): Promise<{ status: number; stdout: string; stderr: string }> => {
      try {
        const r = await promisify(execFile)("node", ["tools/import-pictures.ts", list], {
          env: {
            PATH: process.env["PATH"] ?? "",
            OLD_DATABASE_URL: pg.urlFor("copy_b"),
            NP_DATABASE_URL: copy.databaseUrl,
            NP_FILES_DIR: files,
          },
        });
        return { status: 0, stdout: r.stdout, stderr: r.stderr };
      } catch (e) {
        const x = e as { stdout?: string; stderr?: string };
        return { status: 1, stdout: x.stdout ?? "", stderr: x.stderr ?? "" };
      }
    };
    let r = await run();
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /7 old pictures listed, 3 to copy/);
    assert.match(r.stdout, /1 copied: profile/);
    assert.match(r.stdout, /1 copied: album/);
    assert.match(r.stdout, /1 not a picture/);
    assert.match(r.stdout, /1 no such person here/);
    assert.match(r.stdout, /1 no such post here/);

    // Ada's profile picture is the newer old one; her album has the one real picture.
    const [pic] = await db.sql<{ file_key: string; file_type: string }[]>`
      select file_key, file_type from accounts_pictures where person_id = ${ada}`;
    assert.equal(pic?.file_type, "image/jpeg");
    const kept = await diskFiles(files).get(pic?.file_key ?? "");
    assert.deepEqual(kept?.bytes, JPEG);
    const album = await db.sql`select id from accounts_album where person_id = ${ada}`;
    assert.deepEqual(
      album.map((a) => a["id"]),
      [oldSiteId("picture", "12")],
    );
    const [bens] = await db.sql<{ file_key: string }[]>`
      select file_key from accounts_pictures where person_id = ${ben}`;
    assert.equal(bens?.file_key, "kept");

    // A second run copies nothing again.
    r = await run();
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /, 1 to copy/);
    assert.doesNotMatch(r.stdout, /copied: (profile|album)/);
    const again = await db.sql`select id from accounts_album where person_id = ${ada}`;
    assert.equal(again.length, 1);
  } finally {
    await oldDb.end();
    await db.close();
    server.close();
    copy.proc.kill();
    await new Promise((r) => copy.proc.once("exit", r));
    pg.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
