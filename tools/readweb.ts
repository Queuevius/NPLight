// Prints a web page as plain text, for workers reading guides such as Daneelnet.
// Use: readweb ADDRESS [MOST_CHARACTERS]
const address = process.argv[2];
const most = Number(process.argv[3] ?? "60000");
if (address === undefined || !/^https?:\/\//.test(address)) {
  console.log("Use: readweb ADDRESS [MOST_CHARACTERS]");
  process.exit(2);
}
const res = await fetch(address, { redirect: "follow" });
let text = await res.text();
if ((res.headers.get("content-type") ?? "").includes("html")) {
  text = text
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|p|div|li|h[1-6]|tr)\b[^>]*>/gi, "\n")
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>/gi, " [$1] ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n");
}
console.log(`${res.status} ${address}\n${text.trim().slice(0, most)}`);
