// Runs in the visitor's browser. Turns the post form into the old site's: the text editor
// (Summernote there) with its toolbar, link box and resize bar, and the search pickers for
// Subject, Problem and people. Without this file the plain boxes still work.
// The server cleans whatever is sent, so nothing here is trusted.

const SIZES = ["8", "9", "10", "11", "12", "14", "18", "24", "36"];
const TOKENS: [string, string, string][] = [
  ["note", "N", "Note Token"],
  ["question", "?", "Question Token"],
  ["debate", "D", "Debate Token"],
];
// The old pickers wait for this many letters before searching.
const MIN_LETTERS = 2;

let saved: Range | null = null;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls !== "") e.className = cls;
  if (text !== "") e.textContent = text;
  return e;
}

// An icon from the editor's own icon font, as on the old site.
function icon(name: string): string {
  return `<i class="note-icon-${name}"></i>`;
}

function button(label: string, title: string, run: () => void): HTMLButtonElement {
  const b = el("button", "note-btn");
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.tabIndex = -1;
  b.innerHTML = label;
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.addEventListener("click", run);
  return b;
}

function group(...items: HTMLElement[]): HTMLDivElement {
  const g = el("div", "note-btn-group");
  for (const i of items) g.append(i);
  return g;
}

// Only one menu is open at a time; a click anywhere else closes it.
const menus: HTMLElement[] = [];
function closeMenus(except?: HTMLElement): void {
  for (const m of menus) if (m !== except) m.hidden = true;
}
document.addEventListener("click", (e) => {
  const t = e.target;
  if (t instanceof Element && t.closest(".note-drop") !== null) return;
  closeMenus();
});

// A button that opens a menu under it.
function dropdown(label: string, title: string, menu: HTMLElement): HTMLDivElement {
  const wrap = el("div", "note-btn-group note-drop");
  menu.classList.add("note-drop-menu");
  menu.hidden = true;
  menus.push(menu);
  const open = button(label, title, () => {
    closeMenus(menu);
    menu.hidden = !menu.hidden;
  });
  open.classList.add("note-toggle");
  wrap.append(open, menu);
  return wrap;
}

function run(command: string, value?: string): void {
  restore();
  document.execCommand(command, false, value);
}

function restore(): void {
  if (saved === null) return;
  const sel = document.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(saved);
}

// Puts a piece at the cursor, or at the end of the box when the cursor is elsewhere.
function insert(edit: HTMLElement, node: Node): void {
  restore();
  const sel = document.getSelection();
  let range = sel !== null && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
  if (range === null || !edit.contains(range.commonAncestorContainer)) {
    range = document.createRange();
    range.selectNodeContents(edit);
    range.collapse(false);
  }
  // Never inside a token's letter: the browser can leave the cursor there.
  const start = range.startContainer;
  const inToken = (start instanceof Element ? start : start.parentElement)?.closest(
    "[data-token], [data-new]",
  );
  if (inToken !== null && inToken !== undefined && edit.contains(inToken)) {
    range.setStartAfter(inToken);
    range.collapse(true);
  }
  range.deleteContents();
  range.insertNode(node);
  // A space after the piece, so there is always somewhere to keep typing.
  const after = document.createTextNode(" ");
  node.parentNode?.insertBefore(after, node.nextSibling);
  range.setStart(after, 1);
  range.collapse(true);
  sel?.removeAllRanges();
  sel?.addRange(range);
  saved = range;
}

function setSize(edit: HTMLElement, px: string): void {
  run("fontSize", "7");
  for (const font of Array.from(edit.querySelectorAll('font[size="7"]'))) {
    const span = document.createElement("span");
    span.style.fontSize = `${px}px`;
    span.append(...Array.from(font.childNodes));
    font.replaceWith(span);
  }
}

// The size of the words at the cursor, shown on the size button as the old editor does.
function sizeHere(edit: HTMLElement): string {
  const sel = document.getSelection();
  const at = sel !== null && sel.rangeCount > 0 ? sel.getRangeAt(0).startContainer : edit;
  const node = at instanceof Element ? at : (at.parentElement ?? edit);
  return String(Math.round(parseFloat(getComputedStyle(node).fontSize)));
}

// The Insert Link box (a pop-up over the page), as on the old site.
function linkBox(edit: HTMLElement): { open: () => void; box: HTMLDivElement } {
  const back = el("div", "note-modal");
  back.hidden = true;
  const box = el("div", "note-modal-box");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Insert Link");
  const head = el("div", "note-modal-head");
  const close = el("button", "note-modal-close", "\u00d7");
  close.type = "button";
  close.setAttribute("aria-label", "Close");
  head.append(el("h4", "", "Insert Link"), close);
  const body = el("div", "note-modal-body");
  const field = (label: string) => {
    const wrap = el("label", "note-modal-field");
    const input = el("input", "note-modal-input");
    input.type = "text";
    wrap.append(el("span", "", label), input);
    body.append(wrap);
    return input;
  };
  const words = field("Text to display");
  const href = field("To what URL should this link go?");
  const tick = (label: string) => {
    const wrap = el("label", "note-modal-tick");
    const input = el("input");
    input.type = "checkbox";
    input.checked = true;
    wrap.append(input, document.createTextNode(" " + label));
    body.append(wrap);
    return input;
  };
  const newWindow = tick("Open in new window");
  const protocol = tick("Use default protocol");
  const foot = el("div", "note-modal-foot");
  const go = el("button", "button button-main", "Insert Link");
  go.type = "button";
  foot.append(go);
  box.append(head, body, foot);
  back.append(box);
  const shut = () => {
    back.hidden = true;
  };
  const ready = () => {
    go.disabled = href.value.trim() === "";
  };
  href.addEventListener("input", ready);
  const place = () => {
    let url = href.value.trim();
    if (url === "") return;
    if (protocol.checked && !/^([a-z][a-z0-9+.-]*:|\/|#)/i.test(url)) url = "http" + "://" + url;
    const a = document.createElement("a");
    a.href = url;
    if (newWindow.checked) a.target = "_blank";
    a.textContent = words.value.trim() === "" ? url : words.value.trim();
    shut();
    insert(edit, a);
  };
  go.addEventListener("click", place);
  close.addEventListener("click", shut);
  back.addEventListener("click", (e) => {
    if (e.target === back) shut();
  });
  back.addEventListener("keydown", (e) => {
    if (e.key === "Escape") shut();
    if (e.key === "Enter") {
      e.preventDefault();
      place();
    }
  });
  const open = () => {
    words.value = document.getSelection()?.toString() ?? "";
    href.value = "";
    ready();
    back.hidden = false;
    href.focus();
  };
  return { open, box: back };
}

// The grey bar under the box: drag it to make the box taller or shorter.
function resizeBar(edit: HTMLElement): HTMLDivElement {
  const bar = el("div", "note-statusbar");
  const grip = el("div", "note-resizebar");
  grip.setAttribute("aria-label", "Resize");
  for (let i = 0; i < 3; i++) grip.append(el("div", "note-icon-bar"));
  bar.append(grip);
  grip.addEventListener("mousedown", (start) => {
    start.preventDefault();
    const top = edit.getBoundingClientRect().top;
    const move = (e: MouseEvent) => {
      edit.style.height = `${Math.max(40, e.clientY - top)}px`;
    };
    const stop = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", stop);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", stop);
  });
  return bar;
}

function make(area: HTMLTextAreaElement): void {
  const full = area.dataset["editor"] === "full";
  const postId = area.dataset["post"] ?? "";
  const editor = el("div", "note-editor");
  const bar = el("div", "note-toolbar");
  bar.setAttribute("role", "toolbar");
  const edit = el("div", "note-editable");
  edit.contentEditable = "true";
  edit.innerHTML = area.value;
  for (const token of Array.from(edit.querySelectorAll("[data-token], [data-new]"))) {
    if (!(token.nextSibling instanceof Text)) token.after(document.createTextNode(" "));
  }
  const links = linkBox(edit);

  const sizeLabel = el("span", "note-current-fontsize", "14");
  const sizeMenu = el("div", "note-size-menu");
  const sizeItems = SIZES.map((s) => {
    const item = button(`${icon("menu-check")} ${s}`, s, () => {
      closeMenus();
      setSize(edit, s);
      showSize();
    });
    item.className = "note-drop-item";
    item.dataset["size"] = s;
    sizeMenu.append(item);
    return item;
  });
  const showSize = () => {
    const now = sizeHere(edit);
    sizeLabel.textContent = now;
    for (const item of sizeItems) item.classList.toggle("checked", item.dataset["size"] === now);
  };
  const sizeDrop = dropdown("", "Font Size", sizeMenu);
  sizeDrop.querySelector(".note-toggle")?.append(sizeLabel);

  const paraMenu = el("div", "note-para-menu");
  paraMenu.append(
    group(
      button(icon("align-left"), "Align left", () => run("justifyLeft")),
      button(icon("align-center"), "Align center", () => run("justifyCenter")),
      button(icon("align-right"), "Align right", () => run("justifyRight")),
      button(icon("align-justify"), "Justify full", () => run("justifyFull")),
    ),
    group(
      button(icon("align-outdent"), "Outdent", () => run("outdent")),
      button(icon("align-indent"), "Indent", () => run("indent")),
    ),
  );

  bar.append(
    group(
      button(icon("bold"), "Bold (CTRL+B)", () => run("bold")),
      button(icon("italic"), "Italic (CTRL+I)", () => run("italic")),
      button(icon("underline"), "Underline (CTRL+U)", () => run("underline")),
      button(icon("link"), "Link (CTRL+K)", () => links.open()),
    ),
    group(
      button(icon("strikethrough"), "Strikethrough", () => run("strikeThrough")),
      sizeDrop,
    ),
    group(
      button(icon("unorderedlist"), "Unordered list", () => run("insertUnorderedList")),
      button(icon("orderedlist"), "Ordered list", () => run("insertOrderedList")),
      dropdown(icon("align-left"), "Paragraph", paraMenu),
    ),
  );
  // Token buttons: on the full editor, and on any post form that asks for them (new posts too).
  if (full || area.dataset["tokens"] === "yes") {
    bar.append(
      group(
        ...TOKENS.map(([kind, letter, title]) =>
          button(`<span class="letter">${letter}</span>`, title, () => {
            const span = document.createElement("span");
            span.className = "letter";
            span.contentEditable = "false";
            span.dataset["new"] = kind;
            span.textContent = letter;
            insert(edit, span);
          }),
        ),
      ),
    );
  }
  bar.append(
    group(
      button(icon("undo"), "Undo (CTRL+Z)", () => run("undo")),
      button(icon("redo"), "Redo (CTRL+Y)", () => run("redo")),
    ),
  );
  if (full && postId !== "") {
    const file = el("input");
    file.type = "file";
    file.accept = "image/jpeg, image/png";
    file.hidden = true;
    file.addEventListener("change", async () => {
      const chosen = file.files?.[0];
      if (chosen === undefined) return;
      const form = new FormData();
      form.append("picture", chosen);
      const answer = await fetch(`/posts/${postId}/text-picture`, { method: "POST", body: form });
      const got = answer.ok ? ((await answer.json()) as { url?: string; problem?: string }) : {};
      if (got.url !== undefined) {
        const img = document.createElement("img");
        img.src = got.url;
        insert(edit, img);
      } else {
        alert(got.problem ?? "That picture could not be added.");
      }
      file.value = "";
    });
    bar.append(
      group(
        button(icon("picture"), "Picture", () => file.click()),
        file,
      ),
    );
  }
  edit.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      links.open();
    }
  });
  document.addEventListener("selectionchange", () => {
    const sel = document.getSelection();
    if (
      sel !== null &&
      sel.rangeCount > 0 &&
      edit.contains(sel.getRangeAt(0).commonAncestorContainer)
    ) {
      saved = sel.getRangeAt(0);
      showSize();
    }
  });
  editor.append(bar, edit, resizeBar(edit), links.box);
  area.hidden = true;
  area.after(editor);
  showSize();
  area.form?.addEventListener("submit", () => {
    area.value = edit.innerHTML;
  });
}

// The drop-down list of a search picker: a message or the matches, one of them lit.
type Results = {
  list: HTMLUListElement;
  say: (words: string) => void;
  show: (items: string[], pick: (item: string) => void) => void;
  key: (e: KeyboardEvent) => void;
};

function results(): Results {
  const list = el("ul", "picker-results");
  let items: HTMLLIElement[] = [];
  let lit = 0;
  let chosen: (item: string) => void = () => undefined;
  const light = (n: number) => {
    lit = Math.max(0, Math.min(items.length - 1, n));
    items.forEach((li, i) => li.classList.toggle("lit", i === lit));
  };
  return {
    list,
    say: (words) => {
      items = [];
      list.replaceChildren(el("li", "picker-message", words));
    },
    show: (found, pick) => {
      chosen = pick;
      if (found.length === 0) {
        items = [];
        list.replaceChildren(el("li", "picker-message", "No results found"));
        return;
      }
      items = found.map((f) => {
        const li = el("li", "picker-option", f);
        li.addEventListener("mouseenter", () => light(items.indexOf(li)));
        li.addEventListener("mousedown", (e) => {
          e.preventDefault();
          pick(f);
        });
        return li;
      });
      list.replaceChildren(...items);
      light(0);
    },
    key: (e) => {
      if (e.key === "ArrowDown") light(lit + 1);
      else if (e.key === "ArrowUp") light(lit - 1);
      else if (e.key === "Enter") {
        e.preventDefault();
        const f = items[lit]?.textContent;
        if (f !== null && f !== undefined) chosen(f);
      } else return;
      e.preventDefault();
    },
  };
}

function needMore(typed: string): string {
  return `Please enter ${MIN_LETTERS - typed.length} or more characters`;
}

const pickers: HTMLElement[] = [];
document.addEventListener("mousedown", (e) => {
  for (const p of pickers)
    if (e.target instanceof Node && !p.contains(e.target)) p.dispatchEvent(new Event("shut"));
});

// A Subject or Problem picker: a box showing the choice, opening to a search over the choices.
function singlePicker(select: HTMLSelectElement): void {
  const wrap = el("span", "picker");
  const box = el("span", "picker-box");
  box.tabIndex = 0;
  box.setAttribute("role", "combobox");
  box.setAttribute("aria-label", select.getAttribute("aria-label") ?? "");
  const shown = el("span", "picker-shown");
  box.append(shown, el("b", "picker-arrow"));
  const drop = el("span", "picker-drop");
  drop.hidden = true;
  const search = el("input", "picker-search");
  search.type = "search";
  search.autocomplete = "off";
  const r = results();
  drop.append(search, r.list);
  wrap.append(box, drop);
  const placeholder = select.dataset["picker"] ?? "";
  const showChoice = () => {
    const o = select.selectedOptions[0];
    const has = o !== undefined && o.value !== "";
    shown.textContent = has ? (o?.textContent ?? "") : placeholder;
    shown.classList.toggle("picker-placeholder", !has);
  };
  const pick = (title: string) => {
    const o = Array.from(select.options).find((x) => x.value !== "" && x.textContent === title);
    if (o !== undefined) select.value = o.value;
    select.dispatchEvent(new Event("change"));
    showChoice();
    shut();
    box.focus();
  };
  const find = () => {
    const typed = search.value.trim().toLowerCase();
    if (typed.length < MIN_LETTERS) return r.say(needMore(typed));
    const found = Array.from(select.options)
      .filter((o) => o.value !== "" && (o.textContent ?? "").toLowerCase().includes(typed))
      .map((o) => o.textContent ?? "");
    r.show(found, pick);
  };
  const open = () => {
    drop.hidden = false;
    wrap.classList.add("picker-open");
    search.value = "";
    find();
    search.focus();
  };
  const shut = () => {
    drop.hidden = true;
    wrap.classList.remove("picker-open");
  };
  box.addEventListener("click", () => (drop.hidden ? open() : shut()));
  box.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      open();
    }
  });
  search.addEventListener("input", find);
  search.addEventListener("keydown", (e) => {
    if (e.key === "Escape") shut();
    else r.key(e);
  });
  wrap.addEventListener("shut", shut);
  pickers.push(wrap);
  select.classList.add("picker-hidden");
  select.after(wrap);
  showChoice();
}

// Who can see or edit: people already on the list, then a search box that adds more.
function peoplePicker(input: HTMLInputElement): void {
  const section = input.closest(".people-box");
  if (section === null) return;
  const wrap = el("span", "picker picker-multi");
  const box = el("span", "picker-box");
  const chips = el("ul", "picker-chips");
  const search = el("input", "picker-search picker-inline");
  search.type = "search";
  search.autocomplete = "off";
  search.placeholder = "Search";
  search.setAttribute("aria-label", input.getAttribute("aria-label") ?? "Add User");
  const holder = el("li", "picker-inline-holder");
  holder.append(search);
  chips.append(holder);
  box.append(chips);
  const drop = el("span", "picker-drop");
  drop.hidden = true;
  const r = results();
  drop.append(r.list);
  wrap.append(box, drop);
  const added: string[] = [];
  const listed = () =>
    Array.from(section.querySelectorAll<HTMLElement>(".people-person")).map(
      (p) => p.dataset["name"] ?? "",
    );
  const save = () => {
    input.value = [...listed(), ...added].filter((n) => n !== "").join(", ");
    search.placeholder = added.length === 0 ? "Search" : "";
  };
  const drawChips = () => {
    for (const c of Array.from(chips.querySelectorAll(".picker-chip"))) c.remove();
    for (const name of added) {
      const chip = el("li", "picker-chip");
      const x = el("span", "picker-chip-x", "\u00d7");
      x.setAttribute("role", "presentation");
      x.addEventListener("mousedown", (e) => {
        e.preventDefault();
        added.splice(added.indexOf(name), 1);
        drawChips();
      });
      chip.append(x, document.createTextNode(name));
      holder.before(chip);
    }
    save();
  };
  let asked = 0;
  const find = async () => {
    const typed = search.value.trim().toLowerCase();
    drop.hidden = false;
    wrap.classList.add("picker-open");
    if (typed.length < MIN_LETTERS) return r.say(needMore(typed));
    r.say("Searching\u2026");
    const mine = ++asked;
    const answer = await fetch(`/posts/people-names?term=${encodeURIComponent(typed)}`);
    if (mine !== asked) return;
    const got = answer.ok ? ((await answer.json()) as { name: string }[]) : [];
    const taken = [...listed(), ...added];
    r.show(
      got.map((g) => g.name).filter((n) => !taken.includes(n)),
      (name) => {
        added.push(name);
        search.value = "";
        drawChips();
        shut();
      },
    );
  };
  const shut = () => {
    drop.hidden = true;
    wrap.classList.remove("picker-open");
  };
  box.addEventListener("click", () => search.focus());
  search.addEventListener("focus", () => void find());
  search.addEventListener("input", () => void find());
  search.addEventListener("keydown", (e) => {
    if (e.key === "Escape") shut();
    else if (e.key === "Backspace" && search.value === "" && added.length > 0) {
      added.pop();
      drawChips();
    } else r.key(e);
  });
  wrap.addEventListener("shut", shut);
  pickers.push(wrap);
  for (const remove of Array.from(section.querySelectorAll(".people-remove"))) {
    remove.addEventListener("click", () => {
      remove.closest(".people-person")?.remove();
      save();
    });
  }
  input.type = "hidden";
  input.after(wrap);
  save();
}

// On the new post form, shows each part only for the kinds of post it is for (data-show), and
// the people lists only while their tick box is ticked (data-when), as on the old site.
function showParts(form: HTMLFormElement): void {
  const type = form.querySelector<HTMLSelectElement>('select[name="type"]');
  if (type === null) return;
  const show = () => {
    for (const part of Array.from(form.querySelectorAll<HTMLElement>("[data-show]"))) {
      const kinds = (part.dataset["show"] ?? "").split(" ");
      const tick = part.dataset["when"];
      const box =
        tick === undefined ? null : form.querySelector<HTMLInputElement>(`input[name="${tick}"]`);
      part.hidden = !kinds.includes(type.value) || (box !== null && !box.checked);
    }
  };
  type.addEventListener("change", show);
  for (const box of Array.from(form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))) {
    box.addEventListener("change", show);
  }
  show();
}

// Pictures over about 1 MB are made smaller before they are sent (LNP49): at most 2048 across,
// as a JPEG, smaller still until they fit. They upload and load faster, and Bluesky (which
// refuses pictures over 1 MB) takes them. Smaller pictures are sent as they are. If the
// browser cannot do it, the picture goes as it was.
const MOST_BYTES = 950000;

async function smaller(f: File): Promise<File> {
  if (f.size <= MOST_BYTES) return f;
  try {
    const pic = await createImageBitmap(f);
    let side = 2048;
    for (let i = 0; i < 5; i++) {
      const scale = Math.min(1, side / Math.max(pic.width, pic.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(pic.width * scale));
      canvas.height = Math.max(1, Math.round(pic.height * scale));
      const pen = canvas.getContext("2d");
      if (pen === null) return f;
      // Clear parts of a PNG become white, as a JPEG has none.
      pen.fillStyle = "#fff";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(pic, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) =>
        canvas.toBlob(done, "image/jpeg", 0.85),
      );
      if (blob !== null && blob.size <= MOST_BYTES) {
        const name = f.name.replace(/\.[A-Za-z]+$/, "") + ".jpg";
        return new File([blob], name, { type: "image/jpeg" });
      }
      side = Math.round(side * 0.75);
    }
  } catch {
    return f;
  }
  return f;
}

// Shrinks the pictures picked in a form's picture box; a send pressed meanwhile waits for it.
function shrinkPictures(form: HTMLFormElement, input: HTMLInputElement): void {
  let busy: Promise<void> | null = null;
  input.addEventListener("change", () => {
    const files = Array.from(input.files ?? []);
    if (!files.some((f) => f.size > MOST_BYTES)) return;
    busy = Promise.all(files.map(smaller)).then((made) => {
      const list = new DataTransfer();
      for (const f of made) list.items.add(f);
      input.files = list.files;
      busy = null;
    });
  });
  form.addEventListener("submit", (e) => {
    if (busy === null) return;
    e.preventDefault();
    const by = e.submitter instanceof HTMLElement ? e.submitter : null;
    void busy.then(() => form.requestSubmit(by));
  });
}

for (const area of Array.from(
  document.querySelectorAll<HTMLTextAreaElement>("textarea[data-editor]"),
)) {
  make(area);
}
for (const form of Array.from(document.querySelectorAll<HTMLFormElement>("form.post-form"))) {
  showParts(form);
  for (const s of Array.from(form.querySelectorAll<HTMLSelectElement>("select[data-picker]")))
    singlePicker(s);
  for (const p of Array.from(form.querySelectorAll<HTMLInputElement>("input[data-people]")))
    peoplePicker(p);
  for (const f of Array.from(form.querySelectorAll<HTMLInputElement>('input[name="pictures"]')))
    shrinkPictures(form, f);
  // Cancel goes back to the page before, as the old site's Cancel did.
  for (const a of Array.from(form.querySelectorAll<HTMLAnchorElement>("a[data-back]"))) {
    a.addEventListener("click", (e) => {
      if (document.referrer.startsWith(location.origin) && history.length > 1) {
        e.preventDefault();
        history.back();
      }
    });
  }
}
