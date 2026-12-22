// Yvonne writes posts for people (LNP54). Tony: "Yvonne needs to be able to make posts for
// users." She writes the whole post in her answer, between [[write-post: ...]] and
// [[/write-post]]; the chat shows it as a card with two buttons: Post it (it goes up as the
// person's own post) and Change it first (the ordinary form, filled in). Nothing is posted
// until the person presses one, so a misunderstanding never ends up on the site.
import { Button, Hidden } from "../../theme/offers.tsx";

export const POST_KINDS: Record<string, string> = {
  subject: "Subject",
  problem: "Problem",
  idea: "Idea",
  social: "Social media post",
  quick: "Quick share",
  have: "Have",
  want: "Want",
};
const MARK = /\[\[\s*write-post\s*:([^\]]*)\]\]([\s\S]*?)\[\[\s*\/\s*write-post\s*\]\]/gi;
const NUMBER = /^[a-z]{0,4}[0-9]{1,15}$/;

export type Draft = { type: string; under: string; tags: string; title: string; body: string };
export type DraftPiece = { text: string } | { draft: Draft };

// Told to her for signed-in people.
export const WRITE_POST = [
  "\n\nWriting posts for them: when they ask you to make a post, write it yourself, ready to go.",
  "First ask (all at once, only what you can't tell from the chat) what it's about and which",
  "kind it is: subject (a topic), problem (goes under a Subject), idea (a fix, goes under a",
  "Problem), social (their Wall), quick, have or want. Then write a line",
  "[[write-post: type=idea; under=48; tags=water,parks; title=The title]], the post's text on",
  "the lines after it, and a line [[/write-post]]. under is the number in the address of the",
  "Subject or Problem it goes under (leave it out if you don't know it: they pick it on the",
  "form). They see the post with a Post it button and a Change it first button. Nothing is",
  "posted until they press one, so never say it is posted; say to press Post it. If they want",
  "changes, write the whole post again the same way.",
].join(" ");

// An answer cut into its words and the posts written in it.
export function draftsIn(answer: string): DraftPiece[] {
  const out: DraftPiece[] = [];
  let at = 0;
  for (const m of answer.matchAll(MARK)) {
    const start = m.index ?? 0;
    if (answer.slice(at, start).trim() !== "") out.push({ text: answer.slice(at, start).trim() });
    at = start + m[0].length;
    const said = new Map<string, string>();
    // The title comes last and may hold a semicolon itself.
    const head = m[1] ?? "";
    const cutAt = head.search(/(^|;)\s*title\s*=/i);
    const title = cutAt < 0 ? "" : head.slice(cutAt).replace(/^;?\s*title\s*=/i, "");
    for (const part of (cutAt < 0 ? head : head.slice(0, cutAt)).split(";")) {
      const eq = part.indexOf("=");
      if (eq > 0) said.set(part.slice(0, eq).trim().toLowerCase(), part.slice(eq + 1).trim());
    }
    const type = (said.get("type") ?? "").toLowerCase();
    const under = (said.get("under") ?? "").toLowerCase().replace(/^.*\//, "");
    out.push({
      draft: {
        type: Object.hasOwn(POST_KINDS, type) ? type : "social",
        under: NUMBER.test(under) ? under : "",
        tags: (said.get("tags") ?? "").slice(0, 300),
        title: title.trim().slice(0, 200),
        body: (m[2] ?? "").trim(),
      },
    });
  }
  if (answer.slice(at).trim() !== "") out.push({ text: answer.slice(at).trim() });
  return out;
}

// The answer as one plain text, for the list of chats.
export function withoutDrafts(answer: string): string {
  return answer.replace(MARK, "\n(A post, ready to go.)");
}

export function DraftCard(props: { draft: Draft }) {
  const d = props.draft;
  const place = d.type === "idea" ? "problem_id" : d.type === "problem" ? "subject_id" : "";
  return (
    <div class="bcb-post">
      <strong>{d.title}</strong>
      <div class="meta">
        {POST_KINDS[d.type]}
        {place === "" || d.under === "" ? null : (
          <>
            {" "}
            under{" "}
            <a href={`/posts/${d.under}`} target="_top">
              post {d.under}
            </a>
          </>
        )}
        {d.tags === "" ? null : `, tags: ${d.tags}`}
      </div>
      <div class="bcb-post-body">{d.body}</div>
      <form method="post" action="/posts/new" target="_top">
        <Hidden name="type" value={d.type} />
        <Hidden name="parent" value="" />
        <Hidden name="layer" value="" />
        {place === "" ? null : <Hidden name={place} value={d.under} />}
        <Hidden name="tags" value={d.tags} />
        <Hidden name="title" value={d.title} />
        <Hidden name="body" value={d.body} />
        <Button label="Post it" />{" "}
        <Button label="Change it first" kind="plain" name="first" value="look" />
      </form>
    </div>
  );
}
