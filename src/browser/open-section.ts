// Settings (LNP41c): every section starts folded. Coming back to a section (an address ending
// #look, #updates, ...) unfolds that one and shows it.
(() => {
  const open = () => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id === "") return;
    const box = document.getElementById(id);
    if (box instanceof HTMLDetailsElement) {
      box.open = true;
      box.scrollIntoView({ block: "start" });
    }
  };
  open();
  window.addEventListener("hashchange", open);
})();
