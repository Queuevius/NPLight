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
  // The Mailjet key and secret, joined by a colon; empty for no emails.
  mailKey: string;
  // The texting service's key (see textsFor in the adapters); empty for no texts.
  textKey: string;
  // PayPal's app keys for monthly payments (see paymentsFor in the adapters); empty for none.
  payKey: string;
  // Where posts also go on social media (see socialFor in the adapters); empty for nowhere.
  socialKeys: string;
  // The AI model asked through OpenRouter; empty for the usual one.
  aiModel: string;
  testRig: boolean;
  // An outside AI helper for the butler button instead of this copy's own: one for signed-in
  // people, one for visitors. Empty for this copy's own helper.
  chatbotUrl: string;
  guestChatbotUrl: string;
  // Other addresses of this copy (such as www.needpedia.org or l.needpedia.org): pages asked
  // for there open at the same place on the public address. Empty for none.
  forwardHosts: string[];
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
    aiKey: (env["NP_AI_KEY"] ?? "").trim(),
    mailKey: (env["NP_MAIL_KEY"] ?? "").trim(),
    textKey: (env["NP_TEXT_KEY"] ?? "").trim(),
    payKey: (env["NP_PAY_KEY"] ?? "").trim(),
    socialKeys: (env["NP_SOCIAL_KEYS"] ?? "").trim(),
    aiModel: env["NP_AI_MODEL"] ?? "",
    testRig: env["NP_TEST_RIG"] === "1",
    chatbotUrl: env["NP_CHATBOT_URL"] ?? "",
    guestChatbotUrl: env["NP_GUEST_CHATBOT_URL"] || env["NP_CHATBOT_URL"] || "",
    forwardHosts: (env["NP_FORWARD_HOSTS"] ?? "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter((h) => h !== ""),
  };
}
