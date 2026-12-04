// Database access and migration. Rooms reach the database only through this file (rule 9).
import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import postgres from "postgres";

export type Sql = ReturnType<typeof postgres>;
export type Database = { sql: Sql; close(): Promise<void> };

const MIGRATIONS_TABLE = "core_migrations";

export function openDatabase(url: string): Database {
  // Notices such as "already exists, skipping" are normal, so they are not printed.
  const sql = postgres(url, { onnotice: () => {} });
  return { sql, close: () => sql.end() };
}

type RoomsFile = { core: { key: string }[]; rooms: { number: number; key: string }[] };

// Runs every new migration file in the right order, once per copy, in its own transaction.
export async function migrate(db: Database, root: string): Promise<string[]> {
  await db.sql.unsafe(
    `create table if not exists ${MIGRATIONS_TABLE} (name text primary key, applied_at timestamptz not null default now())`,
  );
  const doneRows = await db.sql.unsafe<{ name: string }[]>(`select name from ${MIGRATIONS_TABLE}`);
  const done = new Set(doneRows.map((row) => row.name));
  const roomsFile = (await readFile(join(root, "rooms.json"), "utf8")) as string;
  const rooms = JSON.parse(roomsFile) as RoomsFile;
  const folders: string[] = [];
  for (const piece of rooms.core) folders.push(join(root, "src", "core", piece.key, "migrations"));
  const sortedRooms = [...rooms.rooms].sort((a, b) => a.number - b.number);
  for (const room of sortedRooms) folders.push(join(root, "src", "rooms", room.key, "migrations"));
  const applied: string[] = [];
  for (const folder of folders) {
    let entries;
    try {
      entries = await readdir(folder, { withFileTypes: true });
    } catch {
      continue;
    }
    const files = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
      .map((entry) => entry.name)
      .sort();
    for (const file of files) {
      const full = join(folder, file);
      const name = relative(root, full).split(sep).join("/");
      if (done.has(name)) continue;
      const text = await readFile(full, "utf8");
      await db.sql.begin(async (tx) => {
        await tx.unsafe(text);
        await tx.unsafe(`insert into ${MIGRATIONS_TABLE} (name) values ($1)`, [name]);
      });
      done.add(name);
      applied.push(name);
    }
  }
  return applied;
}
