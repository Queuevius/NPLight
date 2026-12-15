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
export function SendBox(props: { name: string; label: string; id?: string; rows?: number }) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  return (
    <div class="send-box">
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

// A friendly robot, the picture of a group's mod aid (LNP27): a round head with an antenna,
// two eyes and a smile, on a body with a shield, for guarding the group's space.
export function RobotPicture(props: { size?: "small" | "big" }) {
  return (
    <svg
      class={`robot-picture robot-${props.size ?? "big"}`}
      viewBox="0 0 120 140"
      role="img"
      aria-label="A robot, your mod aid"
    >
      <line class="robot-line" x1="60" y1="8" x2="60" y2="24" />
      <circle class="robot-light" cx="60" cy="8" r="6" />
      <rect class="robot-ear" x="12" y="38" width="10" height="22" rx="4" />
      <rect class="robot-ear" x="98" y="38" width="10" height="22" rx="4" />
      <rect class="robot-head" x="20" y="24" width="80" height="52" rx="18" />
      <rect class="robot-face" x="30" y="34" width="60" height="32" rx="12" />
      <circle class="robot-eye" cx="47" cy="47" r="6" />
      <circle class="robot-eye" cx="73" cy="47" r="6" />
      <path class="robot-smile" d="M 48 57 Q 60 65 72 57" />
      <rect class="robot-neck" x="52" y="76" width="16" height="8" rx="2" />
      <rect class="robot-body" x="28" y="84" width="64" height="46" rx="14" />
      <path class="robot-shield" d="M 60 92 L 74 97 V 108 Q 74 118 60 124 Q 46 118 46 108 V 97 Z" />
      <path class="robot-check" d="M 53 108 L 58 113 L 67 102" />
      <rect class="robot-arm" x="14" y="90" width="12" height="30" rx="6" />
      <rect class="robot-arm" x="94" y="90" width="12" height="30" rx="6" />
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
