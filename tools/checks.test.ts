// Tests for the checking programs themselves: each must catch what it is for.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkFile, fontProblem } from "./check-basics.ts";
import { checkRoomsFile } from "./check-rooms.ts";
import { scan } from "./lib.ts";

const URDU = String.fromCodePoint(0x627, 0x631, 0x62f, 0x648);
const ROOMS = ["posts", "accounts", "task-cards"];
const rooms = (file: string, text: string): string[] =>
  checkRoomsFile(file, text, ROOMS).map((p) => p.why);
const basics = (file: string, text: string): string[] => checkFile(file, text).map((p) => p.why);

test("scan finds comments and blanks strings", () => {
  const s = scan('const a = "fetch // no"; // real note\nconst r = /a\\/b/; /* x */');
  assert.equal(s.comments.length, 2);
  assert.equal(s.comments[0]?.text, "real note");
  assert.equal(s.comments[1]?.block, true);
  assert.ok(!s.code.includes("fetch"));
});

test("basics: hidden characters, scrambled text, addresses, comments, file types", () => {
  assert.deepEqual(basics("src/rooms/posts/a.ts", "const a = 1;\n"), []);
  assert.ok(
    basics("src/rooms/posts/a.ts", "const a = 1;" + String.fromCodePoint(0x202e) + "\n").length > 0,
  );
  assert.ok(basics("src/rooms/posts/a.ts", `const k = "${"Ab9".repeat(20)}";\n`).length > 0);
  assert.ok(basics("src/rooms/posts/a.ts", 'const u = "\\x65\\x76\\x61\\x6c";\n').length > 0);
  assert.ok(basics("src/rooms/posts/a.ts", 'const u = "https://evil.example";\n').length > 0);
  assert.deepEqual(basics("src/core/adapters/email.ts", 'const u = "https://api.example";\n'), []);
  for (const name of [
    "https://needpedia.org/ns#",
    "https://www.w3.org/ns/activitystreams#Public",
    "https://w3id.org/security/v1",
  ]) {
    assert.deepEqual(basics("src/core/a.ts", `const n = "${name}";\n`), [], name);
  }
  for (const name of [
    "https://needpedia.org/api",
    "https://www.w3.org/other",
    "https://w3id.org/x",
    "https://evil.example/needpedia.org/ns#",
  ]) {
    assert.ok(basics("src/core/a.ts", `const n = "${name}";\n`).length > 0, name);
  }
  assert.ok(basics("src/rooms/posts/a.ts", "// see qzxwrtp here\n").length > 0);
  assert.ok(basics("src/rooms/posts/a.ts", "/* block */\n").length > 0);
  assert.deepEqual(
    basics("src/rooms/posts/a.ts", "// Saves the post and tells its followers.\n"),
    [],
  );
  assert.ok(basics("src/rooms/posts/v.tsx", 'const v = <p style="color:red">x</p>;\n').length > 0);
  assert.deepEqual(basics("src/theme/frame.tsx", "const v = <style>{css}</style>;\n"), []);
  assert.ok(basics("src/rooms/posts/run.sh", "echo hi\n").length > 0);
  assert.ok(basics("src/rooms/posts/a.ts", 'const t = "' + URDU + '";\n').length > 0);
  assert.deepEqual(basics("src/rooms/posts/locales/ur.ts", 'const t = "' + URDU + '";\n'), []);
});

test("rooms: offers only, no reaching in", () => {
  assert.deepEqual(
    rooms("src/rooms/posts/a.ts", 'import { x } from "../accounts/offers.ts";\n'),
    [],
  );
  assert.deepEqual(rooms("src/rooms/posts/a.ts", 'import { x } from "./b.ts";\n'), []);
  assert.deepEqual(
    rooms("src/rooms/posts/a.ts", 'import { sql } from "../../core/db/offers.ts";\n'),
    [],
  );
  assert.ok(
    rooms("src/rooms/posts/a.ts", 'import { x } from "../accounts/store.ts";\n').length > 0,
  );
  assert.ok(
    rooms("src/rooms/posts/a.ts", 'import { x } from "../../core/db/pool.ts";\n').length > 0,
  );
  assert.ok(rooms("src/rooms/posts/a.ts", 'import { x } from "../../app.ts";\n').length > 0);
  assert.ok(rooms("src/rooms/nope/a.ts", "const a = 1;\n").length > 0);
  assert.ok(
    rooms("src/core/db/a.ts", 'import { x } from "../../rooms/posts/offers.ts";\n').length > 0,
  );
});

test("rooms: no network, files, settings or running text as code", () => {
  assert.ok(rooms("src/rooms/posts/a.ts", 'import fs from "node:fs";\n').length > 0);
  assert.ok(rooms("src/rooms/posts/a.ts", 'import x from "postgres";\n').length > 0);
  assert.ok(rooms("src/rooms/posts/a.ts", 'await fetch("x");\n').length > 0);
  assert.ok(rooms("src/rooms/posts/a.ts", 'const k = process.env["KEY"];\n').length > 0);
  assert.ok(
    rooms("src/rooms/posts/a.ts", 'const f = (() => 1).constructor("return 1");\n').length > 0,
  );
  assert.ok(rooms("src/rooms/posts/a.ts", 'const m = await import("node:fs");\n').length > 0);
  assert.ok(rooms("src/rooms/posts/a.ts", 'obj["ev" + "al"]("1");\n').length > 0);
  assert.ok(rooms("src/rooms/posts/a.ts", "await sql.unsafe(text);\n").length > 0);
  assert.deepEqual(rooms("src/rooms/posts/a.ts", 'const words = "fetch the process";\n'), []);
  assert.deepEqual(rooms("src/rooms/posts/a.test.ts", 'import { test } from "node:test";\n'), []);
});

test("rooms: database tables belong to their room", () => {
  assert.deepEqual(rooms("src/rooms/posts/a.ts", "await sql`select * from posts_items`;\n"), []);
  assert.ok(
    rooms("src/rooms/posts/a.ts", "await sql`select * from accounts_people`;\n").length > 0,
  );
  assert.ok(rooms("src/rooms/posts/a.ts", "await sql`update core_people set x = 1`;\n").length > 0);
  assert.deepEqual(
    rooms("src/rooms/task-cards/m.sql", "create table task_cards_cards (id text);\n"),
    [],
  );
  assert.ok(
    rooms("src/rooms/task-cards/m.sql", "create table posts_items (id text);\n").length > 0,
  );
});

test("fonts: only real small web fonts, only in the theme's fonts folder", () => {
  const font = (n: number): Uint8Array => {
    const b = new Uint8Array(n);
    b.set([0x77, 0x4f, 0x46, 0x32]);
    return b;
  };
  assert.equal(fontProblem("src/theme/fonts/space-grotesk-500.woff2", font(2000)), undefined);
  assert.ok(fontProblem("src/rooms/posts/x.woff2", font(2000)));
  assert.ok(fontProblem("src/theme/x.woff2", font(2000)));
  assert.ok(fontProblem("src/theme/fonts/sub/x.woff2", font(2000)));
  assert.ok(fontProblem("src/theme/fonts/Bad Name.woff2", font(2000)));
  assert.ok(fontProblem("src/theme/fonts/big.woff2", font(70000)));
  assert.ok(fontProblem("src/theme/fonts/fake.woff2", new Uint8Array([0x4d, 0x5a, 0, 0, 0])));
});
