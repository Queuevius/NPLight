// Tests for the document reader (LNP34): each kind of file a person can attach for their BCB.
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { docWords, letterTable, linesOf } from "./docs.ts";

const enc = new TextEncoder();

// A zip file with its parts kept unpacked, enough for the reader.
export function storedZip(parts: Record<string, string>): Uint8Array {
  const chunks: number[] = [];
  const central: number[] = [];
  const le = (n: number, bytes: number) =>
    Array.from({ length: bytes }, (_v, i) => (n >>> (8 * i)) & 255);
  let count = 0;
  for (const [name, text] of Object.entries(parts)) {
    const data = Array.from(enc.encode(text));
    const nameBytes = Array.from(enc.encode(name));
    const local = chunks.length;
    const sizes = [...le(0, 4), ...le(data.length, 4), ...le(data.length, 4)];
    chunks.push(...le(0x04034b50, 4), ...le(20, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4));
    chunks.push(...sizes, ...le(nameBytes.length, 2), ...le(0, 2), ...nameBytes, ...data);
    central.push(...le(0x02014b50, 4), ...le(20, 2), ...le(20, 2), ...le(0, 2), ...le(0, 2));
    central.push(...le(0, 4), ...sizes, ...le(nameBytes.length, 2), ...le(0, 2), ...le(0, 2));
    central.push(...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(local, 4), ...nameBytes);
    count++;
  }
  const start = chunks.length;
  const end = [...le(0x06054b50, 4), ...le(0, 4), ...le(count, 2), ...le(count, 2)];
  end.push(...le(central.length, 4), ...le(start, 4), ...le(0, 2));
  return Uint8Array.from([...chunks, ...central, ...end]);
}

// A one-page PDF whose page shows these drawing steps, with a plain font F1 and, when given, a
// two-byte font F2 with this letter table.
export function onePagePdf(steps: string, table = ""): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> " +
      "/Contents 4 0 R >>",
    `<< /Length ${steps.length} >>\nstream\n${steps}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type0 /BaseFont /X /ToUnicode 7 0 R >>",
    `<< /Length ${table.length} >>\nstream\n${table}\nendstream`,
  ];
  const body = objects.map((o, i) => `${i + 1} 0 obj\n${o}\nendobj\n`).join("");
  return enc.encode(`%PDF-1.4\n${body}trailer\n<< /Root 1 0 R >>\n%%EOF\n`);
}

test("plain text and markdown read as they are", async () => {
  const r = await docWords("notes.md", enc.encode("# Plan\n\nTeach fractions on Monday.\n"));
  assert.deepEqual(r, { kind: "Text", words: "# Plan\n\nTeach fractions on Monday." });
});

test("a web page saved as a file gives its words, not its scripts", async () => {
  const page = "<html><script>x()</script><body><h1>Rivers</h1><p>Niger &amp; Benue</p></body>";
  const r = await docWords("rivers.html", enc.encode(page));
  assert.deepEqual(r, { kind: "Web page", words: "Rivers\nNiger & Benue" });
});

test("a Word file gives its paragraphs", async () => {
  const xml =
    '<w:document><w:body><w:p><w:r><w:t>France quiz</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">' +
    "Paris &amp; Lyon</w:t></w:r><w:r><w:tab/><w:t>done</w:t></w:r></w:p></w:body></w:document>";
  const r = await docWords("quiz.docx", storedZip({ "word/document.xml": xml }));
  assert.deepEqual(r, { kind: "Word", words: "France quiz\nParis & Lyon\tdone" });
});

test("a LibreOffice Writer file gives its headings and paragraphs", async () => {
  const xml =
    "<office:text><text:h>Lesson</text:h><text:p>Count<text:s text:c=" +
    '"2"/>to ten<text:line-break/>twice</text:p></office:text>';
  const r = await docWords("lesson.odt", storedZip({ mimetype: "x", "content.xml": xml }));
  assert.deepEqual(r, { kind: "LibreOffice", words: "Lesson\nCount  to ten\ntwice" });
});

test("a PDF gives its words line by line", async () => {
  const steps =
    "BT /F1 12 Tf 72 720 Td (Hello \\(class\\)) Tj 0 -14 Td [(Second) -300 (line)] TJ ET " +
    "BT /F1 12 Tf 72 600 Td (Page end words here.) Tj ET";
  const r = await docWords("a.pdf", onePagePdf(steps));
  assert.deepEqual(r, { kind: "PDF", words: "Hello (class)\nSecond line\nPage end words here." });
});

test("a PDF's letters drawn later with a second font land in place", async () => {
  const table =
    "begincmap 1 begincodespacerange <0000> <ffff> endcodespacerange " +
    "1 beginbfchar <0003> <1eb8> endbfchar endcmap";
  const steps =
    "BT /F1 10 Tf 72 700 Td (Say ) Tj 30 0 Td ( ku aaro to the class) Tj ET " +
    "BT /F2 10 Tf 92 700 Td <0003> Tj ET";
  const r = await docWords("y.pdf", onePagePdf(steps, table));
  assert.ok("words" in r);
  if ("words" in r) assert.match(r.words, new RegExp(`^Say ${String.fromCharCode(0x1eb8)}`));
});

test("a font's letter table reads single letters and ranges", () => {
  const t = letterTable(
    "1 begincodespacerange <00> <ff> endcodespacerange 1 beginbfchar <01> <0041> endbfchar " +
      "1 beginbfrange <02> <04> <0062> endbfrange",
  );
  assert.equal(t.width, 1);
  assert.deepEqual(
    [1, 2, 3, 4].map((c) => t.table?.get(c)),
    ["A", "b", "c", "d"],
  );
});

test("pieces side by side on a line join with a space where there's a gap", () => {
  const p = (x: number, end: number, text: string) => ({ x, end, y: 100, tall: 20, text });
  assert.equal(linesOf([p(0, 20, "one"), p(36, 56, "three"), p(25, 30, "two")]), "one two three");
});

test("files it can't read say so", async () => {
  const r = await docWords("photo.bin", Uint8Array.from([0, 1, 2, 3, 0, 9]));
  assert.ok("problem" in r);
  const empty = await docWords("blank.pdf", onePagePdf("BT ET"));
  assert.ok("problem" in empty);
});

// An older Word file (LNP35) with this text kept one byte a letter: a container of 512-byte
// blocks with a block table, a list of streams, the WordDocument stream and its table stream.
function oldWordFile(text: string): Uint8Array {
  const b = new Uint8Array(512 + 18 * 512);
  const view = new DataView(b.buffer);
  const put32 = (at: number, n: number) => view.setUint32(at, n >>> 0, true);
  const put16 = (at: number, n: number) => view.setUint16(at, n, true);
  const block = (n: number) => 512 + n * 512;
  put32(0, 0xe011cfd0);
  put32(4, 0xe11ab1a1);
  put16(0x18, 0x3e);
  put16(0x1a, 3);
  put16(0x1c, 0xfffe);
  put16(0x1e, 9);
  put16(0x20, 6);
  put32(0x2c, 1);
  put32(0x30, 1);
  put32(0x38, 4096);
  put32(0x3c, 0xfffffffe);
  put32(0x44, 0xfffffffe);
  for (let k = 0; k < 109; k++) put32(0x4c + k * 4, k === 0 ? 0 : 0xffffffff);
  const fat = [0xfffffffd, 0xfffffffe];
  for (let s = 2; s < 18; s++) fat.push(s === 9 || s === 17 ? 0xfffffffe : s + 1);
  for (let k = 0; k < 128; k++) put32(block(0) + k * 4, fat[k] ?? 0xffffffff);
  const entry = (n: number, name: string, type: number, start: number, size: number) => {
    const at = block(1) + n * 128;
    for (let k = 0; k < name.length; k++) put16(at + k * 2, name.charCodeAt(k));
    put16(at + 0x40, (name.length + 1) * 2);
    b[at + 0x42] = type;
    put32(at + 0x74, start);
    put32(at + 0x78, size);
  };
  entry(0, "Root Entry", 5, 0xfffffffe, 0);
  entry(1, "WordDocument", 2, 2, 4096);
  entry(2, "0Table", 2, 10, 4096);
  const main = block(2);
  put16(main, 0xa5ec);
  put32(main + 0x4c, text.length);
  put32(main + 0x1a2, 0);
  put32(main + 0x1a6, 21);
  for (let k = 0; k < text.length; k++) b[main + 2048 + k] = text.charCodeAt(k);
  const table = block(10);
  b[table] = 2;
  put32(table + 1, 16);
  put32(table + 5, 0);
  put32(table + 9, text.length);
  put32(table + 15, 0x40000000 | 4096);
  return b;
}

test("an older Word file gives its paragraphs and table, without field codes", async () => {
  const c = String.fromCharCode;
  const text = `Rivers${c(13)}Niger${c(7)}Benue${c(7)}${c(7)}Page ${c(0x13)} PAGE ${c(0x14)}1${c(0x15)}${c(13)}`;
  const r = await docWords("old.doc", oldWordFile(text));
  assert.deepEqual(r, { kind: "Word (older)", words: "Rivers\nNiger\tBenue\nPage 1" });
});

test("rich text gives its words, not its tables of fonts and colors", async () => {
  const rtf =
    "{\\rtf1\\ansi{\\fonttbl{\\f0 Times;}}{\\colortbl;\\red0;}{\\*\\generator Pad;}" +
    "\\pard Caf\\'e9 notes\\par Say \\u7864?ku aaro\\tab now\\par}";
  const r = await docWords("notes.rtf", enc.encode(rtf));
  assert.deepEqual(r, {
    kind: "Rich text",
    words: `Caf${String.fromCharCode(0xe9)} notes\nSay ${String.fromCharCode(0x1eb8)}ku aaro\tnow`,
  });
});

test("slides give each slide's words in the order they're shown", async () => {
  const slide = (words: string) =>
    `<p:sld><a:p><a:r><a:t>${words}</a:t></a:r></a:p><a:p><a:r><a:t>more</a:t></a:r></a:p></p:sld>`;
  const pptx = storedZip({
    "ppt/presentation.xml":
      '<p:presentation><p:sldIdLst><p:sldId id="1" r:id="rId3"/><p:sldId id="2" r:id="rId2"/>' +
      "</p:sldIdLst></p:presentation>",
    "ppt/_rels/presentation.xml.rels":
      '<Relationships><Relationship Id="rId2" Target="slides/slide1.xml"/>' +
      '<Relationship Id="rId3" Target="slides/slide2.xml"/></Relationships>',
    "ppt/slides/slide1.xml": slide("Second"),
    "ppt/slides/slide2.xml": slide("First"),
  });
  assert.deepEqual(await docWords("talk.pptx", pptx), {
    kind: "PowerPoint",
    words: "Slide 1\nFirst\nmore\n\nSlide 2\nSecond\nmore",
  });
  const xml =
    '<office:presentation><draw:page draw:name="a"><text:p>Halves</text:p>' +
    "<presentation:notes><text:p>secret</text:p></presentation:notes></draw:page>" +
    '<draw:page draw:name="b"><text:p>Quarters</text:p></draw:page></office:presentation>';
  assert.deepEqual(await docWords("talk.odp", storedZip({ mimetype: "x", "content.xml": xml })), {
    kind: "LibreOffice slides",
    words: "Slide 1\nHalves\n\nSlide 2\nQuarters",
  });
});

test("a zip of files gives each file's words, in order (LNP40)", async () => {
  const zip = storedZip({
    "job/": "",
    "job/notes \u00e9.txt": "First notes",
    "job/run.sh": "echo hi",
    "__MACOSX/job/._run.sh": "junk",
    "job/old.zip": "PK",
  });
  const r = await docWords("job.zip", zip);
  assert.deepEqual(r, {
    kind: "Zip (2 files)",
    words:
      "File in the zip: job/notes \u00e9.txt (Text)\nFirst notes\n\n" +
      "File in the zip: job/run.sh (Text)\necho hi\n\n" +
      "In the zip but not read: job/old.zip",
  });
  const none = await docWords("empty.zip", storedZip({ "a/": "" }));
  assert.ok("problem" in none);
});
