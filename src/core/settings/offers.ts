import { DEFAULT_CHATBOT } from "../adapters/offers.ts";

// Settings read once at start-up. Rooms never read settings (rule 14);
// the app hands each piece only what it needs.

export type Look = "light" | "rich";

export type Settings = {
  copyName: string;
  port: number;
  publicUrl: string;
  databaseUrl: string;
  look: Look;
  filesDir: string;
  aiKey: string;
  testRig: boolean;
  // The outside AI helper the butler button opens: one for signed-in people, one for visitors.
  chatbotUrl: string;
  guestChatbotUrl: string;
};

export function readSettings(env: Record<string, string | undefined>): Settings {
  const need = (name: string): string => {
    const v = env[name];
    if (v === undefined || v === "") throw new Error(`Missing setting ${name}`);
    return v;
  };
  const look = env["NP_LOOK"] ?? "light";
  if (look !== "light" && look !== "rich") throw new Error("NP_LOOK must be light or rich");
  const port = Number(need("NP_PORT"));
  if (!Number.isInteger(port) || port <= 0) throw new Error("NP_PORT must be a whole number");
  return {
    copyName: need("NP_COPY_NAME"),
    port,
    publicUrl: need("NP_PUBLIC_URL").replace(/\/$/, ""),
    databaseUrl: need("NP_DATABASE_URL"),
    look,
    filesDir: env["NP_FILES_DIR"] ?? "",
    aiKey: env["NP_AI_KEY"] ?? "",
    testRig: env["NP_TEST_RIG"] === "1",
    chatbotUrl: env["NP_CHATBOT_URL"] || DEFAULT_CHATBOT,
    guestChatbotUrl: env["NP_GUEST_CHATBOT_URL"] || env["NP_CHATBOT_URL"] || DEFAULT_CHATBOT,
  };
}
