// What the theme area offers other code (rule 9): a page frame and small building blocks.
// Every look comes from the theme file; these parts only name classes (rule 18).
import type { Child } from "hono/jsx";
import { ICONS } from "./icons.ts";

// Languages written right to left.
const RTL_LANGS = new Set(["ar", "fa", "he", "ur", "ps", "sd", "ug", "yi", "ckb", "dv"]);

export function dirFor(lang: string): "ltr" | "rtl" {
  const base = lang.toLowerCase().split("-")[0] ?? "";
  return RTL_LANGS.has(base) ? "rtl" : "ltr";
}

// A view is a moving layer a user can pick on top of the light look.
export type View = { key: string; label: string; moving: boolean; light: boolean };

// The views people can pick. Plain is the light look with nothing moving.
export const VIEWS: View[] = [
  { key: "plain", label: "Plain", moving: false, light: true },
  { key: "readouts", label: "Screen readouts", moving: true, light: false },
];

// Names come from settings and links, so never trust them.
export function viewFor(name: string | undefined): string {
  if (name !== undefined && VIEWS.some((v) => v.key === name)) return name;
  return "plain";
}

// The looks a person can pick in Settings or ask Yvonne for (LNP35), from Tony's 13 New Looks
// (LNP20: each user should choose their own look). Each is src/theme/skin-KEY.css; a dark one
// loads skin-dark.css first.
export type Skin = { key: string; name: string; about: string; dark: boolean };

export const SKINS: Skin[] = [
  {
    key: "blueprint",
    name: "Blueprint",
    about: "navy drafting paper with a light grid, typewriter letters",
    dark: true,
  },
  {
    key: "placard",
    name: "Museum Placard",
    about: "quiet gallery white, thin type, lots of room",
    dark: false,
  },
  {
    key: "brutalist",
    name: "Neo-Brutalist",
    about: "cream paper, thick black borders, hard shadows, yellow tags",
    dark: false,
  },
  {
    key: "deco",
    name: "Art Deco",
    about: "deep green and gold, serif type, centered titles",
    dark: true,
  },
  {
    key: "hud",
    name: "HUD Telemetry",
    about: "green screen readouts on a dark grid, corner brackets",
    dark: true,
  },
  {
    key: "minimal-future",
    name: "Minimal Future",
    about: "near-white, big light titles, thin lines, no shadows",
    dark: false,
  },
  {
    key: "data-art",
    name: "Data Art",
    about: "black with a dot field, bright green tags, bold titles",
    dark: true,
  },
  {
    key: "stained",
    name: "Stained Glass",
    about: "jewel-colored light glowing through black, warm serif type",
    dark: true,
  },
  {
    key: "constellation",
    name: "Constellation",
    about: "deep night sky, soft blue glow, light titles",
    dark: true,
  },
  {
    key: "thermal",
    name: "Thermal",
    about: "heat-camera colors from deep blue to orange, white type",
    dark: true,
  },
  {
    key: "noir",
    name: "Film Noir",
    about: "black and white, serif body, typewriter labels",
    dark: true,
  },
  {
    key: "comic",
    name: "Comic Book",
    about: "halftone dots, thick ink lines, yellow and red pops",
    dark: false,
  },
  {
    key: "kaleidoscope",
    name: "Kaleidoscope",
    about: "a soft rainbow wheel behind frosted glass cards",
    dark: true,
  },
];

// Each person's look: the address answers with their chosen look's colors (nothing for the usual
// one or a visitor). Every page loads it after the site's own look.
export const LOOK_ADDRESS = "/notifications/look.css";

// A look a person makes themselves (LNP35; Tony: "Props if users are allowed to enter in their
// own custom look"): four colors, a kind of letters and a kind of corners. Only these are kept,
// checked, so nothing else can get into the page.
export type CustomLook = {
  page: string;
  cards: string;
  text: string;
  accent: string;
  font: string;
  corners: string;
};

export const LOOK_FONTS: Record<string, { label: string; css: string }> = {
  clean: { label: "Clean (the usual)", css: "Arial, sans-serif" },
  serif: { label: "Book (with little feet)", css: 'Georgia, "Times New Roman", serif' },
  typewriter: { label: "Typewriter", css: '"Courier New", monospace' },
  bold: { label: "Bold poster", css: '"Arial Black", "Helvetica Neue", sans-serif' },
  playful: { label: "Playful", css: '"Comic Sans MS", "Comic Neue", sans-serif' },
};

export const LOOK_CORNERS: Record<string, { label: string; button: string; card: string }> = {
  square: { label: "Square", button: "0", card: "0" },
  soft: { label: "A little round (the usual)", button: "0.25rem", card: "5px" },
  round: { label: "Round", button: "12px", card: "20px" },
};

export const USUAL_CUSTOM: CustomLook = {
  page: "#f6f6f7",
  cards: "#ffffff",
  text: "#333333",
  accent: "#007bff",
  font: "clean",
  corners: "soft",
};

function hexOr(v: string | undefined, or: string): string {
  const t = (v ?? "").trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(t)) return t;
  if (/^#[0-9a-f]{3}$/.test(t)) return `#${[...t.slice(1)].map((x) => x + x).join("")}`;
  return or;
}

export function customLook(raw: Record<string, string | undefined>): CustomLook {
  const font = raw["font"] ?? "";
  const corners = raw["corners"] ?? "";
  return {
    page: hexOr(raw["page"], USUAL_CUSTOM.page),
    cards: hexOr(raw["cards"], USUAL_CUSTOM.cards),
    text: hexOr(raw["text"], USUAL_CUSTOM.text),
    accent: hexOr(raw["accent"], USUAL_CUSTOM.accent),
    font: font in LOOK_FONTS ? font : USUAL_CUSTOM.font,
    corners: corners in LOOK_CORNERS ? corners : USUAL_CUSTOM.corners,
  };
}

function rgbOf(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function brightness(hex: string): number {
  const [r, g, b] = rgbOf(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function faded(hex: string, alpha: number): string {
  return `rgba(${rgbOf(hex).join(", ")}, ${alpha})`;
}

// A style sheet a person uploads (LNP35; Tony: "an upload page for people who wanna upload their
// own style sheet"). It only ever reaches that person's own pages. Taken out: anything that
// loads other files or other sites (imports, outside addresses), old script tricks, and
// anything past the size limit. Gives back the sheet and what was taken out.
export const SHEET_MOST = 100000;

export function cleanSheet(raw: string): { css: string; removed: string[] } {
  const removed = new Set<string>();
  let css = raw.slice(0, SHEET_MOST);
  if (raw.length > SHEET_MOST) removed.add("everything past the first 100,000 letters");
  css = css.replace(/<\/?(style|script)[^>]*>/gi, () => {
    removed.add("style or script tags");
    return "";
  });
  css = css.replace(/@(import|charset|namespace)\b[^;]*;?/gi, () => {
    removed.add("imports of other sheets");
    return "";
  });
  css = css.replace(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi, (all, _q: string, where: string) => {
    const w = where.trim().toLowerCase();
    if (w.startsWith("data:image/") || (w.startsWith("/") && !w.startsWith("//"))) return all;
    removed.add("pictures or fonts from other sites");
    return "none";
  });
  css = css.replace(/expression\s*\(|javascript\s*:|-moz-binding|behavior\s*:/gi, () => {
    removed.add("old script tricks");
    return "x-";
  });
  return { css: css.trim(), removed: [...removed] };
}

export type LookChoice = { skin: string; custom: CustomLook; sheet: string; lines: boolean };

// The look sheet for a person: nothing for the usual look, a named look's files, their own
// colors (made with Yvonne) or their uploaded sheet; with stronger lines if they asked. A dark
// page brings the dark settings for boxes and menus first.
export function lookSheet(look: LookChoice): string {
  const imports: string[] = [];
  let body = "";
  const named = SKINS.find((k) => k.key === look.skin);
  const l = look.custom;
  const darkPage =
    named !== undefined ? named.dark : look.skin === "custom" && brightness(l.page) < 0.4;
  if (darkPage) imports.push("skin-dark");
  if (named !== undefined) imports.push(`skin-${named.key}`);
  if (look.lines) imports.push("look-lines");
  if (look.skin === "custom") {
    const font = LOOK_FONTS[l.font] ?? LOOK_FONTS["clean"];
    const corners = LOOK_CORNERS[l.corners] ?? LOOK_CORNERS["soft"];
    const vars = [
      `--color-page: ${l.page}`,
      `--color-card: ${l.cards}`,
      `--color-card-line: ${faded(l.text, 0.18)}`,
      `--color-text: ${l.text}`,
      `--color-heading: ${l.text}`,
      `--color-muted: ${faded(l.text, 0.68)}`,
      `--color-line: ${faded(l.text, 0.2)}`,
      `--color-dash: ${faded(l.text, 0.25)}`,
      `--color-accent: ${l.accent}`,
      `--color-accent-text: ${brightness(l.accent) > 0.6 ? "#111111" : "#ffffff"}`,
      `--color-accent-hover: ${l.accent}`,
      `--color-accent-soft: ${faded(l.accent, 0.18)}`,
      `--font-body: ${font?.css ?? "Arial, sans-serif"}`,
      `--font-heading: ${font?.css ?? "Arial, sans-serif"}`,
      `--round: ${corners?.button ?? "0.25rem"}`,
      `--round-card: ${corners?.card ?? "5px"}`,
    ];
    body = `:root {\n  ${vars.join(";\n  ")};\n}\n`;
  } else if (look.skin === "sheet") body = `${cleanSheet(look.sheet).css}\n`;
  const head = imports.map((f) => `@import url("/theme/${f}.css?v=${STAMP}");\n`).join("");
  return head + body;
}

// Changes every time the copy starts, and goes on the end of look and script addresses, so a
// browser or Cloudflare holding an old file fetches the new one after every update.
export const STAMP = Date.now().toString(36);

// A whole page, without the doctype: the caller adds that.
export function Page(props: {
  title: string;
  lang: string;
  look: "light" | "rich";
  mode?: "light" | "dark";
  view?: string;
  fonts?: "site" | "device";
  nav?: Child;
  bare?: boolean;
  children?: Child;
}) {
  const mode = props.mode === "dark" ? "dark" : "light";
  const view = viewFor(props.view);
  return (
    <html lang={props.lang} dir={dirFor(props.lang)} data-mode={mode} data-view={view}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title} - Needpedia</title>
        <link rel="stylesheet" href={`/theme/theme.css?v=${STAMP}`} />
        {props.fonts === "device" ? null : (
          <link rel="stylesheet" href={`/theme/fonts.css?v=${STAMP}`} />
        )}
        <link rel="stylesheet" href={`/theme/look-light.css?v=${STAMP}`} />
        {props.look === "rich" ? (
          <link rel="stylesheet" href={`/theme/look-rich.css?v=${STAMP}`} />
        ) : null}
        {view === "plain" ? null : (
          <link rel="stylesheet" href={`/theme/view-${view}.css?v=${STAMP}`} />
        )}
        <link rel="stylesheet" href={`${LOOK_ADDRESS}?v=${STAMP}`} />
      </head>
      <body>
        <header>
          {props.nav ?? (
            <a class="brand" href="/">
              Needpedia
            </a>
          )}
        </header>
        <main class={props.bare === true ? "bare" : undefined}>{props.children}</main>
        <footer>
          <span>&copy; {new Date().getFullYear()} Needpedia</span>
          <ul class="footer-links">
            <li>
              <a href="/contact_us">Contact Us</a>
            </li>
            <li>
              <a href="/faq">FAQs</a>
            </li>
            <li>
              <a href="/about_us">About Us</a>
            </li>
            <li>
              <a href="/terms">Terms of Service</a>
            </li>
            <li>
              <a href="/privacy">Privacy</a>
            </li>
            <li>
              <a href="/careers">Careers</a>
            </li>
            <li>
              <a href="/support">Support Needpedia</a>
            </li>
          </ul>
        </footer>
      </body>
    </html>
  );
}

// A submit button that carries one of the theme's button looks.
export function Button(props: {
  label: string;
  kind?: "main" | "plain" | "danger";
  name?: string;
  value?: string;
}) {
  const kind = props.kind ?? "main";
  return (
    <button type="submit" class={`button button-${kind}`} name={props.name} value={props.value}>
      {props.label}
    </button>
  );
}

// A link that looks like a button. Only a site path or a web address is allowed.
export function LinkButton(props: { href: string; label: string; kind?: "main" | "plain" }) {
  const isPath = props.href.startsWith("/") && !props.href.startsWith("//");
  const web = "http";
  const isHttp = props.href.startsWith(web + "://") || props.href.startsWith(web + "s://");
  if (!isPath && !isHttp) throw new Error(`Refusing unsafe address: ${props.href}`);
  const kind = props.kind ?? "main";
  return (
    <a class={`button button-${kind}`} href={props.href}>
      {props.label}
    </a>
  );
}

// A label and a box. The box name is lowercase letters, digits, dash or underscore.
// A quiet field shows its label only to screen readers, with the label as a grey hint inside.
export function Field(props: {
  label: string;
  name: string;
  type?: "text" | "email" | "password";
  value?: string;
  quiet?: boolean;
  // A grey hint inside the box, for a field that also shows its label.
  hint?: string;
}) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  const id = "field-" + props.name;
  const type = props.type ?? "text";
  const box = (
    <input
      id={id}
      name={props.name}
      type={type}
      value={props.value}
      placeholder={props.quiet === true ? props.label : props.hint}
    />
  );
  return (
    <div class={props.quiet === true ? "field quiet" : "field"}>
      <label for={id}>{props.label}</label>
      {type === "password" ? (
        <div class="password-box">
          {box}
          <button type="button" class="password-show" aria-pressed="false" onclick={SHOW_PASSWORD}>
            Show
          </button>
        </div>
      ) : (
        box
      )}
    </div>
  );
}

// Tony's choice (LNP13), not on the old site: a password box can show what was typed in it.
const SHOW_PASSWORD =
  "var i=this.previousElementSibling,s=i.type==='password';i.type=s?'text':'password';" +
  "this.textContent=s?'Hide':'Show';this.setAttribute('aria-pressed',String(s))";

// A label and a large box for long text, such as the body of a post.
export function TextArea(props: {
  label: string;
  name: string;
  value?: string;
  quiet?: boolean;
  big?: boolean;
  id?: string;
}) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  const id = props.id ?? "field-" + props.name;
  const cls = ["field", props.quiet === true ? "quiet" : "", props.big === true ? "big" : ""];
  return (
    <div class={cls.join(" ").trim()}>
      <label for={id}>{props.label}</label>
      <textarea
        id={id}
        name={props.name}
        placeholder={props.quiet === true ? props.label : undefined}
      >
        {props.value ?? ""}
      </textarea>
    </div>
  );
}

// A box to write in with a round arrow button in its bottom corner, as chat apps have. On a
// computer Enter sends and Shift with Enter starts a new line; the box grows with the words
// (send-box in the browser code) and keeps its resize corner.
// With pictures (a field name), a picture button sits by the arrow: JPEG or PNG, a few at once,
// and the box says how many are ready (LNP28, pictures for Yvonne). Its form needs
// enctype="multipart/form-data".
// What a BCB can read (LNP34): pictures, text, saved web pages, Word, LibreOffice and PDF files;
// older Word files, rich text and slides too (LNP35).
const FILE_TYPES = [
  "image/jpeg,image/png,text/plain,text/markdown,text/csv,text/html,application/pdf",
  ".txt,.md,.csv,.html,.htm,.docx,.odt,.pdf,.doc,.rtf,.pptx,.odp",
].join(",");

export function SendBox(props: {
  name: string;
  label: string;
  id?: string;
  rows?: number;
  pictures?: string;
  // The picture button also takes files to read (a BCB's box, LNP34).
  files?: boolean;
  // The real BCB's box (LNP36): tall, its buttons in a column on the right (extra ones first),
  // a line under it to drag it taller or shorter, and files can be dropped on it.
  tall?: boolean;
  extra?: Child;
}) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  const pictures = props.pictures;
  if (pictures !== undefined && !/^[a-z0-9_-]+$/.test(pictures))
    throw new Error(`Bad field name: ${pictures}`);
  if (props.tall === true && pictures !== undefined)
    return <TallSendBox {...props} pictures={pictures} />;
  return (
    <div class={pictures === undefined ? "send-box" : "send-box send-box-pictures"}>
      {pictures === undefined ? null : (
        <>
          <label
            class="send-picture"
            title={props.files === true ? "Add a picture or a file" : "Add a picture"}
          >
            <Icon
              name="bi-images"
              label={props.files === true ? "Add a picture or a file" : "Add a picture"}
            />
            <input
              type="file"
              name={pictures}
              accept={props.files === true ? FILE_TYPES : "image/jpeg,image/png"}
              multiple
              data-send-pictures={props.files === true ? "files" : "yes"}
            />
          </label>
          <span class="send-picked" data-send-picked="yes"></span>
        </>
      )}
      <textarea
        id={props.id ?? "field-" + props.name}
        name={props.name}
        rows={props.rows ?? 1}
        placeholder={props.label}
        aria-label={props.label}
        data-send-box="yes"
      ></textarea>
      <button class="send-arrow" type="submit" title="Send">
        <Icon name="arrow-circle-up" label="Send" />
      </button>
      <script src={`/browser/send-box.js?v=${STAMP}`} defer></script>
    </div>
  );
}

// The BCB's tall box (LNP36), copied from the Nexus BCB: the words fill it, and the buttons stand
// in a column at its right edge, as black squares.
function TallSendBox(props: {
  name: string;
  label: string;
  id?: string;
  pictures: string;
  files?: boolean;
  extra?: Child;
}) {
  const files = props.files === true;
  return (
    <div class="send-box send-box-pictures send-box-tall" data-drop-files="yes">
      <div
        class="send-tall-resize"
        data-resize-box="yes"
        title="Drag up or down to resize the typing box"
      >
        {"\u283F"}
      </div>
      <textarea
        id={props.id ?? "field-" + props.name}
        name={props.name}
        rows={6}
        placeholder={props.label}
        aria-label={props.label}
        data-send-box="yes"
      ></textarea>
      <div class="send-tall-buttons">
        {props.extra}
        <label
          class="send-picture"
          title={files ? "Add a picture or a file (or drop it on the box)" : "Add a picture"}
        >
          {"\u{1F4CE}"}
          <input
            type="file"
            name={props.pictures}
            accept={files ? FILE_TYPES : "image/jpeg,image/png"}
            multiple
            data-send-pictures={files ? "files" : "yes"}
          />
        </label>
        <button class="send-arrow" type="submit" title="Send">
          {"\u27A4"}
        </button>
      </div>
      <span class="send-picked" data-send-picked="yes"></span>
      <script src={`/browser/send-box.js?v=${STAMP}`} defer></script>
    </div>
  );
}

// A label and a drop-down list. Each choice is a value and the words shown for it.
export function Select(props: {
  label: string;
  name: string;
  choices: { value: string; label: string }[];
  value?: string;
}) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  const id = "field-" + props.name;
  return (
    <div class="field">
      <label for={id}>{props.label}</label>
      <select id={id} name={props.name}>
        {props.choices.map((c) => (
          <option value={c.value} selected={c.value === props.value}>
            {c.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// A value a form sends back without showing it, such as which post a reply belongs to.
export function Hidden(props: { name: string; value: string }) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  return <input type="hidden" name={props.name} value={props.value} />;
}

// A tick box with its label beside it. Sends "yes" when ticked.
export function Check(props: { label: string; name: string; checked?: boolean | undefined }) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  const id = "field-" + props.name;
  return (
    <div class="check">
      <input id={id} type="checkbox" name={props.name} value="yes" checked={props.checked} />
      <label for={id}>{props.label}</label>
    </div>
  );
}

// The box shown when words were refused because of a blocked word, as on the old site.
export function BlockedWord(props: { word: string; feedback: string }) {
  return (
    <div class="notice warning" role="alert">
      <h2>Warning!</h2>
      <p>
        We apologize for the inconvenience but in order to keep Needpedia a productive and enjoyable
        place to be we've created a program that prevents the posting of certain content. If this
        has happened in error or was simply unhelpful to the community we encourage you to provide
        feedback here below, or in the part of Needpedia's wiki section devoted to discussing the
        site itself.
      </p>
      <p>*What does our program want you to edit?</p>
      <p>
        "<strong>{props.word}</strong>"
      </p>
      <p>
        <a class="button button-main" href={props.feedback}>
          Provide Feedback
        </a>
      </p>
    </div>
  );
}

// A box for choosing picture files from the computer or phone.
export function FileField(props: { label: string; name: string; accept: string; many?: boolean }) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  const id = "field-" + props.name;
  return (
    <div class="field">
      <label for={id}>{props.label}</label>
      <input id={id} name={props.name} type="file" accept={props.accept} multiple={props.many} />
    </div>
  );
}

// An icon from the set needpedia.org uses, drawn in the color of the text around it.
export function Icon(props: { name: string; label?: string; size?: "small" | "big" }) {
  const icon = ICONS[props.name];
  if (icon === undefined) return null;
  const size = props.size === undefined ? "" : ` icon-${props.size}`;
  return (
    <svg
      class={`icon${size}`}
      viewBox={icon.box}
      role={props.label === undefined ? "presentation" : "img"}
      aria-label={props.label}
      aria-hidden={props.label === undefined ? "true" : undefined}
    >
      {props.label === undefined ? null : <title>{props.label}</title>}
      <path
        d={icon.d.join(" ")}
        fill="currentColor"
        fill-rule={icon.evenodd === true ? "evenodd" : undefined}
      />
      {icon.inner === undefined ? null : (
        <g transform={icon.inner.at}>
          <path d={icon.inner.d.join(" ")} fill="currentColor" />
        </g>
      )}
    </svg>
  );
}

// The drawing the old site shows in search results for a post with no pictures: a page with
// a light bulb and lines of writing (its thumbs_for_bars picture), drawn in grey lines.
export function NoPicture() {
  const idea = ICONS["idea-old"];
  return (
    <svg class="no-picture" viewBox="0 0 120 140" role="presentation" aria-hidden="true">
      <path
        d="M 10 18 L 18 10 H 92 V 4 H 108 L 114 10 V 112 L 96 132 H 10 Z M 14 20 L 20 14 H 104 V 110 L 92 126 H 14 Z"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
      />
      {idea === undefined ? null : (
        <svg x="24" y="22" width="22" height="22" viewBox={idea.box}>
          <path d={idea.d.join(" ")} fill="currentColor" />
        </svg>
      )}
      <path
        d={[
          "M 56 26 H 96 M 56 34 H 96 M 56 42 H 96 M 56 50 H 96 M 24 62 H 96",
          "M 24 74 H 56 M 64 74 H 96 M 24 82 H 56 M 64 82 H 96 M 24 90 H 56 M 64 90 H 96",
          "M 24 98 H 56 M 64 98 H 96 M 24 106 H 56 M 64 106 H 90",
        ].join(" ")}
        fill="none"
        stroke="currentColor"
        stroke-width="3"
      />
    </svg>
  );
}

// The mod aid's picture (LNP28, Tony: "a picture of a robot defending a mod, swatting down an
// abusive comment"): the robot swats a comment of swear signs away before it reaches the mod.
export function RobotPicture(props: { size?: "small" | "big" }) {
  return (
    <svg
      class={`robot-picture robot-${props.size ?? "big"}`}
      viewBox="-10 0 290 160"
      role="img"
      aria-label="A robot, your mod aid, swatting away an abusive comment before it reaches the mod"
    >
      <line class="robot-ground" x1="12" y1="150" x2="268" y2="150" />
      <path class="robot-whoosh" d="M 102 36 Q 84 28 68 34" />
      <path class="robot-whoosh" d="M 108 50 Q 94 44 84 46" />
      <path class="robot-whoosh" d="M 22 112 Q 18 122 22 132" />
      <path class="robot-whoosh" d="M 38 114 Q 36 122 38 130" />
      <g transform="translate(30 84) rotate(-22)">
        <path
          class="robot-abuse"
          d="M -24 -15 H 24 Q 32 -15 32 -7 V 7 Q 32 15 24 15 H -14 L -26 25 L -22 15 H -24 Q -32 15 -32 7 V -7 Q -32 -15 -24 -15 Z"
        />
        <text class="robot-abuse-words" x="0" y="6">
          {"!@&*!"}
        </text>
      </g>
      <line class="robot-handle" x1="102" y1="77" x2="84" y2="62" />
      <g transform="rotate(-52 72 54)">
        <rect class="robot-swatter" x="58" y="42" width="28" height="24" rx="6" />
        <line class="robot-mesh" x1="67" y1="43" x2="67" y2="65" />
        <line class="robot-mesh" x1="77" y1="43" x2="77" y2="65" />
        <line class="robot-mesh" x1="59" y1="54" x2="85" y2="54" />
      </g>
      <path
        class="robot-burst"
        d="M 75 64 L 68 67 L 73 73 L 65 71 L 64 79 L 61 72 L 55 77 L 57 69 L 49 68 L 56 65 L 51 59 L 59 61 L 60 53 L 63 60 L 69 55 L 67 63 Z"
      />
      <line class="robot-arm" x1="128" y1="102" x2="106" y2="80" />
      <circle class="robot-hand" cx="103" cy="78" r="7" />
      <line class="robot-arm" x1="176" y1="104" x2="198" y2="104" />
      <circle class="robot-hand" cx="202" cy="104" r="7" />
      <line class="robot-line" x1="152" y1="44" x2="152" y2="32" />
      <circle class="robot-light" cx="152" cy="28" r="5" />
      <rect class="robot-ear" x="113" y="56" width="9" height="20" rx="4" />
      <rect class="robot-ear" x="182" y="56" width="9" height="20" rx="4" />
      <rect class="robot-head" x="119" y="44" width="66" height="44" rx="15" />
      <rect class="robot-face" x="127" y="52" width="50" height="28" rx="10" />
      <path class="robot-brow" d="M 134 58 L 145 62" />
      <path class="robot-brow" d="M 159 62 L 170 58" />
      <circle class="robot-eye" cx="141" cy="67" r="4.5" />
      <circle class="robot-eye" cx="163" cy="67" r="4.5" />
      <path class="robot-mouth" d="M 145 75 H 159" />
      <rect class="robot-neck" x="145" y="88" width="14" height="6" rx="2" />
      <rect class="robot-body" x="122" y="93" width="60" height="44" rx="12" />
      <path
        class="robot-shield"
        d="M 152 99 L 164 103 V 113 Q 164 122 152 128 Q 140 122 140 113 V 103 Z"
      />
      <path class="robot-check" d="M 146 113 L 150 117 L 158 108" />
      <rect class="robot-leg" x="130" y="135" width="13" height="15" rx="3" />
      <rect class="robot-leg" x="161" y="135" width="13" height="15" rx="3" />
      <circle class="robot-mod-head" cx="244" cy="80" r="14" />
      <circle class="robot-mod-eye" cx="239" cy="78" r="2" />
      <circle class="robot-mod-eye" cx="249" cy="78" r="2" />
      <path class="robot-mod-smile" d="M 238 85 Q 244 90 250 85" />
      <path class="robot-mod-body" d="M 222 150 V 118 Q 222 99 244 99 Q 266 99 266 118 V 150 Z" />
      <text class="robot-mod-badge" x="244" y="130">
        MOD
      </text>
    </svg>
  );
}

// A round letter badge, as on the old site's Note (N), Question (?) and Debate (D) buttons.
export function Letter(props: { letter: string }) {
  return <span class="letter">{props.letter}</span>;
}

// A pop-up box, as the old site's: it opens when a link goes to #ID, and closes with the x or
// by pressing outside it. No scripts needed.
export function Modal(props: { id: string; title: string; children?: Child }) {
  if (!/^[a-z0-9-]+$/.test(props.id)) throw new Error(`Bad box name: ${props.id}`);
  return (
    <div class="modal" id={props.id} role="dialog" aria-label={props.title}>
      <a class="modal-backdrop" href="#close" aria-label="Close" tabindex={-1}></a>
      <div class="modal-dialog">
        <div class="modal-header">
          <h5>{props.title}</h5>
          <a class="modal-close" href="#close" aria-label="Close">
            &times;
          </a>
        </div>
        <div class="modal-body">{props.children}</div>
      </div>
    </div>
  );
}
