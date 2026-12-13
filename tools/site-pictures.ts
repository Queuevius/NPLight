// Puts the site's own pictures in this copy's files: the About Us page's (the logo, the founder,
// the lead engineer and the two AI helpers) and the front page's two big buttons, copied from
// needpedia.org's own code on GitHub. Safe to run again.
// Use: NP_FILES_DIR=... node tools/site-pictures.ts
import { diskFiles } from "../src/core/adapters/offers.ts";

const dir = process.env["NP_FILES_DIR"] ?? "";
if (dir === "") throw new Error("Use: NP_FILES_DIR=... node tools/site-pictures.ts");
const from = [
  "https://raw.githubusercontent.com",
  "Queuevius",
  "Needpedia",
  "master",
  "app",
  "assets",
  "images",
  "",
].join("/");
const PICTURES: [string, string][] = [
  ["logo", "Needpedia_logo.png"],
  ["founder", "Anthony_Brasher.png"],
  ["engineer", "Murtaza.png"],
  ["lotte", "Lotte_Bergtel-Schleif.png"],
  ["florence", "Florence_Mendheim.png"],
  ["archive-button", "archive_post_new_button.png"],
  ["quick-button", "quick_share_post_new_button.png"],
];
const files = diskFiles(dir);
let copied = 0;
for (const [name, file] of PICTURES) {
  const r = await fetch(from + file);
  if (!r.ok) {
    console.log(`Not copied: ${file} (${r.status})`);
    continue;
  }
  await files.put(`site-pages/${name}`, {
    bytes: new Uint8Array(await r.arrayBuffer()),
    type: "image/png",
  });
  copied += 1;
}
console.log(`Site pictures: ${copied} of ${PICTURES.length} in place.`);
