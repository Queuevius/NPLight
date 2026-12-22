// How the captains' answers are counted (LNP54), kept apart so it can be tested by itself.
// Tony's rules (docs/np-federation-protocol.md has his words):
// - join: one captain starts it. If more than half of all the other captains veto within the
//   week, the server can't join. Saying nothing lets it join.
// - part: each server goes the way more than half of its captains choose. Saying nothing stays
//   with the larger network. The parting server leaves unless more than half of its own other
//   captains say stay.
// - remove: goes ahead only when more than half of the captains outside that server agree (the
//   one who asked counts). Saying nothing keeps it.
// It ends early when nobody is left who could change it.
export type AskKind = "join" | "part" | "remove";
export type HostCount = { host: string; capts: number | null };
export type Answer = { host: string; answer: string };
export type Outcome = { state: "open" | "yes" | "no"; going: string[] };

export const ANSWERS: Record<AskKind, readonly string[]> = {
  join: ["fine", "veto"],
  part: ["stay", "with"],
  remove: ["agree", "keep"],
};

export function outcome(
  kind: AskKind,
  subject: string,
  hosts: HostCount[],
  answers: Answer[],
  ended: boolean,
): Outcome {
  const open: Outcome = { state: "open", going: [] };
  const count = (answer: string, host?: string): number =>
    answers.filter((a) => a.answer === answer && (host === undefined || a.host === host)).length;
  const asked =
    kind === "remove"
      ? hosts.filter((h) => h.host !== subject)
      : kind === "part" && hosts.length <= 2
        ? hosts.filter((h) => h.host === subject)
        : hosts;
  const known = asked.every((h) => h.capts !== null);
  if (!known && !ended) return open;
  const total = asked.reduce((n, h) => n + (h.capts ?? 0), 0);
  const names = new Set(asked.map((h) => h.host));
  const allSaid = known && answers.filter((a) => names.has(a.host)).length >= total;
  if (kind === "join") {
    const others = total - count("started");
    if (count("veto") > 0 && count("veto") * 2 > others) return { state: "no", going: [] };
    return ended || allSaid ? { state: "yes", going: [] } : open;
  }
  if (kind === "remove") {
    if ((count("agree") + count("started")) * 2 > total) return { state: "yes", going: [] };
    if (ended || allSaid || count("keep") * 2 >= total) return { state: "no", going: [] };
    return open;
  }
  const own = (hosts.find((h) => h.host === subject)?.capts ?? 1) - 1;
  if (count("stay", subject) > 0 && count("stay", subject) * 2 > own)
    return { state: "no", going: [] };
  if (!ended && !allSaid) return open;
  const going = hosts
    .filter((h) => h.host === subject || goesWith(h.capts, count("with", h.host)))
    .map((h) => h.host);
  return { state: "yes", going };
}

// Whether a server goes with the one that is parting.
export function goesWith(capts: number | null, withThem: number): boolean {
  return withThem > 0 && withThem * 2 > (capts ?? 0);
}
