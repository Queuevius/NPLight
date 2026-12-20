// Runs on Support Needpedia (LNP43). Takes the thank-you note off the address once shown, so a
// reload doesn't show it again (Tony: "when I reloaded the page the message stayed"). The
// Ask Yvonne button opens her drop-down chat in the top bar; with no drop-down it goes to /AI.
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
      drop.scrollIntoView({ block: "nearest" });
      drop.querySelector<HTMLElement>("summary")?.focus();
    });
})();
