// Runs in Yvonne's chat after she changed what a page shows. Reloads the page around the chat
// so the change shows; keep-place puts the person back where they were.
(() => {
  const outer = window.top;
  if (outer === null || outer === window) return;
  try {
    outer.sessionStorage.setItem("np-keep-place", String(Math.round(outer.scrollY)));
    outer.location.reload();
  } catch {
    // The chat sits in a page of another site: leave that page alone.
  }
})();
