// What the theme area offers other code (rule 9): a page frame and small building blocks.
// Every look comes from the theme file; these parts only name classes (rule 18).
import type { Child } from "hono/jsx";

const RTL_LANGS = new Set(["ar", "fa", "he", "ur", "ps", "sd", "ug", "yi", "ckb", "dv"]);

export function dirFor(lang: string): "ltr" | "rtl" {
  const base = lang.toLowerCase().split("-")[0] ?? "";
  return RTL_LANGS.has(base) ? "rtl" : "ltr";
}

export type View = { key: string; label: string; moving: boolean; light: boolean };

export const VIEWS: View[] = [
  { key: "plain", label: "Plain", moving: false, light: true },
  { key: "readouts", label: "Screen readouts", moving: true, light: false },
];

export function viewFor(name: string | undefined): string {
  if (name !== undefined && VIEWS.some((v) => v.key === name)) return name;
  return "plain";
}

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
    <html lang={props.lang} dir={dirFor(props.lang)} data-mode={mode}>
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title} - Needpedia</title>
        {props.fonts === "device" ? null : <link rel="stylesheet" href="/theme/fonts.css" />}
        <link rel="stylesheet" href="/theme/oldsite.css" />
        <link rel="stylesheet" href="/theme/chrome.css" />
        {props.look === "rich" ? (
          <link rel="stylesheet" href="/theme/look-rich.css" />
        ) : (
          <link rel="stylesheet" href="/theme/look-light.css" />
        )}
        {view === "plain" ? null : <link rel="stylesheet" href="/theme/view-readouts.css" />}
      </head>
      <body data-mode={mode}>
        <nav class="navbar navbar-custom sticky-top" id="navbar-container">
          {props.nav ?? (
            <ul class="list-inline mx-auto justify-content-center">
              <li>
                <a href="/">
                  <span>
                    <i class="fa fa-home" aria-hidden="true"></i>
                  </span>
                </a>
              </li>
            </ul>
          )}
        </nav>
        <main class="content-wrapper">{props.children}</main>
        <footer class="footer text-dark navbar-custom">
          <div class="container">
            <span>© {new Date().getFullYear()} Needpedia</span>
            <ul class="list-inline mb-0 float-right">
              <li class="list-inline-item mr-3"><a class="text-dark" href="https://needpedia.org/contact_us">Contact Us</a></li>
              <li class="list-inline-item mr-3"><a class="text-dark" href="https://needpedia.org/faq">FAQs</a></li>
              <li class="list-inline-item mr-3"><a class="text-dark" href="https://needpedia.org/about_us">About Us</a></li>
              <li class="list-inline-item mr-3"><a class="text-dark" href="https://needpedia.org/terms">Terms of Service</a></li>
              <li class="list-inline-item mr-3"><a class="text-dark" href="https://needpedia.org/privacy">Privacy</a></li>
              <li class="list-inline-item mr-3"><a class="text-dark" href="https://needpedia.org/careers">Careers</a></li>
              <li class="list-inline-item mr-3"><a class="text-dark" target="_blank" rel="noopener" href="https://needpedia.org/apipie">API Docs</a></li>
            </ul>
          </div>
        </footer>
      </body>
    </html>
  );
}

export function Button(props: { label: string; kind?: "main" | "plain" | "danger"; name?: string; value?: string }) {
  const kind = props.kind ?? "main";
  return (
    <button class={`button button-${kind}`} type="submit" name={props.name} value={props.value}>
      {props.label}
    </button>
  );
}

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

export function Field(props: { label: string; name: string; type?: "text" | "email" | "password"; value?: string }) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  const id = "field-" + props.name;
  const type = props.type ?? "text";
  return (
    <div class="field">
      <label for={id}>{props.label}</label>
      <input id={id} name={props.name} type={type} value={props.value ?? ""} />
    </div>
  );
}

export function TextArea(props: { label: string; name: string; value?: string }) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  const id = "field-" + props.name;
  return (
    <div class="field">
      <label for={id}>{props.label}</label>
      <textarea id={id} name={props.name}>{props.value ?? ""}</textarea>
    </div>
  );
}

export function Select(props: { label: string; name: string; choices: { value: string; label: string }[]; value?: string }) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  const id = "field-" + props.name;
  return (
    <div class="field">
      <label for={id}>{props.label}</label>
      <select id={id} name={props.name}>
        {props.choices.map((c) => (
          <option value={c.value} selected={c.value === (props.value ?? "")}>{c.label}</option>
        ))}
      </select>
    </div>
  );
}

export function Hidden(props: { name: string; value: string }) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  return <input type="hidden" name={props.name} value={props.value} />;
}

export function Check(props: { label: string; name: string; checked?: boolean | undefined }) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  const id = "field-" + props.name;
  return (
    <label class="check" for={id}>
      <input id={id} type="checkbox" name={props.name} value="yes" checked={props.checked === true} />
      {props.label}
    </label>
  );
}

export function BlockedWord(props: { word: string; feedback: string }) {
  return (
    <div class="notice warning">
      <h2>Warning!</h2>
      <p>
        We apologize for the inconvenience but in order to keep Needpedia a productive and enjoyable
        place to be we've created a program that prevents the posting of certain content. If this
        has happened in error or was simply unhelpful to the community we encourage you to provide
        feedback here below, or in the part of Needpedia's wiki section devoted to discussing the
        site itself.
      </p>
      <p>
        *What does our program want you to edit? <br />
        &quot;{props.word}&quot;
      </p>
      <LinkButton href={props.feedback} label="Provide Feedback" kind="plain" />
    </div>
  );
}

export function FileField(props: { label: string; name: string; accept: string; many?: boolean }) {
  if (!/^[a-z0-9_-]+$/.test(props.name)) throw new Error(`Bad field name: ${props.name}`);
  const id = "field-" + props.name;
  return (
    <div class="field">
      <label for={id}>{props.label}</label>
      <input id={id} type="file" name={props.name} accept={props.accept} multiple={props.many === true} />
    </div>
  );
}
