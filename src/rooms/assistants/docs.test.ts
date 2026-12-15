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
