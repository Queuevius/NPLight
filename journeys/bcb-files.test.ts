// Files for the BCB (LNP34): a person attaches text, a saved web page or a PDF, or sends a
// link; its words are one of the BCB's reads (under What I read, greyed like the rest). The BCB
// can give greyed things a new note, and a short thanks counts as the task being done. Yvonne
// still takes pictures only. The stand-in AI answers with the person's own words, so a mark in
// their message comes back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";

type Person = { jar: Map<string, string> };

function cookie(p: Person): string {
  return [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");
}

function keep(p: Person, r: Response): void {
  for (const line of r.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const at = (pair ?? "").indexOf("=");
    if (at > 0) p.jar.set((pair ?? "").slice(0, at), (pair ?? "").slice(at + 1));
  }
}

async function send(base: string, p: Person, path: string, form: Record<string, string>) {
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(p) },
    body: new URLSearchParams(form).toString(),
  });
  keep(p, r);
  return r.headers.get("location") ?? "";
}

// A zip with its files kept unpacked (LNP40).
function storedZip(parts: Record<string, string>): Uint8Array {
  const enc = new TextEncoder();
  const le = (n: number, k: number) => Array.from({ length: k }, (_v, i) => (n >>> (8 * i)) & 255);
  const body: number[] = [];
  const dir: number[] = [];
  for (const [name, text] of Object.entries(parts)) {
    const data = Array.from(enc.encode(text));
    const n = Array.from(enc.encode(name));
    const at = body.length;
    const sizes = [...le(0, 4), ...le(data.length, 4), ...le(data.length, 4)];
    body.push(...le(0x04034b50, 4), ...le(20, 2), ...le(0, 8), ...sizes);
    body.push(...le(n.length, 2), ...le(0, 2), ...n, ...data);
    dir.push(...le(0x02014b50, 4), ...le(20, 2), ...le(20, 2), ...le(0, 4), ...le(0, 4));
    dir.push(...sizes, ...le(n.length, 2), ...le(0, 12), ...le(at, 4), ...n);
  }
  const count = Object.keys(parts).length;
  const end = [...le(0x06054b50, 4), ...le(0, 4), ...le(count, 2), ...le(count, 2)];
  end.push(...le(dir.length, 4), ...le(body.length, 4), ...le(0, 2));
  return Uint8Array.from([...body, ...dir, ...end]);
}

// A message with files, as the chat box sends it.
async function sendFiles(
  base: string,
  p: Person,
  form: Record<string, string>,
  files: { name: string; bytes: Uint8Array; type: string }[],
) {
  const body = new FormData();
  for (const [k, v] of Object.entries(form)) body.set(k, v);
  for (const f of files)
    body.append("pictures", new Blob([new Uint8Array(f.bytes)], { type: f.type }), f.name);
  const r = await fetch(`${base}/assistants/send`, {
    method: "POST",
    redirect: "manual",
    headers: { cookie: cookie(p) },
    body,
  });
  keep(p, r);
  return r.headers.get("location") ?? "";
}

async function open(base: string, p: Person, path: string): Promise<string> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p) }, redirect: "manual" });
  keep(p, r);
  const to = r.headers.get("location");
  if (to !== null) return open(base, p, to.replace("#end", ""));
  return r.text();
}

const enc = new TextEncoder();

function onePagePdf(steps: string): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${steps.length} >>\nstream\n${steps}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const body = objects.map((o, i) => `${i + 1} 0 obj\n${o}\nendobj\n`).join("");
  return enc.encode(`%PDF-1.4\n${body}trailer\n<< /Root 1 0 R >>\n%%EOF\n`);
}

test("files the BCB reads, notes it fixes, and a thanks that ends the task", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ed: Person = { jar: new Map() };
    await send(base, ed, "/accounts/sign-up", {
      name: "ed",
      email: "ed@example.org",
      password: `Aa1!${randomBytes(18).toString("base64url")}`,
    });
    let page = await open(base, ed, "/BCB");
    assert.match(page, /data-send-pictures="files"/, "the BCB's box takes files");
    assert.match(page, /accept="[^"]*\.docx[^"]*\.odt[^"]*\.pdf[^"]*\.doc,\.rtf,\.pptx,\.odp/);

    // A new chat with a text file and a PDF: both are read, named in the bubble and under the
    // answer, and the BCB is told which read each is.
    const lesson = "Rivers of Nigeria: the Niger and the Benue meet at Lokoja.";
    const pdf = onePagePdf(
      "BT /F1 12 Tf 72 720 Td (Quiz idea: where do the rivers meet?) Tj 0 -14 Td (Answer: Lokoja) Tj ET",
    );
    let to = await sendFiles(base, ed, { thread: "", bcb: "yes", body: "Make a quiz from these" }, [
      { name: "lesson.txt", bytes: enc.encode(lesson), type: "text/plain" },
      { name: "rivers.pdf", bytes: pdf, type: "application/pdf" },
    ]);
    const thread = /thread=([0-9a-z]{26})/.exec(to)?.[1] ?? "";
    assert.ok(thread !== "", to);
    page = await open(base, ed, to.replace("#end", ""));
    assert.match(page, /class="chat-file">File: lesson.txt \(Text, 11 words\)/);
    assert.match(page, /class="chat-file">File: rivers.pdf \(PDF, 9 words\)/);
    assert.match(page, /They attached a file: lesson.txt, \(read A\)/);
    assert.match(page, /They attached a file: rivers.pdf, \(read B\)/);
    assert.match(page, /Their file: lesson.txt \(Text, 11 words\)<\/strong>/);
    assert.match(page, /meet at Lokoja\./, "its words show under What I read");
    assert.match(page, /Quiz idea: where do the rivers meet\?\nAnswer: Lokoja/);
    const docs = await db.sql<{ id: string; name: string }[]>`
      select id, name from assistants_docs where thread_id = ${thread} order by name`;
    assert.deepEqual(
      docs.map((d) => d.name),
      ["lesson.txt", "rivers.pdf"],
    );
    const lessonKey = `doc-${docs[0]?.id ?? ""}`;

    // The BCB greys the text file by its letter, then gives it a new note: still greyed.
    await send(base, ed, "/assistants/send", { thread, body: "OK [[grey: A | rivers read]]" });
    const noteOf = async () =>
      (
        await db.sql<{ note: string }[]>`
          select note from assistants_read_greys where thread_id = ${thread} and key = ${lessonKey}`
      )[0]?.note;
    assert.equal(await noteOf(), "rivers read");
    to = await send(base, ed, "/assistants/send", {
      thread,
      body: "Noted [[grey-note: A | Niger, Benue, Lokoja]]",
    });
    assert.equal(await noteOf(), "Niger, Benue, Lokoja");
    page = await open(base, ed, to.replace("#end", ""));
    assert.match(page, /greyed out: Niger, Benue, Lokoja/);
    assert.doesNotMatch(page, /chat-assistant">[^<]*\[\[grey-note/);

    // A note fixed on greyed messages: message 3 greyed, then its note changed.
    await send(base, ed, "/assistants/send", { thread, body: "Next [[grey: 3 | old ok]]" });
    await send(base, ed, "/assistants/send", { thread, body: "Fix [[grey-note: 3 | first ok]]" });
    const third = await db.sql<{ junk: boolean; junk_note: string }[]>`
      select junk, junk_note from assistants_messages where thread_id = ${thread}
      order by at, n offset 2 limit 1`;
    assert.deepEqual({ ...third[0] }, { junk: true, junk_note: "first ok" });

    // A short thanks ends the task even though the BCB didn't say so.
    assert.doesNotMatch(page, /Task done - Start New Session\?/);
    to = await send(base, ed, "/assistants/send", { thread, body: "Thanks!" });
    page = await open(base, ed, to.replace("#end", ""));
    assert.match(page, /Task done - Start New Session\?/);
    to = await send(base, ed, "/assistants/send", { thread, body: "great, now add a map" });
    page = await open(base, ed, to.replace("#end", ""));
    assert.doesNotMatch(page, /Task done - Start New Session\?/);

    // Links in a message: a public page is read and kept like a file; one that can't be read
    // isn't kept (the BCB is told why).
    to = await send(base, ed, "/assistants/send", {
      thread,
      body: "Read https://example.test/rivers and https://example.test/gone.",
    });
    page = await open(base, ed, to.replace("#end", ""));
    assert.match(
      page,
      /class="chat-file">Read the link: Rivers of Nigeria \(Link, Web page, \d+ words\)/,
    );
    assert.match(page, /A page they linked: Rivers of Nigeria/);
    assert.match(
      page,
      /From https:\/\/example.test\/rivers\n\nRivers of Nigeria\nRivers\nThe Niger and the Benue meet/,
    );
    assert.match(page, /You read the page they linked: Rivers of Nigeria, \(read [A-Z]\)/);
    const linked = await db.sql<{ name: string }[]>`
      select name from assistants_docs where thread_id = ${thread} and kind like 'Link%'`;
    assert.deepEqual(
      linked.map((d) => d.name),
      ["Rivers of Nigeria"],
    );

    // A file it can't read says so, and nothing is sent.
    to = await sendFiles(base, ed, { thread, bcb: "yes", body: "" }, [
      { name: "photo.bin", bytes: Uint8Array.from([0, 1, 2, 0, 9]), type: "x" },
    ]);
    assert.match(decodeURIComponent(to), /photo\.bin: The BCB can't read \.bin files yet\./);

    // A long file comes in parts (LNP35): the BCB gets part 1 and asks for another with
    // read-on; it stays on that part, and the mark never shows.
    const long = Array.from({ length: 3000 }, (_v, i) => `Line ${i}: the river flows on.`);
    to = await sendFiles(base, ed, { thread: "", bcb: "yes", body: "Find the last line" }, [
      {
        name: "long.txt",
        bytes: enc.encode(`${long.join("\n")}\nThe end word is pineapple.`),
        type: "text/plain",
      },
    ]);
    const longThread = /thread=([0-9a-z]{26})/.exec(to)?.[1] ?? "";
    page = await open(base, ed, to.replace("#end", ""));
    assert.match(page, /Their file: long.txt \(Text, \d+ words, part 1 of 8\)/);
    const letter = /They attached a file: long.txt, \(read ([A-Z])\)/.exec(page)?.[1] ?? "";
    assert.ok(letter !== "", "the file has a letter");
    to = await send(base, ed, "/assistants/send", {
      thread: longThread,
      body: `Read on [[read-on: ${letter}, 8]]`,
    });
    page = await open(base, ed, to.replace("#end", ""));
    assert.match(page, /Their file: long.txt \(Text, \d+ words, part 8 of 8\)/);
    assert.doesNotMatch(page, /chat-assistant">[^<]*\[\[read-on/);
    const part = await db.sql<{ part: number }[]>`
      select part from assistants_docs where thread_id = ${longThread}`;
    assert.equal(part[0]?.part, 7);

    // Two or more files in one answer: one Download all button gets them as one zip (LNP40).
    to = await send(base, ed, "/assistants/send", {
      thread,
      body: [
        "Two files",
        "=== FILE: notes.txt ===",
        "first",
        "=== END ===",
        "=== FILE: run.sh ===",
        "echo hi",
        "=== END ===",
        "=== ZIP: lesson pack ===",
      ].join("\n"),
    });
    page = await open(base, ed, to.replace("#end", ""));
    const zipped = page.slice(page.lastIndexOf('class="chat-message chat-assistant"'));
    assert.match(zipped, /data-download="notes\.txt"[\s\S]*data-download="run\.sh"/);
    assert.match(zipped, /All 2 files in one zip: lesson pack\.zip/);
    assert.match(zipped, /data-zip="lesson pack\.zip"[^>]*>\s*Download all/);
    assert.doesNotMatch(zipped.slice(0, zipped.indexOf("</div></div>")), /=== ZIP/);

    // A zip sent to the BCB: every file inside is read (LNP40).
    to = await sendFiles(base, ed, { thread, body: "Here are both" }, [
      {
        name: "both.zip",
        bytes: storedZip({ "a.txt": "Alpha river notes", "b.txt": "Beta lake notes" }),
        type: "application/zip",
      },
    ]);
    page = await open(base, ed, to.replace("#end", ""));
    assert.match(page, /class="chat-file">File: both.zip \(Zip \(2 files\), \d+ words\)/);
    assert.match(page, /Beta lake notes/);

    // Yvonne still takes pictures only.
    to = await sendFiles(base, ed, { thread: "", body: "Read this" }, [
      { name: "lesson.txt", bytes: enc.encode(lesson), type: "text/plain" },
    ]);
    assert.match(decodeURIComponent(to), /Pictures must be JPEG or PNG\./);
  } finally {
    await db.close();
    await rig.stop();
  }
});
