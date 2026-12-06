// Runs in the visitor's browser. Turns each post text box into the old site's text editor:
// a toolbar over a box that shows the formatting. Without this file the plain box still works.
// The server cleans whatever is sent, so nothing here is trusted.

const SIZES = ["8", "9", "10", "11", "12", "14", "18", "24", "36"];
const TOKENS: [string, string, string][] = [
  ["note", "N", "Note Token"],
  ["question", "?", "Question Token"],
  ["debate", "D", "Debate Token"],
];

let saved: Range | null = null;

function button(label: string, title: string, run: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "note-btn";
  b.title = title;
  b.innerHTML = label;
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.addEventListener("click", run);
  return b;
}

function group(...items: HTMLElement[]): HTMLDivElement {
  const g = document.createElement("div");
  g.className = "note-btn-group";
  for (const i of items) g.append(i);
  return g;
}

// A button that opens a small list of choices under it.
function dropdown(label: string, title: string, choices: [string, () => void][]): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.className = "note-drop";
  const list = document.createElement("div");
  list.className = "note-drop-menu";
  list.hidden = true;
  const open = button(label + ' <span class="caret">&#9662;</span>', title, () => {
    list.hidden = !list.hidden;
  });
  for (const [name, run] of choices) {
    list.append(
      button(name, name, () => {
        list.hidden = true;
        run();
      }),
    );
  }
  wrap.append(open, list);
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
  // A space after a token's letter, so there is always somewhere to keep typing.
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

// The link box, as on the old site: the words to show and where the link goes.
function linkBox(edit: HTMLElement): HTMLDivElement {
  const box = document.createElement("div");
  box.className = "note-link-box";
  box.hidden = true;
  const words = document.createElement("input");
  words.placeholder = "Text to display";
  const href = document.createElement("input");
  href.placeholder = "To what URL should this link go?";
  const go = button("Insert Link", "Insert Link", () => {
    const a = document.createElement("a");
    a.href = href.value.trim();
    a.textContent = words.value.trim() === "" ? href.value.trim() : words.value.trim();
    if (href.value.trim() !== "") insert(edit, a);
    box.hidden = true;
  });
  go.className = "note-btn note-btn-main";
  box.append(words, href, go);
  return box;
}

function make(area: HTMLTextAreaElement): void {
  const full = area.dataset["editor"] === "full";
  const postId = area.dataset["post"] ?? "";
  const editor = document.createElement("div");
  editor.className = "note-editor";
  const bar = document.createElement("div");
  bar.className = "note-toolbar";
  const edit = document.createElement("div");
  edit.className = "note-editable";
  edit.contentEditable = "true";
  edit.innerHTML = area.value;
  for (const token of Array.from(edit.querySelectorAll("[data-token], [data-new]"))) {
    if (!(token.nextSibling instanceof Text)) token.after(document.createTextNode(" "));
  }
  const links = linkBox(edit);
  bar.append(
    group(
      button("<b>B</b>", "Bold", () => run("bold")),
      button("<i>I</i>", "Italic", () => run("italic")),
      button("<u>U</u>", "Underline", () => run("underline")),
      button("Link", "Link", () => {
        const sel = document.getSelection();
        const words = links.querySelector("input");
        if (words !== null) words.value = sel?.toString() ?? "";
        links.hidden = !links.hidden;
      }),
    ),
    group(
      button("<s>S</s>", "Strikethrough", () => run("strikeThrough")),
      dropdown(
        "Size",
        "Font Size",
        SIZES.map((s) => [s, () => setSize(edit, s)]),
      ),
    ),
    group(
      button("&bull; List", "Unordered list", () => run("insertUnorderedList")),
      button("1. List", "Ordered list", () => run("insertOrderedList")),
      dropdown("Paragraph", "Paragraph", [
        ["Align left", () => run("justifyLeft")],
        ["Align center", () => run("justifyCenter")],
        ["Align right", () => run("justifyRight")],
        ["Justify full", () => run("justifyFull")],
        ["Outdent", () => run("outdent")],
        ["Indent", () => run("indent")],
      ]),
    ),
  );
  if (full) {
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
      button("Undo", "Undo", () => run("undo")),
      button("Redo", "Redo", () => run("redo")),
    ),
  );
  if (full && postId !== "") {
    const file = document.createElement("input");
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
        button("Picture", "Picture", () => file.click()),
        file,
      ),
    );
  }
  document.addEventListener("selectionchange", () => {
    const sel = document.getSelection();
    if (
      sel !== null &&
      sel.rangeCount > 0 &&
      edit.contains(sel.getRangeAt(0).commonAncestorContainer)
    )
      saved = sel.getRangeAt(0);
  });
  editor.append(bar, links, edit);
  area.hidden = true;
  area.after(editor);
  area.form?.addEventListener("submit", () => {
    area.value = edit.innerHTML;
  });
}

// On the new post form, shows each part only for the kinds of post it is for (data-show), and
// the people lists only while their tick box is ticked (data-when), as on the old site.
function pickers(form: HTMLFormElement): void {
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

for (const area of Array.from(
  document.querySelectorAll<HTMLTextAreaElement>("textarea[data-editor]"),
)) {
  make(area);
}
for (const form of Array.from(document.querySelectorAll<HTMLFormElement>("form.post-form")))
  pickers(form);
