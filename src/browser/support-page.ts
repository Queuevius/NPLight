// Runs on Support Needpedia (LNP43). Takes the thank-you note off the address once shown, so a
// reload doesn't show it again (Tony: "when I reloaded the page the message stayed"). The
// Ask Yvonne button opens her drop-down chat in the top bar; with no drop-down it goes to /AI.
// LNP43c: the Subscribe box says what the chosen amount gets, as it changes.
// LNP44: PayPal's own button for a subscription waiting to be paid. PayPal's script loads only
// here, only then; once the person approves, PayPal's subscription ID is sent back to us.
type PayPalButtons = {
  Buttons(o: Record<string, unknown>): { render(el: HTMLElement): Promise<void> };
};
(() => {
  const box = document.querySelector<HTMLElement>("#paypal-subscribe");
  const wait = document.querySelector<HTMLElement>(".support-pay-wait");
  const sent = document.querySelector<HTMLFormElement>("#support-paid-form");
  if (box === null || sent === null) return;
  const say = (words: string) => {
    if (wait !== null) wait.textContent = words;
  };
  const script = document.createElement("script");
  script.src = box.dataset["script"] ?? "";
  script.dataset["namespace"] = "paypalNeedpedia";
  script.addEventListener("error", () =>
    say("PayPal's button didn't load. Please reload the page."),
  );
  script.addEventListener("load", () => {
    const pp = (window as unknown as { paypalNeedpedia?: PayPalButtons }).paypalNeedpedia;
    if (pp === undefined) {
      say("PayPal's button didn't load. Please reload the page.");
      return;
    }
    const once = box.dataset["once"] === "yes";
    const field = (name: string) => sent.querySelector<HTMLInputElement>(`input[name=${name}]`);
    // Paying once (LNP44b): an order for the whole amount instead of a subscription.
    const how = once
      ? {
          createOrder: (_d: unknown, actions: { order: { create(o: unknown): unknown } }) =>
            actions.order.create({
              intent: "CAPTURE",
              purchase_units: [
                {
                  custom_id: box.dataset["ours"] ?? "",
                  description: box.dataset["what"] ?? "Needpedia",
                  amount: { currency_code: "USD", value: `${box.dataset["quantity"] ?? "1"}.00` },
                },
              ],
            }),
          onApprove: (data: { orderID?: string }) => {
            const f = field("order_id");
            if (f === null) return;
            f.value = data.orderID ?? "";
            say("Thank you! Finishing up.");
            sent.submit();
          },
        }
      : {
          createSubscription: (
            _d: unknown,
            actions: { subscription: { create(o: unknown): unknown } },
          ) =>
            actions.subscription.create({
              plan_id: box.dataset["plan"] ?? "",
              quantity: box.dataset["quantity"] ?? "1",
              custom_id: box.dataset["ours"] ?? "",
            }),
          onApprove: (data: { subscriptionID?: string }) => {
            const f = field("paypal_id");
            if (f === null) return;
            f.value = data.subscriptionID ?? "";
            say("Thank you! Finishing up.");
            sent.submit();
          },
        };
    pp.Buttons({
      style: {
        shape: "pill",
        color: "gold",
        layout: "vertical",
        label: once ? "pay" : "subscribe",
      },
      ...how,
      onCancel: () => say("Not started. Press the button again whenever you like."),
      onError: () => say("PayPal had a problem. Please try again, or write to Info@Needpedia.org."),
    })
      .render(box)
      .then(() => say(""))
      .catch(() => say("PayPal's button didn't load. Please reload the page."));
  });
  document.head.appendChild(script);
  box.scrollIntoView({ block: "center" });
})();
(() => {
  const here = new URL(window.location.href);
  if (here.searchParams.has("note")) {
    here.searchParams.delete("note");
    window.history.replaceState(null, "", here.toString());
  }
  for (const a of document.querySelectorAll<HTMLAnchorElement>("a[data-open-helper]"))
    a.addEventListener("click", (e) => {
      const drop = document.querySelector<HTMLDetailsElement>("details#helper-drop");
      if (drop === null) return;
      e.preventDefault();
      drop.open = true;
      window.scrollTo({ top: 0, behavior: "smooth" });
      drop.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
    });
  const form = document.querySelector<HTMLFormElement>("form.support-sub-form");
  const gets = form?.querySelector<HTMLElement>(".support-gets");
  if (form === null || form === undefined || gets === null || gets === undefined) return;
  const show = () => {
    const what = form.querySelector<HTMLInputElement>("input[name=what]:checked")?.value ?? "space";
    const box = form.querySelector<HTMLInputElement>("input[name=dollars]");
    const dollars = Math.max(0, Math.floor(Number(box?.value ?? "0")));
    // Monthly or one time (LNP44b): the words beside the amount and on the button change too.
    const once =
      form.querySelector<HTMLInputElement>("input[name=often]:checked")?.value === "once";
    const per = form.querySelector<HTMLElement>(".support-per");
    if (per !== null) per.textContent = once ? "one time" : "a month";
    const go = document.querySelector<HTMLElement>(".support-sub-go");
    if (go !== null) go.textContent = once ? "Pay once" : "Subscribe";
    if (dollars < 1) {
      gets.textContent = "Pick at least $1.";
      return;
    }
    const gb = dollars * Number(gets.dataset["space"] ?? "1");
    const credits = dollars * Number(gets.dataset["ai"] ?? "5000");
    const each = once ? "" : " each month";
    gets.textContent =
      what === "ai"
        ? `You get ${credits.toLocaleString("en-US")} more AI credits${each}.`
        : what === "donate"
          ? once
            ? `You give $${dollars} once to support Needpedia. Thank you, it's tremendously helpful!`
            : `You give $${dollars} a month to support Needpedia. This helps us budget future expenses and is tremendously helpful. Thank you!`
          : once
            ? `You get your server space limit raised by ${gb} GB for a month.`
            : `You get your server space limit raised by ${gb} GB.`;
  };
  form.addEventListener("input", show);
  form.addEventListener("change", show);
  show();
})();
