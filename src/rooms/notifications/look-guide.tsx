// What our looks accept (LNP35): a public page people hand to an AI so it can write them a style
// sheet for Your Look in Settings. Plain words first, then the exact names an AI needs.
import { SKINS, STAMP } from "../../theme/offers.tsx";

const SETTINGS: [string, string][] = [
  ["--color-page", "the page behind everything"],
  ["--color-card", "boxes (cards), the top bar and the footer"],
  ["--color-card-line", "the edges of boxes"],
  ["--color-text", "words"],
  ["--color-heading", "titles"],
  ["--color-muted", "small grey notes (dates, counts)"],
  ["--color-line", "lines between things"],
  ["--color-dash", "dashed lines"],
  ["--color-accent", "buttons and links"],
  ["--color-accent-text", "words on buttons"],
  ["--color-accent-hover", "buttons and links under the pointer"],
  ["--color-accent-soft", "soft highlights"],
  ["--color-box-line", "edges of boxes people type in"],
  ["--color-box-text", "words people type"],
  ["--font-body", "letters for words"],
  ["--font-heading", "letters for titles"],
  ["--round", "how round buttons and typing boxes are"],
  ["--round-card", "how round boxes are"],
  ["--shadow-card", "the shadow under boxes"],
];

const PARTS: [string, string][] = [
  ["body", "the whole page"],
  ["body > header", "the bar of icons along the top"],
  ["main", "the main box on most pages"],
  ["footer", "the links at the bottom"],
  [".card", "boxes on a page"],
  ["h1, h2, h3", "titles, big to small"],
  ["a", "links"],
  [".button, .button-main, .button-plain", "buttons (main is the colored one)"],
  ["input, textarea, select", "boxes people type in or pick from"],
  [".meta", "small notes like dates and counts"],
  [".chat-frame-page", "the AI chat window"],
];

const STARTER = `:root {
  --color-page: #0b1d12;
  --color-card: #12301f;
  --color-card-line: #2e5e40;
  --color-text: #e8f5e9;
  --color-heading: #ffffff;
  --color-muted: #9cc5a8;
  --color-line: #2e5e40;
  --color-accent: #7bd88f;
  --color-accent-text: #0b1d12;
  --color-accent-hover: #b6f0c2;
  --font-body: Georgia, serif;
  --font-heading: Georgia, serif;
  --round: 12px;
  --round-card: 16px;
}

h1 {
  letter-spacing: 0.04em;
}`;

export const LOOK_GUIDE = (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>What our looks accept - Needpedia</title>
      <link rel="stylesheet" href={`/theme/theme.css?v=${STAMP}`} />
      <link rel="stylesheet" href={`/theme/look-light.css?v=${STAMP}`} />
    </head>
    <body>
      <main class="look-guide">
        <h1>Make your own Needpedia look</h1>
        <p>
          You can give Needpedia your own look with a style sheet: a small text file (ending in
          .css) that says which colors, letters and shapes to use. Most people hand this page to an
          AI and ask it to write one, for example: &quot;Using needpedia.org/look-guide, make me a
          style sheet that looks like a forest at night.&quot; Then upload it in Settings, under
          Your Look, Custom.
        </p>
        <h2>What happens</h2>
        <ul>
          <li>Your sheet is loaded after Needpedia&#39;s own look, on every page, only for you.</li>
          <li>It can be up to 100 KB.</li>
          <li>
            Taken out when you upload: imports of other sheets, pictures or fonts from other sites
            (pictures written into the sheet itself, and addresses on this site, are fine), style
            and script tags, and old script tricks.
          </li>
          <li>
            If it makes a page hard to use, open needpedia.org/look-reset to go back to the usual
            look. You can also ask Yvonne.
          </li>
        </ul>
        <h2>The easy way: change the settings</h2>
        <p>Most of the look comes from these settings. Set them in a :root rule.</p>
        <table>
          <tbody>
            {SETTINGS.map(([name, what]) => (
              <tr>
                <td>
                  <code>{name}</code>
                </td>
                <td>{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2>Parts of the page you can style</h2>
        <table>
          <tbody>
            {PARTS.map(([name, what]) => (
              <tr>
                <td>
                  <code>{name}</code>
                </td>
                <td>{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2>A sheet to start from</h2>
        <pre>{STARTER}</pre>
        <h2>The 13 looks, to start from or learn from</h2>
        <p>Each one is a style sheet made the same way. Dark ones also use the dark settings.</p>
        <ul>
          <li>
            <a href="/theme/skin-dark.css">The dark settings</a>
          </li>
          {SKINS.map((k) => (
            <li>
              <a href={`/theme/skin-${k.key}.css`}>{k.name}</a> - {k.about} (
              <a href={`/notifications/look-preview/${k.key}`}>example</a>)
            </li>
          ))}
        </ul>
      </main>
    </body>
  </html>
);
