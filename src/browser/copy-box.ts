// A Copy button beside a box of text (the receptionist's ask page address, LNP39): it copies
// what the box holds and says Copied for a moment.
(() => {
  for (const b of Array.from(
    document.querySelectorAll<HTMLButtonElement>("button[data-copy-of]"),
  )) {
    if (b.dataset["ready"] === "yes") continue;
    b.dataset["ready"] = "yes";
    b.addEventListener("click", () => {
      const box = document.getElementById(b.dataset["copyOf"] ?? "");
      if (!(box instanceof HTMLInputElement)) return;
      const done = (): void => {
        b.textContent = "Copied";
        window.setTimeout(() => {
          b.textContent = "Copy";
        }, 1500);
      };
      if (navigator.clipboard !== undefined && window.isSecureContext) {
        void navigator.clipboard.writeText(box.value).then(done);
        return;
      }
      box.select();
      try {
        document.execCommand("copy");
        done();
      } catch {
        // The address is selected, so it can still be copied by hand.
      }
    });
  }
})();
