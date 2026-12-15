// Runs in Yvonne's chat after she changed what a page shows. Reloads the page around the chat
// so the change shows; keep-place puts the person back where they were.
(() => {
  const outer = window.top;
  if (outer === null || outer === window) return;
  // Some browsers (Firefox) bring a frame back at its last address on reload. Taking the
  // reload sign off this chat's address first stops the page reloading again and again.
  const here = new URL(window.location.href);
  here.searchParams.delete("changed");
  window.history.replaceState(null, "", here.toString());
  try {
    outer.sessionStorage.setItem("np-keep-place", String(Math.round(outer.scrollY)));
    outer.location.reload();
  } catch {
    // The chat sits in a page of another site: leave that page alone.
  }
})();
