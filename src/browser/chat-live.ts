// Runs on an open conversation (LNP50d). Tony: "I had to refresh the page to see Jolty's IM
// response in messages." Every few seconds, while the page is in view, it asks how many
// messages there are; when there are more, it brings in the new list (the words being typed
// stay) and scrolls to the newest.
(() => {
  const box = document.getElementById("chat-box");
  const id = box?.dataset["conversation"] ?? "";
  if (box === null || id === "") return;
  let shown = Number(box.dataset["count"] ?? "0");
  const down = (): void => {
    box.scrollTop = box.scrollHeight;
    box.lastElementChild?.scrollIntoView({ block: "end" });
  };
  down();
  let busy = false;
  const look = async (): Promise<void> => {
    if (busy || document.visibilityState !== "visible") return;
    busy = true;
    try {
      const r = await fetch(`/messages/c/${encodeURIComponent(id)}/count`);
      if (!r.ok) return;
      const n = ((await r.json()) as { n?: number }).n ?? 0;
      if (n <= shown) return;
      const page = await fetch(`/messages/c/${encodeURIComponent(id)}`);
      if (!page.ok) return;
      const doc = new DOMParser().parseFromString(await page.text(), "text/html");
      const fresh = doc.getElementById("chat-box");
      if (fresh === null) return;
      box.innerHTML = fresh.innerHTML;
      shown = Number(fresh.dataset["count"] ?? String(n));
      down();
    } catch {
      // A missed look is fine: the next one comes in a few seconds.
    } finally {
      busy = false;
    }
  };
  setInterval(() => void look(), 4000);
})();
