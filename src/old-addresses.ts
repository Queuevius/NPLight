// needpedia.org's own addresses, answered on this copy too: put l. in front of needpedia.org in
// any address and the same page opens here, with the address left as it was typed. Records
// copied by the import keep an ID worked out from their old number, and people keep their
// old ?uuid=, so old addresses with numbers or people in them find the copies.
import type { Hono } from "hono";
import type { Database } from "./core/db/offers.ts";
import { oldSiteId } from "./core/ids/offers.ts";
import { personIdFor } from "./rooms/accounts/offers.tsx";

type Swap = [RegExp, (m: RegExpExecArray) => string];

const one = (kind: string, to: (id: string) => string) => (m: RegExpExecArray) =>
  to(oldSiteId(kind, m[1] ?? ""));

// Old address on the left, this copy's page on the right. Only pages this copy has.
export const OLD_ADDRESSES: Swap[] = [
  [/^\/about$/, () => "/accounts/about"],
  [/^\/contact_us$/, () => "/site-pages/contact"],
  [/^\/about_us$/, () => "/site-pages/about"],
  [/^\/terms$/, () => "/site-pages/terms"],
  // Not an old page: the short rules (LNP25), at a short address.
  [/^\/rules$/, () => "/site-pages/rules"],
  [/^\/privacy$/, () => "/site-pages/privacy"],
  [/^\/careers$/, () => "/site-pages/careers"],
  [/^\/faq$/, () => "/site-pages/faq"],
  [/^\/(?:master_)?admin\/faqs$/, () => "/site-pages/admin"],
  [/^\/(?:master_)?admin\/faqs\/new$/, () => "/site-pages/admin/new"],
  [
    /^\/(?:master_)?admin\/faqs\/([0-9a-z]{26})\/edit$/,
    (m) => `/site-pages/admin/${m[1] ?? ""}/edit`,
  ],
  [/^\/master_admin\/?$/, () => "/admin/master"],
  [/^\/master_admin\/activity$/, () => "/phone-alerts/activity"],
  [/^\/master_admin\/admin_histories$/, () => "/admin/admin-histories"],
  [/^\/master_admin\/how_tos$/, () => "/admin/how-tos"],
  [/^\/master_admin\/how_tos\/new$/, () => "/admin/how-tos/new"],
  [/^\/master_admin\/how_tos\/([0-9a-z]{26})\/edit$/, (m) => `/admin/how-tos/${m[1] ?? ""}/edit`],
  [/^\/master_admin\/preformatted_messages$/, () => "/admin/preformatted-messages"],
  [/^\/master_admin\/preformatted_messages\/new$/, () => "/admin/preformatted-messages/new"],
  [
    /^\/master_admin\/preformatted_messages\/([0-9a-z]{26})\/edit$/,
    (m) => `/admin/preformatted-messages/${m[1] ?? ""}/edit`,
  ],
  [/^\/pictures$/, () => "/accounts/pictures"],
  [/^\/add_pictures$/, () => "/accounts/pictures?edit=1"],
  [/^\/tracking$/, () => "/notifications/tracking"],
  [/^\/debate_tokens$/, () => "/tokens/dropped/debate"],
  [/^\/question_tokens$/, () => "/tokens/dropped/question"],
  [/^\/note_tokens$/, () => "/tokens/dropped/note"],
  [/^\/user_tutorials$/, () => "/onboarding/tutorials"],
  [/^\/master_admin\/webhooks$/, () => "/admin/webhooks"],
  [/^\/master_admin\/flags$/, () => "/admin/master-flags"],
  [/^\/master_admin\/flags\/([0-9a-z]{26})$/, (m) => `/admin/master-flags/${m[1] ?? ""}`],
  [/^\/master_admin\/tutorials$/, () => "/onboarding/admin"],
  [/^\/tutorials$/, () => "/onboarding/tours"],
  [/^\/admin\/tutorials$/, () => "/onboarding/tours/admin"],
  [/^\/admin\/tutorials\/new$/, () => "/onboarding/tours/admin/new"],
  [
    /^\/admin\/tutorials\/([0-9a-z]{26})\/edit$/,
    (m) => `/onboarding/tours/admin/${m[1] ?? ""}/edit`,
  ],
  [/^\/admin\/pop-ups$/, () => "/onboarding/admin"],
  [/^\/admin\/pop-ups\/new$/, () => "/onboarding/admin/new"],
  [/^\/admin\/pop-ups\/([0-9a-z]{26})\/edit$/, (m) => `/onboarding/admin/${m[1] ?? ""}/edit`],
  [/^\/master_admin\/tutorials\/new$/, () => "/onboarding/admin/new"],
  [/^\/admin\/feedbacks$/, () => "/admin/feedback"],
  [/^\/admin\/button_images$/, () => "/admin/button-images"],
  [/^\/master_admin\/users$/, () => "/admin/users"],
  [/^\/master_admin\/answers$/, () => "/admin/answers"],
  [/^\/master_admin\/questions$/, () => "/admin/questions"],
  [/^\/master_admin\/announcements$/, () => "/admin/announcements"],
  [/^\/master_admin\/deletions$/, () => "/admin/deletions"],
  [
    /^\/master_admin\/admin_histories\/([0-9a-z]{26})$/,
    (m) => `/admin/admin-histories/${m[1] ?? ""}`,
  ],
  [
    /^\/master_admin\/admin_histories\/(\d+)$/,
    one("admin-history", (id) => `/admin/admin-histories/${id}`),
  ],
  [/^\/users\/edit$/, () => "/notifications/settings"],
  // Not an old page: Settings at a short address (LNP41b).
  [/^\/settings$/i, () => "/notifications/settings"],
  [/^\/look-guide$/, () => "/notifications/look-guide"],
  [/^\/look-reset$/, () => "/notifications/look-reset"],
  [/^\/tags\/([^/]+)$/, (m) => `/posts?tag=${m[1] ?? ""}`],
  [/^\/wall$/, () => "/posts/wall"],
  // The old Search results page, and a post's Layers list (its Layers menu is on the post here).
  [/^\/posts\/search_result$/, () => "/posts"],
  [/^\/posts\/([0-9a-z]+)\/layers$/, (m) => `/posts/${m[1] ?? ""}`],
  [/^\/feed$/, () => "/posts/feed"],
  [/^\/post_tokens\/(note|debate|question)$/, (m) => `/tokens/old/${m[1] ?? ""}`],
  [/^\/nuclear_note$/, () => "/site-pages/nuclear-note"],
  [/^\/announcements$/, () => "/notifications/announcements"],
  [/^\/search_results$/, () => "/messages/search-results"],
  [/^\/connections$/, () => "/messages/connections"],
  [/^\/connection_requests$/, () => "/messages/connection-requests"],
  [/^\/connection_requests\/new$/, () => "/messages/add"],
  [/^\/$/, () => "/site-pages/home"],
  [/^\/chat$/, () => "/messages/find-friend"],
  [/^\/tasks\/new(?:\?.*)?$/, () => "/task-cards/new"],
  [/^\/activities$/, () => "/posts/activities"],
  [/^\/gigs\/my_accepted$/, () => "/bartering/gigs/my-accepted"],
  [/^\/transactions\/award(?:\?.*)?$/, () => "/bartering/award"],
  [/^\/feedbacks\/new$/, () => "/survey"],
  [/^\/master_admin\/chat_threads\/(\d+)$/, one("chat-thread", (id) => `/assistants/admin/${id}`)],
  [/^\/master_admin\/chat_threads\/([0-9a-z]{26})$/, (m) => `/assistants/admin/${m[1] ?? ""}`],
  [/^\/master_admin\/ai_prompts\/(\d+)$/, one("ai-prompt", (id) => `/assistants/prompts/${id}`)],
  [/^\/master_admin\/ai_prompts\/([0-9a-z]{26})$/, (m) => `/assistants/prompts/${m[1] ?? ""}`],
  [/^\/federated_inbox$/, () => "/fediverse/inbox"],
  [/^\/friends$/, () => "/messages/friends"],
  [/^\/friend_request$/, () => "/messages/requests"],
  [/^\/conversations$/, () => "/messages"],
  [/^\/conversations\/(\d+)$/, one("conversation", (id) => `/messages/c/${id}`)],
  [/^\/users\/sign_in$/, () => "/accounts/sign-in"],
  [/^\/users\/sign_up$/, () => "/accounts/sign-up"],
  [/^\/users\/password\/new$/, () => "/accounts/password/new"],
  [/^\/users\/password\/edit$/, () => "/accounts/password/edit"],
  [/^\/users\/confirmation$/, () => "/accounts/confirm-email"],
  [/^\/users\/unlock\/new$/, () => "/accounts/unlock/new"],
  [/^\/users\/unlock$/, () => "/accounts/unlock"],
  [/^\/users\/invitation\/new$/, () => "/accounts/invitation/new"],
  [/^\/users\/invitation\/accept$/, () => "/accounts/invitation/accept"],
  // Yvonne's full page, at /ai or /AI (Tony, LNP28: "/AI is where you should see your convos").
  [/^\/ai$/, () => "/assistants"],
  [/^\/AI$/, () => "/assistants"],
  // Not an old page: adding your own AI key (LNP41).
  [/^\/ai\/key$/i, () => "/assistants/key"],
  // Not an old page: a person's own servers, where their BCB's commands run (LNP42).
  [/^\/ai\/servers$/i, () => "/assistants/servers"],
  // Supporting Needpedia (LNP42e): subscribe or donate.
  [/^\/(support|donate|subscribe)$/i, () => "/assistants/support"],
  [/^\/ai\/servers\/help$/i, () => "/assistants/servers/help"],
  [/^\/bcb\/servers$/i, () => "/assistants/servers"],
  // Not an old page: everyone's BCB, their own personal AI (LNP31).
  [/^\/bcb$/i, () => "/assistants/bcb"],
  // Not an old page: the pages and files a BCB made for its person (LNP37).
  [/^\/bcb\/space$/i, () => "/assistants/space"],
  [/^\/bcb\/posts$/i, () => "/assistants/posts"],
  // Not an old page: a person's receptionist, and the page people ask it at (LNP38).
  [/^\/bcb\/receptionist$/i, () => "/assistants/receptionist"],
  [/^\/receptionist$/i, () => "/assistants/receptionist"],
  [/^\/ask\/([a-z0-9_]{1,30})$/, (m) => `/assistants/ask/${m[1] ?? ""}`],
  // Not old pages: Project Leapfrog teacher spaces (LNP30). A teacher's return link is
  // /leapfrog/ and their own code.
  [/^\/leapfrog$/, () => "/assistants/leapfrog"],
  [/^\/leapfrog\/chats$/, () => "/assistants/leapfrog/chats"],
  [/^\/leapfrog\/chats\/([0-9a-z]{26})$/, (m) => `/assistants/leapfrog/chats/${m[1] ?? ""}`],
  [/^\/leapfrog\/admin$/, () => "/assistants/leapfrog/admin"],
  [/^\/leapfrog\/([0-9A-Za-z_-]{20,60})$/, (m) => `/assistants/leapfrog/back/${m[1] ?? ""}`],
  [/^\/time_bank$/, () => "/bartering"],
  [/^\/gigs$/, () => "/bartering/gigs"],
  [/^\/gigs\/new$/, () => "/bartering/gigs/new"],
  [/^\/gigs\/search$/, () => "/bartering/search"],
  [/^\/gigs\/search_result$/, () => "/bartering/search-results"],
  [/^\/gigs\/(\d+)$/, one("gig", (id) => `/bartering/gigs/${id}`)],
  [/^\/gigs\/(\d+)\/edit$/, one("gig", (id) => `/bartering/gigs/${id}/edit`)],
  [/^\/tasks\/(\d+)$/, one("task", (id) => `/task-cards/${id}`)],
  [/^\/tasks\/(\d+)\/edit$/, one("task", (id) => `/task-cards/${id}/edit`)],
  [/^\/groups\/(\d+)$/, one("group", (id) => `/groups/${id}`)],
  [/^\/groups\/(\d+)\/edit$/, one("group", (id) => `/groups/${id}/edit`)],
  [/^\/groups\/(\d+)\/group_notifications$/, one("group", (id) => `/groups/${id}/notifications`)],
  [/^\/admin\/users\/(\d+)$/, one("user", (id) => `/admin/users/${id}`)],
  [/^\/admin\/users\/(\d+)\/user_history$/, one("user", (id) => `/admin/users/${id}/user_history`)],
  [
    /^\/master_admin\/users\/(\d+)\/user_history$/,
    one("user", (id) => `/admin/users/${id}/user_history`),
  ],
  [/^\/master_admin\/users\/(\d+)$/, one("user", (id) => `/admin/users/${id}`)],
  [/^\/admin\/answers\/(\d+)$/, one("answer", (id) => `/admin/answers/${id}`)],
  [
    /^\/admin\/blocked_ips\/(\d+)\/edit$/,
    one("blocked-ip", (id) => `/admin/blocked_ips/${id}/edit`),
  ],
  [/^\/admin\/deletions\/(\d+)$/, one("deletion", (id) => `/admin/deletions/${id}`)],
  [/^\/admin\/blocked_ips\/(\d+)$/, one("blocked-ip", (id) => `/admin/blocked_ips/${id}`)],
  [
    /^\/admin\/token_ans_debates\/(\d+)$/,
    one("token-ans-debate", (id) => `/admin/token_ans_debates/${id}`),
  ],
  [
    /^\/admin\/token_ans_debates\/(\d+)\/edit$/,
    one("token-ans-debate", (id) => `/admin/token_ans_debates/${id}/edit`),
  ],
  [/^\/master_admin\/feedbacks$/, () => "/admin/feedback"],
  [/^\/master_admin\/impacts$/, () => "/admin/impacts"],
  [/^\/master_admin\/home_videos$/, () => "/admin/home_videos"],
  [/^\/master_admin\/settings$/, () => "/admin/settings"],
  [/^\/master_admin\/impacts\/([0-9a-z]{26})$/, (m) => `/admin/impacts/${m[1] ?? ""}`],
  [
    /^\/master_admin\/questionnaires\/(\d+)$/,
    one("questionnaire", (id) => `/admin/questionnaires/${id}`),
  ],
  [/^\/master_admin\/chat_threads$/, () => "/assistants/admin"],
  [/^\/master_admin\/ai_prompts$/, () => "/assistants/prompts"],
  [/^\/master_admin\/ai_prompts\/new$/, () => "/assistants/prompts/new"],
  [/^\/master_admin\/posts$/, () => "/admin/master-posts"],
  [/^\/master_admin\/guests$/, () => "/admin/master-guests"],
  [/^\/master_admin\/admin_notices$/, () => "/admin/notices"],
  [/^\/master_admin\/user_assistant_documents$/, () => "/admin/user-documents"],
  [/^\/master_admin\/user_ai_histories\/show$/, () => "/assistants/ai-histories"],
  [/^\/master_admin\/admin_notifications$/, () => "/admin/admin_notifications"],
  [/^\/master_admin\/webhook_configurations$/, () => "/admin/webhook_configurations"],
  [/^\/(?:master_)?admin\/banned_terms$/, () => "/moderation/words"],
  [/^\/master_admin\/questionnaires$/, () => "/admin/questionnaires"],
  [/^\/master_admin\/guests\/([^/]+)$/, (m) => `/admin/master-guests/${m[1] ?? ""}`],
  [/^\/master_admin\/answers\/(\d+)$/, one("answer", (id) => `/admin/answers/${id}`)],
  [
    /^\/master_admin\/user_assistant_documents\/([0-9a-z]+)$/,
    (m) => `/admin/user-documents/${m[1] ?? ""}`,
  ],
  [/^\/master_admin\/users\/new$/, () => "/admin/users/new"],
  [/^\/(?:master_)?admin\/users\/(\d+)\/edit$/, one("user", (id) => `/admin/users/${id}/edit`)],
  [
    /^\/master_admin\/(comments|gigs|connections|post_tokens|notifications)$/,
    (m) => `/admin/${m[1] ?? ""}`,
  ],
  [/^\/admin\/comments\/(\d+)$/, one("comment", (id) => `/admin/comments/${id}`)],
  [/^\/admin\/gigs\/(\d+)$/, one("gig", (id) => `/admin/gigs/${id}`)],
  [/^\/admin\/groups\/(\d+)$/, one("group", (id) => `/admin/groups/${id}`)],
];

// This copy's page for an old address, or null when the address is not an old one.
export function pageFor(path: string): string | null {
  for (const [from, to] of OLD_ADDRESSES) {
    const m = from.exec(path);
    if (m !== null) return to(m);
  }
  return null;
}

// An old ID looks like 8-4-4-4-12 letters and numbers; this copy's IDs have no dashes.
const OLD_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Answers old addresses in place, and swaps an old ?uuid= for the person's ID here.
export function answerOldAddresses(app: Hono, db: Database): void {
  app.use("*", async (c, next) => {
    if (c.req.method !== "GET" && c.req.method !== "HEAD") return next();
    const url = new URL(c.req.url);
    let changed = false;
    const page = pageFor(url.pathname);
    // An address that leads to itself is already this copy's page (re-asking would loop).
    if (page !== null && page.split("?")[0] !== url.pathname) {
      const [path, query] = page.split("?");
      url.pathname = path ?? "/";
      for (const [k, v] of new URLSearchParams(query ?? "")) url.searchParams.set(k, v);
      changed = true;
    }
    const uuid = url.searchParams.get("uuid") ?? "";
    if (OLD_UUID.test(uuid)) {
      const id = await personIdFor(db, uuid.toLowerCase());
      if (id !== null) {
        url.searchParams.set("uuid", id);
        changed = true;
      }
    }
    if (!changed) return next();
    // The address as typed goes along, so a tutorial linked to it can pop up there.
    const headers = new Headers(c.req.raw.headers);
    headers.set("x-np-old-address", new URL(c.req.url).pathname);
    return app.fetch(new Request(url, { method: c.req.method, headers }), c.env);
  });
}
