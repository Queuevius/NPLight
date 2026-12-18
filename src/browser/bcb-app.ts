// The BCB's window (LNP36), copied from the Nexus BCB. Folding each side away (kept on
// this device), the sides covering the screen on a phone with <<Back to Chat, Copy on code boxes,
// Download on files the BCB wrote, dropping files on the typing box, dragging the line under the
// box to resize it, the thumbs button that opens Give Feedback, and, once a message is sent, the
// message and a Thinking bubble whose round picture is a red stop sign that stops the AI.
(() => {
  const win = document.querySelector<HTMLElement>("[data-bcb-app]");
  if (win === null) return;
  const phone = (): boolean => window.innerWidth <= 800;
  const KEY = "bcb-folded";
  const saved = (): string => {
    try {
      return window.localStorage.getItem(KEY) ?? "";
    } catch {
      return "";
    }
  };
  const save = (v: string): void => {
    try {
      window.localStorage.setItem(KEY, v);
    } catch {
      // Storage can be off; folding still works for this page.
    }
  };
  for (const side of ["left", "right"])
    if (saved().includes(side)) win.classList.add(`bcb-${side}-closed`);

  // The tabs at each side of the chat.
  for (const tab of Array.from(win.querySelectorAll<HTMLAnchorElement>("[data-fold]"))) {
    tab.addEventListener("click", (e) => {
      e.preventDefault();
      const side = tab.dataset["fold"] ?? "left";
      const panel = win.querySelector<HTMLElement>(`#bcb-${side}`);
      if (phone()) {
        for (const p of Array.from(win.querySelectorAll<HTMLElement>(".bcb-open")))
          if (p !== panel) p.classList.remove("bcb-open");
        panel?.classList.toggle("bcb-open");
        return;
      }
      win.classList.toggle(`bcb-${side}-closed`);
      const now = ["left", "right"].filter((s) => win.classList.contains(`bcb-${s}-closed`));
      save(now.join(" "));
    });
  }
  for (const back of Array.from(win.querySelectorAll<HTMLAnchorElement>("[data-back-chat]"))) {
    back.addEventListener("click", (e) => {
      e.preventDefault();
      for (const p of Array.from(win.querySelectorAll<HTMLElement>(".bcb-open")))
        p.classList.remove("bcb-open");
      if (window.location.hash === "#bcb-left" || window.location.hash === "#bcb-right")
        history.replaceState(null, "", "#end");
    });
  }

  // The settings gear and a chat's menu close when someone clicks anywhere else.
  document.addEventListener("click", (e) => {
    const t = e.target as Element | null;
    for (const d of Array.from(
      win.querySelectorAll<HTMLDetailsElement>(
        ".bcb-settings[open], .bcb-conv-menu[open], .send-effort[open], .bcb-new-thread[open]",
      ),
    ))
      if (t === null || !d.contains(t)) d.open = false;
  });

  // Copy and Download.
  const ended = (text: string): string => (text.endsWith("\n") ? text : `${text}\n`);
  const fileName = (name: string): string => name.replace(/[/\\:*?"<>|]+/g, "-") || "file.txt";
  const saveAs = (blob: Blob, name: string): void => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  // A zip file with its files kept as they are (no squeezing), names marked as UTF-8.
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crcOf = (d: Uint8Array): number => {
    let c = 0xffffffff;
    for (const x of d) c = (crcTable[(c ^ x) & 0xff] ?? 0) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const zipOf = (parts: { name: string; data: Uint8Array }[]): Uint8Array<ArrayBuffer> => {
    const enc = new TextEncoder();
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const named = parts.map((p) => ({ ...p, n: enc.encode(p.name), crc: crcOf(p.data) }));
    const size = named.reduce((t, p) => t + 76 + 2 * p.n.length + p.data.length, 22);
    const out = new Uint8Array(size);
    const v = new DataView(out.buffer);
    let at = 0;
    const head = (sig: number, p: (typeof named)[number], central: boolean, offset: number) => {
      v.setUint32(at, sig, true);
      at += 4;
      if (central) {
        v.setUint16(at, 20, true);
        at += 2;
      }
      for (const x of [20, 0x0800, 0, time, day]) {
        v.setUint16(at, x, true);
        at += 2;
      }
      for (const x of [p.crc, p.data.length, p.data.length]) {
        v.setUint32(at, x, true);
        at += 4;
      }
      v.setUint16(at, p.n.length, true);
      at += 4;
      if (central) {
        at += 10;
        v.setUint32(at, offset, true);
        at += 4;
      }
      out.set(p.n, at);
      at += p.n.length;
    };
    const offsets: number[] = [];
    for (const p of named) {
      offsets.push(at);
      head(0x04034b50, p, false, 0);
      out.set(p.data, at);
      at += p.data.length;
    }
    const dir = at;
    named.forEach((p, i) => head(0x02014b50, p, true, offsets[i] ?? 0));
    v.setUint32(at, 0x06054b50, true);
    v.setUint16(at + 8, named.length, true);
    v.setUint16(at + 10, named.length, true);
    v.setUint32(at + 12, at - dir, true);
    v.setUint32(at + 16, dir, true);
    return out;
  };
  const copied = (b: HTMLButtonElement): void => {
    b.textContent = "Copied";
    window.setTimeout(() => {
      b.textContent = "Copy";
    }, 1500);
  };
  win.addEventListener("click", (e) => {
    const b = (e.target as Element | null)?.closest<HTMLButtonElement>("button");
    if (b === null || b === undefined) return;
    if (b.dataset["copyBox"] === "yes") {
      const text = b.parentElement?.querySelector("pre")?.textContent ?? "";
      if (navigator.clipboard !== undefined && window.isSecureContext)
        void navigator.clipboard.writeText(text).then(() => copied(b));
      else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.className = "bcb-offscreen";
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand("copy");
          copied(b);
        } catch {
          // Nothing more to try; the text can still be selected by hand.
        }
        ta.remove();
      }
    }
    const name = b.dataset["download"];
    if (name !== undefined) {
      const text = b.parentElement?.querySelector("pre")?.textContent ?? "";
      saveAs(new Blob([ended(text)], { type: "text/plain;charset=utf-8" }), fileName(name));
    }
    // Download all (LNP40): every file in this answer, in one zip made on this device.
    const zipped = b.dataset["zip"];
    if (zipped !== undefined) {
      const where = b.closest(".chat-message") ?? b.parentElement?.parentElement ?? null;
      const enc = new TextEncoder();
      const taken = new Set<string>();
      const parts: { name: string; data: Uint8Array }[] = [];
      for (const card of Array.from(where?.querySelectorAll(".bcb-filecard") ?? [])) {
        const named = card.querySelector<HTMLButtonElement>("button[data-download]");
        let n = fileName(named?.dataset["download"] ?? "");
        for (let i = 2; taken.has(n); i++) n = n.replace(/(\.[^.]*)?$/, `-${i}$1`);
        taken.add(n);
        parts.push({
          name: n,
          data: enc.encode(ended(card.querySelector("pre")?.textContent ?? "")),
        });
      }
      if (parts.length > 0) saveAs(new Blob([zipOf(parts)], { type: "application/zip" }), zipped);
    }
    if (b.dataset["feedbackToggle"] === "yes") {
      const fb = win.querySelector<HTMLDetailsElement>(".chat-feedback");
      if (fb !== null) {
        fb.open = !fb.open;
        if (fb.open) fb.scrollIntoView({ block: "nearest" });
      }
    }
  });

  const box = win.querySelector<HTMLElement>(".send-box-tall");
  const ta = box?.querySelector<HTMLTextAreaElement>("textarea") ?? null;
  const input = box?.querySelector<HTMLInputElement>("input[type=file]") ?? null;

  // Dropping files on the typing box puts them with the message, as the clip button does.
  if (box !== null && box !== undefined && input !== null) {
    for (const t of ["dragenter", "dragover"])
      box.addEventListener(t, (e) => {
        e.preventDefault();
        box.classList.add("bcb-dropping");
      });
    for (const t of ["dragleave", "drop"])
      box.addEventListener(t, (e) => {
        e.preventDefault();
        box.classList.remove("bcb-dropping");
      });
    box.addEventListener("drop", (e) => {
      const files = (e as DragEvent).dataTransfer?.files;
      if (files === undefined || files.length === 0) return;
      try {
        input.files = files;
        input.dispatchEvent(new Event("change"));
      } catch {
        // An old browser that can't take dropped files: the clip button still works.
      }
    });
  }

  // The line under the box: drag it up for a taller box, down for a shorter one.
  const line = box?.querySelector<HTMLElement>("[data-resize-box]") ?? null;
  if (line !== null && ta !== null) {
    let startY = 0;
    let startH = 0;
    const least = (): number => (phone() ? 176 : 150);
    const move = (e: MouseEvent | TouchEvent): void => {
      const y = "touches" in e ? (e.touches[0]?.clientY ?? startY) : e.clientY;
      const h = Math.max(
        least(),
        Math.min(Math.floor(window.innerHeight * 0.75), startH - (y - startY)),
      );
      ta.style.height = `${h}px`;
      e.preventDefault();
    };
    const up = (): void => {
      document.body.classList.remove("bcb-dragging");
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", up);
    };
    const down = (y: number): void => {
      startY = y;
      startH = ta.offsetHeight;
      document.body.classList.add("bcb-dragging");
      document.addEventListener("mousemove", move);
      document.addEventListener("mouseup", up);
      document.addEventListener("touchmove", move, { passive: false });
      document.addEventListener("touchend", up);
    };
    line.addEventListener("mousedown", (e) => {
      e.preventDefault();
      down(e.clientY);
    });
    line.addEventListener(
      "touchstart",
      (e) => {
        const t = e.touches[0];
        if (t === undefined) return;
        e.preventDefault();
        down(t.clientY);
      },
      { passive: false },
    );
  }

  // Effort (LNP36b): the gauge shows the level picked, which is kept on this device. Its menu
  // opens just above the button on a computer, and in the middle of a phone's screen.
  const effort = win.querySelector<HTMLDetailsElement>("[data-effort]");
  if (effort !== null) {
    const EKEY = "bcb-effort";
    const levels = ["fast", "medium", "high", "max"];
    const labels = ["Fast", "Med", "High", "Max"];
    const paint = (): void => {
      const picked = effort.querySelector<HTMLInputElement>("input[name=effort]:checked");
      const n = levels.indexOf(picked?.value ?? "medium") + 1;
      effort
        .querySelectorAll(".eff-gauge .eff-bar")
        .forEach((b, i) => b.classList.toggle("on", i < n));
      effort.querySelector("summary")?.setAttribute("title", `Effort: ${labels[n - 1] ?? "Med"}`);
    };
    try {
      const kept = window.localStorage.getItem(EKEY) ?? "";
      const box = effort.querySelector<HTMLInputElement>(`input[name=effort][value="${kept}"]`);
      if (levels.includes(kept) && box !== null) box.checked = true;
    } catch {
      // Storage can be off; the level is still sent with the message.
    }
    paint();
    const menu = effort.querySelector<HTMLElement>(".send-effort-menu");
    const place = (): void => {
      if (menu === null || !effort.open) return;
      if (phone()) {
        menu.style.removeProperty("right");
        menu.style.removeProperty("bottom");
        return;
      }
      const r = (effort.querySelector("summary") ?? effort).getBoundingClientRect();
      menu.style.bottom = `${window.innerHeight - r.top + 8}px`;
      menu.style.right = `${Math.max(window.innerWidth - r.right, 8)}px`;
    };
    effort.addEventListener("toggle", place);
    window.addEventListener("resize", place);
    effort.addEventListener("change", () => {
      paint();
      const picked = effort.querySelector<HTMLInputElement>("input[name=effort]:checked");
      try {
        window.localStorage.setItem(EKEY, picked?.value ?? "medium");
      } catch {
        // Not kept, but used for this message.
      }
      effort.open = false;
    });
  }

  // Stop lives on the round picture of the Thinking bubble, not in the typing box (Tony, LNP36:
  // "the AIs circle thing changes to say stop when it's writing"). The send arrow stays an arrow,
  // and only the stop sign may press it once the message is on its way.
  let mayStop = false;
  const buttons = box?.querySelector<HTMLElement>(".send-tall-buttons") ?? null;
  buttons?.addEventListener(
    "click",
    (e) => {
      const arrow = (e.target as Element | null)?.closest(".send-arrow");
      if (arrow === null || arrow === undefined) return;
      if ((arrow as HTMLButtonElement).type === "button" && !mayStop) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true,
  );

  // Sent: the message shows at once, and a Thinking bubble whose round picture stops the AI.
  const form = win.querySelector<HTMLFormElement>("form.chat-form");
  const log = win.querySelector<HTMLElement>(".chat-log");
  if (form !== null && log !== null && ta !== null) {
    form.addEventListener("submit", (e) => {
      if (e.defaultPrevented || form.dataset["shown"] === "yes") return;
      form.dataset["shown"] = "yes";
      const end = log.querySelector("#end");
      // The send box may have emptied itself already (LNP38); it keeps the words it sent.
      const said = (form.dataset["sentWords"] ?? ta.value).trim();
      const n = input?.files?.length ?? 0;
      const mine = document.createElement("div");
      mine.className = "bcb-msg bcb-msg-user";
      const me = document.createElement("span");
      me.className = "bcb-avatar";
      me.textContent = "\u{1F464}";
      const myBox = document.createElement("div");
      myBox.className = "bcb-bubble";
      const myText = document.createElement("div");
      myText.className = "chat-message bcb-sent";
      myText.textContent = said !== "" ? said : n === 1 ? "(1 file)" : `(${n} files)`;
      myBox.appendChild(myText);
      mine.append(me, myBox);
      const wait = document.createElement("div");
      wait.className = "bcb-msg bcb-msg-ai";
      const stop = document.createElement("button");
      stop.type = "button";
      stop.className = "bcb-avatar bcb-stop-sign";
      stop.title = "Stop the AI";
      stop.setAttribute("aria-label", "Stop the AI");
      stop.textContent = "STOP";
      stop.addEventListener("click", () => {
        mayStop = true;
        form.querySelector<HTMLButtonElement>(".send-arrow")?.click();
        stop.textContent = "STOP";
        stop.disabled = true;
      });
      const waitBox = document.createElement("div");
      waitBox.className = "bcb-bubble bcb-thinking";
      waitBox.textContent = "Thinking";
      wait.append(stop, waitBox);
      const arrow = form.querySelector<HTMLButtonElement>(".send-arrow");
      if (arrow !== null) {
        arrow.classList.remove("send-stop");
        arrow.classList.add("bcb-sending");
        arrow.textContent = "\u27A4";
        arrow.title = "Sending";
        arrow.setAttribute("aria-label", "Sending");
      }
      log.insertBefore(mine, end);
      log.insertBefore(wait, end);
      wait.scrollIntoView({ block: "end" });
    });
  }
})();
