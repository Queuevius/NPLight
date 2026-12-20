// In a frame (Yvonne's drop-down, LNP42e), the chat scrolls only itself: scrolling a message
// into view the usual way also moves the page around the drop-down.
const inFrame = window.top !== window;
function bring(log: HTMLElement, el: Element, block: "start" | "end", smooth = false): void {
  if (!inFrame) {
    el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block });
    return;
  }
  const r = el.getBoundingClientRect();
  if (log.scrollHeight > log.clientHeight + 2) {
    const box = log.getBoundingClientRect();
    log.scrollTop += block === "start" ? r.top - box.top : r.bottom - box.bottom;
  } else window.scrollBy(0, block === "start" ? r.top : r.bottom - window.innerHeight);
}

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
      showWaiting(form);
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
      const end = log.querySelector("[data-chat-end]") ?? log.lastElementChild;
      if (end !== null) bring(log, end, "end", true);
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
          bring(log, newest, "start");
          down.classList.add("chat-down-glow");
        } else if (inFrame) {
          // In a frame the end marker has no id, so the browser didn't jump: go there here.
          const end = log.querySelector("[data-chat-end]");
          if (end !== null) bring(log, end, "end");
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

// A form that shows the waiting bubble without a Stop (a receptionist's ask page, LNP38).
(() => {
  for (const form of Array.from(document.querySelectorAll<HTMLFormElement>("form[data-waiting]"))) {
    if (form.dataset["waitReady"] === "yes") continue;
    form.dataset["waitReady"] = "yes";
    let sent = false;
    form.addEventListener("submit", (e) => {
      if (sent) {
        e.preventDefault();
        return;
      }
      sent = true;
      showWaiting(form);
    });
  }
})();

// Sent (LNP38): the words leave the box at once and show in the chat as their message, with the
// AI's answer waiting under it. A hidden copy of the words is what gets sent (the page's list
// of what to send is made just after this).
function showWaiting(form: HTMLFormElement): void {
  const box = form.querySelector<HTMLTextAreaElement>("textarea[data-send-box]");
  if (box === null) return;
  const words = box.value;
  form.dataset["sentWords"] = words;
  if (words.trim() !== "") {
    const copy = document.createElement("input");
    copy.type = "hidden";
    copy.name = box.name;
    copy.value = words;
    form.append(copy);
    box.removeAttribute("name");
    box.value = "";
    box.style.height = "";
  }
  // The BCB page shows its own (bcb-app.ts).
  if (form.closest("[data-bcb-app]") !== null) return;
  let log: HTMLElement | null = null;
  for (let at = form.parentElement; at !== null && log === null; at = at.parentElement)
    log = at.querySelector<HTMLElement>(".chat-log");
  if (log === null) return;
  log.querySelector(".bcb-empty")?.remove();
  const bcb = form.querySelector<HTMLInputElement>("input[name=bcb]")?.value === "yes";
  const who = form.action.includes("symposium") ? "Composer" : "BCB";
  const said = (user: boolean, text: string): HTMLElement => {
    const m = document.createElement(bcb ? "div" : "p");
    m.className = user ? "chat-message chat-user" : "chat-message chat-assistant chat-waiting";
    m.textContent = text;
    if (!bcb) return m;
    const row = document.createElement("div");
    row.className = user ? "bcb-msg bcb-msg-user" : "bcb-msg bcb-msg-ai";
    const face = document.createElement("span");
    face.className = "bcb-avatar";
    face.setAttribute("aria-hidden", "true");
    face.textContent = user ? "\u{1F464}" : "\u{1F535}";
    const bubble = document.createElement("div");
    bubble.className = "bcb-bubble";
    if (!user) {
      const name = document.createElement("div");
      name.className = "bcb-name";
      name.textContent = who;
      bubble.append(name);
    }
    bubble.append(m);
    row.append(face, bubble);
    return row;
  };
  const end = log.querySelector("[data-chat-end]");
  if (words.trim() !== "") log.insertBefore(said(true, words), end);
  const waiting = said(false, "Thinking");
  waiting.dataset["chatWaiting"] = "yes";
  log.insertBefore(waiting, end);
  bring(log, waiting, "end");
}

// Copy buttons on code boxes in Yvonne's chat (LNP42e); the BCB page has its own.
(() => {
  if (document.querySelector("[data-bcb-app]") !== null) return;
  document.addEventListener("click", (e) => {
    const b = (e.target as Element | null)?.closest<HTMLButtonElement>("button[data-copy-box]");
    if (b === null || b === undefined) return;
    const text = b.parentElement?.querySelector("pre")?.textContent ?? "";
    const done = (): void => {
      b.textContent = "Copied";
      window.setTimeout(() => {
        b.textContent = "Copy";
      }, 1500);
    };
    if (navigator.clipboard !== undefined && window.isSecureContext) {
      void navigator.clipboard.writeText(text).then(done);
      return;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.className = "bcb-offscreen";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      done();
    } catch {
      // The text can still be selected by hand.
    }
    ta.remove();
  });
})();

// Taking them there (LNP46): when Yvonne's newest answer says to go now, her Take me there
// button is pressed once by itself, so the whole window moves to the page. Kept once per
// answer in this browser tab, so going Back doesn't send them forward again.
(() => {
  const el = document.querySelector<HTMLElement>("[data-go-now]");
  if (el === null) return;
  const key = `np-went-${el.dataset["goNow"] ?? ""}`;
  try {
    if (window.sessionStorage.getItem(key) !== null) return;
    window.sessionStorage.setItem(key, "yes");
  } catch {
    return;
  }
  window.setTimeout(() => {
    if (el instanceof HTMLFormElement) el.requestSubmit();
    else el.click();
  }, 900);
})();
