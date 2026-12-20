// The bar over a Tasks section (LNP46d): sort the cards (Newest first and others), show only
// one priority or only cards with pictures, and pick big cards, small cards or a list. Tony:
// "I'm guessing users will want a way to see more at a time, and to filter them by different
// stats on cards, including date ("Newest")." The size is kept in this browser.
(() => {
  const SIZE_KEY = "np-task-size";
  const num = (el: HTMLElement, key: string) => Number(el.dataset[key] ?? "0");
  const ways: Record<string, (a: HTMLElement, b: HTMLElement) => number> = {
    newest: (a, b) => num(b, "at") - num(a, "at"),
    oldest: (a, b) => num(a, "at") - num(b, "at"),
    checkback: (a, b) =>
      (num(a, "checkback") || Number.MAX_SAFE_INTEGER) -
      (num(b, "checkback") || Number.MAX_SAFE_INTEGER),
    urgent: (a, b) => num(b, "urgency") - num(a, "urgency") || num(b, "at") - num(a, "at"),
    fewest: (a, b) => num(a, "hours") - num(b, "hours"),
    most: (a, b) => num(b, "hours") - num(a, "hours"),
    talked: (a, b) => num(b, "comments") - num(a, "comments"),
  };
  for (const bar of document.querySelectorAll<HTMLFormElement>("form.tkc-bar")) {
    const section = bar.closest<HTMLElement>(".tk-section");
    if (section === null) continue;
    const sort = bar.querySelector<HTMLSelectElement>('select[name="sort"]');
    const only = bar.querySelector<HTMLSelectElement>('select[name="only"]');
    const pics = bar.querySelector<HTMLInputElement>('input[name="pictures"]');
    const size = bar.querySelector<HTMLSelectElement>('select[name="size"]');
    const apply = () => {
      const way = ways[sort?.value ?? "newest"] ?? ways["newest"];
      for (const grid of section.querySelectorAll<HTMLElement>(".tkc-grid")) {
        const cards = [...grid.querySelectorAll<HTMLElement>(":scope > .tkc")];
        if (way !== undefined) cards.sort(way);
        for (const card of cards) {
          const keep =
            (only === null || only.value === "" || card.dataset["priority"] === only.value) &&
            (pics === null || !pics.checked || card.dataset["pic"] === "yes");
          card.hidden = !keep;
          grid.append(card);
        }
      }
      const s = size?.value ?? "big";
      section.dataset["size"] = s;
      try {
        window.localStorage.setItem(SIZE_KEY, s);
      } catch {
        // No storage here: the size just isn't remembered.
      }
    };
    try {
      const kept = window.localStorage.getItem(SIZE_KEY);
      if (size !== null && kept !== null && [...size.options].some((o) => o.value === kept))
        size.value = kept;
    } catch {
      // No storage here.
    }
    bar.addEventListener("change", apply);
    bar.addEventListener("submit", (e) => e.preventDefault());
    bar.hidden = false;
    apply();
  }
})();
