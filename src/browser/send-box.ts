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
      if (box.value.trim() !== "" || picked(box) > 0) box.form?.requestSubmit();
    });
    // A picture button in the same box: say how many pictures (or files) are ready to go.
    const button = box.form?.querySelector<HTMLInputElement>("input[data-send-pictures]");
    const said = box.form?.querySelector<HTMLElement>("[data-send-picked]");
    if (button !== null && button !== undefined && said !== null && said !== undefined) {
      button.addEventListener("change", () => {
        const n = button.files?.length ?? 0;
        const what = button.dataset["sendPictures"] === "files" ? "file" : "picture";
        said.textContent = n === 0 ? "" : n === 1 ? `1 ${what} ready` : `${n} ${what}s ready`;
      });
    }
  }
})();

function picked(box: HTMLTextAreaElement): number {
  const button = box.form?.querySelector<HTMLInputElement>("input[data-send-pictures]");
  return button?.files?.length ?? 0;
}

// Stop (LNP32): a chat form with an ask field names each message it sends. Once sent, the
// arrow's circle turns into a red Stop button until the answer comes. Pressing it says it's
// stopping and stops three ways, so it works on phones too: it tells the site (a beacon, and a
// request that outlives the page as a second try), stops the page waiting for the answer, and
// opens the chat again without it. The site throws that answer away and doesn't charge for it.
(() => {
  for (const form of Array.from(document.querySelectorAll<HTMLFormElement>("form[data-stop]"))) {
    if (form.dataset["stopReady"] === "yes") continue;
    form.dataset["stopReady"] = "yes";
    const ask = form.querySelector<HTMLInputElement>("input[name=ask]");
    const arrow = form.querySelector<HTMLButtonElement>(".send-arrow");
    const stopAt = form.dataset["stop"] ?? "";
    if (ask === null || arrow === null || stopAt === "") continue;
    let sent = false;
    form.addEventListener("submit", (e) => {
      if (sent) {
        e.preventDefault();
        return;
      }
      sent = true;
      ask.value = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      arrow.type = "button";
      arrow.classList.add("send-stop");
      arrow.title = "Stop";
      arrow.textContent = "Stop";
      arrow.setAttribute("aria-label", "Stop the AI");
    });
    arrow.addEventListener("click", (e) => {
      if (!sent) return;
      e.preventDefault();
      arrow.textContent = "Stopping";
      arrow.disabled = true;
      const body = new FormData();
      body.set("ask", ask.value);
      const thread = form.querySelector<HTMLInputElement>("input[name=thread]");
      body.set("thread", thread?.value ?? "");
      let told = false;
      try {
        told = navigator.sendBeacon(stopAt, body);
      } catch {
        told = false;
      }
      const again = fetch(stopAt, {
        method: "POST",
        body,
        keepalive: true,
        credentials: "same-origin",
      });
      const reopen = () => {
        try {
          window.stop();
        } catch {
          // Some browsers can't stop a page; opening it again still drops the wait.
        }
        window.location.replace(form.dataset["back"] ?? window.location.href);
      };
      // The beacon is on its way: go now. Otherwise wait for the second try (briefly).
      if (told) reopen();
      else void again.finally(reopen);
    });
  }
})();

// The down button in a chat (LNP32b). A new answer taller than the chat opens at its start, not
// its end, and the button glows until they've read down to the bottom. Scrolled up any other
// time, it shows without the glow; it takes them to the newest message.
(() => {
  for (const down of Array.from(document.querySelectorAll<HTMLButtonElement>("[data-chat-down]"))) {
    const log = down.closest<HTMLElement>(".chat-log");
    if (log === null || down.dataset["ready"] === "yes") continue;
    down.dataset["ready"] = "yes";
    // The chat scrolls inside its box on a computer; on a narrow screen the page scrolls.
    const inBox = (): boolean => log.scrollHeight > log.clientHeight + 2;
    const below = (): number => {
      if (inBox()) return log.scrollHeight - log.clientHeight - log.scrollTop;
      return log.getBoundingClientRect().bottom - window.innerHeight;
    };
    const tall = (): number => (inBox() ? log.clientHeight : window.innerHeight);
    const show = (): void => {
      const more = below() > 40;
      down.hidden = !more;
      if (!more) down.classList.remove("chat-down-glow");
    };
    down.addEventListener("click", () => {
      const end = log.querySelector("#end") ?? log.lastElementChild;
      end?.scrollIntoView({ behavior: "smooth", block: "end" });
    });
    log.addEventListener("scroll", show, { passive: true });
    window.addEventListener("scroll", show, { passive: true });
    window.addEventListener("resize", show);
    // After the answer came: start at its top when it's longer than the screen.
    const land = (): void => {
      const answers = log.querySelectorAll<HTMLElement>(".chat-assistant");
      const newest = answers[answers.length - 1];
      if (window.location.hash === "#end" && newest !== undefined) {
        if (newest.offsetHeight > tall() * 0.8) {
          newest.scrollIntoView({ block: "start" });
          down.classList.add("chat-down-glow");
        }
      }
      show();
    };
    if (document.readyState === "complete") requestAnimationFrame(land);
    else window.addEventListener("load", () => requestAnimationFrame(land));
  }
})();

// Coming back to a page the browser kept (the Back button) shows it as it was left, Stop
// included: open it fresh instead.
window.addEventListener("pageshow", (e) => {
  if (e.persisted && document.querySelector(".send-stop") !== null) window.location.reload();
});
