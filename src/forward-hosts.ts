// Other addresses of one copy. needpedia.org's NP Light also answers at www.needpedia.org and
// l.needpedia.org; a page asked for there opens at the same place on the public address, so
// old links and bookmarks keep working and everyone signs in at one address.
// Only pages are sent on (GET and HEAD). Forms and programs posting to an old address are
// answered where they are, and the phone feed (/phone-alerts/) always answers on any address.
import type { Settings } from "./core/settings/offers.ts";

// The address to send the visitor to, or null to answer here.
export function forwardTo(
  settings: Pick<Settings, "publicUrl" | "forwardHosts">,
  method: string,
  host: string,
  path: string,
  search: string,
): string | null {
  if (method !== "GET" && method !== "HEAD") return null;
  const name = host.toLowerCase().replace(/:\d+$/, "");
  if (name === "" || !settings.forwardHosts.includes(name)) return null;
  if (path.startsWith("/phone-alerts/")) return null;
  const home = settings.publicUrl.replace(/\/$/, "");
  if (new URL(home).hostname === name) return null;
  return home + path + search;
}
