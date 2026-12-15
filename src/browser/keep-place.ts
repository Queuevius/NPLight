// Runs on every page. When Yvonne changed what a page shows (a person's feed choices or Vyybe
// Meter), her chat reloaded the page: this puts the person back where they were reading and
// opens her chat again, so they see her answer.
(() => {
  let saved: string | null = null;
  try {
    saved = sessionStorage.getItem("np-keep-place");
    sessionStorage.removeItem("np-keep-place");
  } catch {
    return;
  }
  if (saved === null) return;
  const y = Number(saved);
  const drop = document.getElementById("helper-drop");
  if (drop instanceof HTMLDetailsElement) drop.open = true;
  if (!Number.isFinite(y)) return;
  window.scrollTo(0, y);
  // Pictures can change the page's height as they load, so once more when all are in.
  window.addEventListener("load", () => window.scrollTo(0, y), { once: true });
})();
