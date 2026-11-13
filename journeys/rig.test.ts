// The two-copy rig starts both copies, each with its own name and database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { startRig } from "../tools/rig.ts";

test("copy A and copy B both start and know their names", async () => {
  const rig = await startRig();
  try {
    const a = (await (await fetch(`${rig.a.url}/health`)).json()) as { copy: string };
    const b = (await (await fetch(`${rig.b.url}/health`)).json()) as { copy: string };
    assert.equal(a.copy, "a");
    assert.equal(b.copy, "b");
    assert.notEqual(rig.a.databaseUrl, rig.b.databaseUrl);
  } finally {
    await rig.stop();
  }
});
