// What the theme area offers other code (rule 9): a page frame and small building blocks.
// Every look comes from the theme file; these parts only name classes (rule 18).
import type { Child } from "hono/jsx";

// Languages written right to left.
const RTL_LANGS = new Set(["ar", "fa", "he", "ur", "ps", "sd", "ug", "yi", "ckb", "dv"]);

export function dirFor(lang: string): "ltr" | "rtl" {
  const base = lang.toLowerCase().split("-")[0] ?? "";
  return RTL_LANGS.has(base) ? "rtl" : "ltr";
}

// A whole page, without the doctype: the caller adds that.
export function Page(props: {
  title: string;
  lang: string;
  look: "light" | "rich";
  children?: Child;
}) {
  return (
    <html lang={props.lang} dir={dirFor(props.lang)}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title} - Needpedia</title>
        <link rel="stylesheet" href="/theme/theme.css" />
        <link rel="stylesheet" href="/theme/look-light.css" />
        {props.look === "rich" ? <link rel="stylesheet" href="/theme/look-rich.css" /> : null}
      </head>
      <body>
        <header>
          <a href="/">Needpedia</a>
        </header>
        <main>{props.children}</main>
        <footer>Needpedia</footer>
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
