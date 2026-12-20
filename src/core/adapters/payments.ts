// Monthly payments through PayPal (LNP44). Tony (LNP43): "We're finishing this next session
// right? How does paypal enable us to charge people repeately (monthly)?" PayPal Subscriptions:
// one plan at $1 a month that people buy a quantity of, so $5 a month is 5 of it. The plan is
// made by this code the first time it's needed, with Tony's app keys; the keys live only in the
// server's data folder (the file paypal-key: CLIENT_ID:SECRET, or sandbox:CLIENT_ID:SECRET for
// PayPal's practice copy). People approve on PayPal's own button; nothing here sees a card.
// The stand-in for tests never uses the network.

// One PayPal subscription as we care about it. status: pending (made, not yet running), active,
// or ended (cancelled, suspended or run out). ours is our own subscription ID, given to PayPal
// when the person pressed the button. lastPaid is the time of the newest payment, if any.
export type PaySub = {
  id: string;
  status: "pending" | "active" | "ended";
  planId: string;
  quantity: number;
  ours: string;
  lastPaid: string | null;
};

export interface Payments {
  // False when this copy has no PayPal keys: subscriptions are then only asked for.
  ready: boolean;
  // The address of PayPal's button script, for the browser (empty when not ready): one for
  // monthly subscriptions, one for paying once (LNP44b).
  buttonScript: string;
  onceScript: string;
  // Makes the $1 a month plan people buy a quantity of; its ID, or null when it failed.
  makePlan(): Promise<string | null>;
  check(id: string): Promise<PaySub | null>;
  cancel(id: string, reason: string): Promise<boolean>;
  // Takes a one-time payment the person approved on PayPal's button: our ID and the whole
  // dollars paid, or null when it wasn't taken.
  capture(orderId: string): Promise<{ ours: string; dollars: number } | null>;
}

// PayPal's order IDs: capital letters and numbers.
export function orderIdOk(id: string): boolean {
  return /^[A-Z0-9]{6,40}$/.test(id);
}

const LIVE_API = "https://api-m.paypal.com";
const PRACTICE_API = "https://api-m.sandbox.paypal.com";
const BUTTON_SCRIPT = "https://www.paypal.com/sdk/js";

// PayPal's subscription IDs: I, a dash, then capital letters and numbers.
export function paySubIdOk(id: string): boolean {
  return /^I-[A-Za-z0-9-]{4,60}$/.test(id);
}

function statusOf(s: string): PaySub["status"] {
  if (s === "ACTIVE") return "active";
  if (s === "APPROVAL_PENDING" || s === "APPROVED") return "pending";
  return "ended";
}

function notConfigured(): Payments {
  return {
    ready: false,
    buttonScript: "",
    onceScript: "",
    makePlan: () => Promise.resolve(null),
    check: () => Promise.resolve(null),
    cancel: () => Promise.resolve(false),
    capture: () => Promise.resolve(null),
  };
}

function realPayments(key: string): Payments {
  const parts = key.split(":").map((p) => p.trim());
  const practice = parts[0] === "sandbox";
  if (practice) parts.shift();
  const clientId = parts[0] ?? "";
  const secret = parts[1] ?? "";
  if (clientId === "" || secret === "") return notConfigured();
  const api = practice ? PRACTICE_API : LIVE_API;
  let token = "";
  let tokenUntil = 0;
  const getToken = async (): Promise<string> => {
    if (token !== "" && Date.now() < tokenUntil) return token;
    const res = await fetch(`${api}/v1/oauth2/token`, {
      method: "POST",
      headers: {
        authorization: "Basic " + Buffer.from(`${clientId}:${secret}`).toString("base64"),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`PayPal sign-in failed (${res.status})`);
    const got = (await res.json()) as { access_token?: string; expires_in?: number };
    token = got.access_token ?? "";
    tokenUntil = Date.now() + Math.max(60, (got.expires_in ?? 600) - 120) * 1000;
    return token;
  };
  const call = async (method: string, path: string, body?: unknown): Promise<Response> => {
    const headers: Record<string, string> = {
      authorization: `Bearer ${await getToken()}`,
      "content-type": "application/json",
      prefer: "return=representation",
    };
    return fetch(`${api}${path}`, {
      method,
      headers,
      body: body === undefined ? null : JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  };
  return {
    ready: true,
    buttonScript:
      `${BUTTON_SCRIPT}?client-id=${encodeURIComponent(clientId)}` +
      "&vault=true&intent=subscription&currency=USD",
    onceScript:
      `${BUTTON_SCRIPT}?client-id=${encodeURIComponent(clientId)}` + "&intent=capture&currency=USD",
    async capture(orderId: string): Promise<{ ours: string; dollars: number } | null> {
      if (!orderIdOk(orderId)) return null;
      try {
        const res = await call("POST", `/v2/checkout/orders/${orderId}/capture`, {});
        if (!res.ok) return null;
        type Unit = {
          custom_id?: string;
          payments?: {
            captures?: {
              status?: string;
              custom_id?: string;
              amount?: { value?: string; currency_code?: string };
            }[];
          };
        };
        const o = (await res.json()) as { status?: string; purchase_units?: Unit[] };
        const unit = o.purchase_units?.[0];
        const got = unit?.payments?.captures?.[0];
        if (o.status !== "COMPLETED" || got === undefined || got.status !== "COMPLETED")
          return null;
        if (got.amount?.currency_code !== "USD") return null;
        const dollars = Number(got.amount.value ?? "0");
        if (!Number.isInteger(dollars)) return null;
        return { ours: got.custom_id ?? unit?.custom_id ?? "", dollars };
      } catch {
        return null;
      }
    },
    async makePlan(): Promise<string | null> {
      try {
        const product = await call("POST", "/v1/catalogs/products", {
          name: "Needpedia subscription",
          description: "Server space, AI credits or a monthly donation to Needpedia",
          type: "SERVICE",
        });
        if (!product.ok) return null;
        const productId = ((await product.json()) as { id?: string }).id ?? "";
        if (productId === "") return null;
        const plan = await call("POST", "/v1/billing/plans", {
          product_id: productId,
          name: "Needpedia monthly, $1 each",
          description: "Pick how many dollars a month",
          status: "ACTIVE",
          quantity_supported: true,
          billing_cycles: [
            {
              frequency: { interval_unit: "MONTH", interval_count: 1 },
              tenure_type: "REGULAR",
              sequence: 1,
              total_cycles: 0,
              pricing_scheme: { fixed_price: { value: "1", currency_code: "USD" } },
            },
          ],
          payment_preferences: {
            auto_bill_outstanding: true,
            setup_fee_failure_action: "CONTINUE",
            payment_failure_threshold: 2,
          },
        });
        if (!plan.ok) return null;
        return ((await plan.json()) as { id?: string }).id ?? null;
      } catch {
        return null;
      }
    },
    async check(id: string): Promise<PaySub | null> {
      if (!paySubIdOk(id)) return null;
      try {
        const res = await call("GET", `/v1/billing/subscriptions/${id}`);
        if (!res.ok) return null;
        const s = (await res.json()) as {
          id?: string;
          status?: string;
          plan_id?: string;
          quantity?: string;
          custom_id?: string;
          billing_info?: { last_payment?: { time?: string } };
        };
        return {
          id: s.id ?? id,
          status: statusOf(s.status ?? ""),
          planId: s.plan_id ?? "",
          quantity: Number(s.quantity ?? "1"),
          ours: s.custom_id ?? "",
          lastPaid: s.billing_info?.last_payment?.time ?? null,
        };
      } catch {
        return null;
      }
    },
    async cancel(id: string, reason: string): Promise<boolean> {
      if (!paySubIdOk(id)) return false;
      try {
        const res = await call("POST", `/v1/billing/subscriptions/${id}/cancel`, {
          reason: reason.slice(0, 120) || "Stopped on Needpedia",
        });
        // 204 when cancelled; 422 when it was already over.
        return res.status === 204 || res.status === 422;
      } catch {
        return false;
      }
    },
  };
}

// The stand-in: a subscription ID I-TEST-OURS-QUANTITY is active and paid once (add -WAIT for
// one not yet running, -GONE for one that ended). Cancelling always works.
export function standInPayments(): Payments {
  return {
    ready: true,
    buttonScript: "/stand-in-paypal.js",
    onceScript: "/stand-in-paypal.js",
    capture(orderId: string): Promise<{ ours: string; dollars: number } | null> {
      // A stand-in order ID: TEST, our ID in capitals, D, then the dollars.
      const m = /^TEST([A-Z0-9]{26})D(\d{1,3})$/.exec(orderId);
      if (m === null) return Promise.resolve(null);
      return Promise.resolve({ ours: (m[1] ?? "").toLowerCase(), dollars: Number(m[2]) });
    },
    makePlan: () => Promise.resolve("P-STANDIN"),
    check(id: string): Promise<PaySub | null> {
      const m = /^I-TEST-([a-z0-9]{26})-(\d{1,3})(-WAIT|-GONE)?$/.exec(id);
      if (m === null) return Promise.resolve(null);
      const end = m[3] ?? "";
      return Promise.resolve({
        id,
        status: end === "-WAIT" ? "pending" : end === "-GONE" ? "ended" : "active",
        planId: "P-STANDIN",
        quantity: Number(m[2]),
        ours: m[1] ?? "",
        lastPaid: end === "-WAIT" ? null : "2026-12-01T10:00:00Z",
      });
    },
    cancel: (id: string) => Promise.resolve(paySubIdOk(id)),
  };
}

export function paymentsFor(key: string, testRig: boolean): Payments {
  if (testRig) return standInPayments();
  return key === "" ? notConfigured() : realPayments(key);
}
