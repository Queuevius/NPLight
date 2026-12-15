// Runs where there is a send box (Yvonne's chat, comment boxes). On a computer Enter sends and
// Shift with Enter starts a new line; on a phone Enter is a new line and the arrow sends. The
// box grows as the words need more room, never covering them, and its corner still resizes it.
(() => {
  const phone = window.matchMedia("(pointer: coarse)").matches;
  for (const box of Array.from(
    document.querySelectorAll<HTMLTextAreaElement>("textarea[data-send-box]"),
  )) {
    // The script tag comes with every box, so each box is set up only once.
    if (box.dataset["ready"] === "yes") continue;
    box.dataset["ready"] = "yes";
    box.addEventListener("input", () => {
      if (box.scrollHeight <= box.clientHeight) return;
      const most = Math.round(window.innerHeight * 0.4);
      box.style.height = `${Math.min(box.scrollHeight + 2, most)}px`;
    });
    box.addEventListener("keydown", (e) => {
      if (phone || e.key !== "Enter" || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      if (box.value.trim() !== "") box.form?.requestSubmit();
    });
  }
})();
