// A form whose button takes a while (LNP50d, Jolty's Post one now). Tony: "When I hit "Post one
// now" there's no indication it worked, wait, it takes awhile, maybe there should be a 'one
// moment' message". On sending, the button greys out and shows the form's data-busy words.
(() => {
  for (const form of Array.from(document.querySelectorAll<HTMLFormElement>("form[data-busy]"))) {
    form.addEventListener("submit", () => {
      const words = form.dataset["busy"] ?? "One moment...";
      const button = form.querySelector<HTMLButtonElement>("button[type=submit]");
      if (button !== null) {
        button.textContent = words;
        button.setAttribute("aria-busy", "true");
        window.setTimeout(() => {
          button.disabled = true;
        }, 0);
      }
    });
  }
})();
