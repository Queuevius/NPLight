// What the theme area offers other code (rule 9): a page frame and small building blocks.
// Every look comes from the theme file; these parts only name classes (rule 18).
import type { Child } from "hono/jsx";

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

// A whole page, without the doctype: the caller adds that.
export function Page(props: {
  title: string;
  lang: string;
  look: "light" | "rich";
  mode?: "light" | "dark";
  view?: string;
  fonts?: "site" | "device";
  nav?: Child;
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
        <link rel="stylesheet" href="/theme/theme.css" />
        {props.fonts === "device" ? null : <link rel="stylesheet" href="/theme/fonts.css" />}
        <link rel="stylesheet" href="/theme/look-light.css" />
        {props.look === "rich" ? <link rel="stylesheet" href="/theme/look-rich.css" /> : null}
        {view === "plain" ? null : <link rel="stylesheet" href={`/theme/view-${view}.css`} />}
      </head>
      <body>
        <header>
          <a class="brand" href="/">
            Needpedia
          </a>
          {props.nav ?? null}
        </header>
        <main>{props.children}</main>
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
export function Field(props: {
  label: string;
  name: string;
  type?: "text" | "email" | "password";
  value?: string;
}) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  const id = "field-" + props.name;
  const type = props.type ?? "text";
  return (
    <div class="field">
      <label for={id}>{props.label}</label>
      <input id={id} name={props.name} type={type} value={props.value} />
    </div>
  );
}

// A label and a large box for long text, such as the body of a post.
export function TextArea(props: { label: string; name: string; value?: string }) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  const id = "field-" + props.name;
  return (
    <div class="field">
      <label for={id}>{props.label}</label>
      <textarea id={id} name={props.name}>
        {props.value ?? ""}
      </textarea>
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
