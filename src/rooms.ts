// The list of rooms this copy runs. Protected: only a core card changes it, together with
// rooms.json. Adding a room means adding its folder in src/rooms/ and one line here.
import type { Room } from "./core/room-kit/offers.ts";
import { room as accounts } from "./rooms/accounts/offers.tsx";
import { room as posts } from "./rooms/posts/offers.tsx";
import { room as versions } from "./rooms/versions/offers.tsx";
import { room as sections } from "./rooms/sections/offers.tsx";
import { room as reactions } from "./rooms/reactions/offers.tsx";
import { room as notifications } from "./rooms/notifications/offers.tsx";
import { room as messages } from "./rooms/messages/offers.tsx";
import { room as groups } from "./rooms/groups/offers.tsx";
import { room as taskCards } from "./rooms/task-cards/offers.tsx";
import { room as bartering } from "./rooms/bartering/offers.tsx";
import { room as tokens } from "./rooms/tokens/offers.tsx";
import { room as assistants } from "./rooms/assistants/offers.tsx";
import { room as impacts } from "./rooms/impacts/offers.tsx";
import { room as topics } from "./rooms/topics/offers.tsx";
import { room as fediverse } from "./rooms/fediverse/offers.tsx";
import { room as webhooksApi } from "./rooms/webhooks-api/offers.tsx";
import { room as onboarding } from "./rooms/onboarding/offers.tsx";
import { room as survey } from "./rooms/survey/offers.tsx";
import { room as moderation } from "./rooms/moderation/offers.tsx";
import { room as admin } from "./rooms/admin/offers.tsx";
import { room as phoneAlerts } from "./rooms/phone-alerts/offers.tsx";
import { room as emailWording } from "./rooms/email-wording/offers.tsx";
import { room as sitePages } from "./rooms/site-pages/offers.tsx";
import { room as network } from "./rooms/network/offers.tsx";
import { room as bridge } from "./rooms/bridge/offers.tsx";

// In the order of rooms.json.
export const ROOMS: Room[] = [
  accounts,
  posts,
  versions,
  sections,
  reactions,
  notifications,
  messages,
  groups,
  taskCards,
  bartering,
  tokens,
  assistants,
  impacts,
  topics,
  fediverse,
  webhooksApi,
  onboarding,
  survey,
  moderation,
  admin,
  phoneAlerts,
  emailWording,
  sitePages,
  bridge,
  network,
];
