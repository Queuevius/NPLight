// Supporting Needpedia (LNP42e), at /support (also /donate). Tony: "we should also give users an
// option to subscribe for 1 or 5 dollars a month and I'll get an alert so I can set that system
// up for them." "for now we'll have the link go to a placeholder post thanking them for their
// interests, mentioning we have paypal and a 501c3 option, and to let us know. Instead of giving
// them an email and hopin they use it, I wanna provide the email and a box that let's them just
// notify us directly. That's something I'll wanna know about immediately on my computer and via
// phone notification app." Each press becomes a phone alert (and shows on the Activity page).
// LNP43, the whole page redone. Tony: "/Subscription could look nicer, let's redo the whole
// thing." Four ways to give as cards (subscribe for AI credits or server resources, PayPal with
// the company marks grouped under "we accept", the fiscal sponsor, Patreon), a part for people
// who can't give money (ask Yvonne about tasks), then the Let us know box.
import type { Kit } from "../../core/room-kit/offers.ts";
import { newId } from "../../core/ids/offers.ts";
import { Button, Icon, STAMP } from "../../theme/offers.tsx";
import { DONATE_LINKS } from "../../core/adapters/offers.ts";

export const SUPPORT_ADDRESS = "/support";
const CONTACT = "Info@Needpedia.org";
// No flood: a few a person each hour, and a ceiling for everyone together.
const EACH_HOUR = 3;
const ALL_HOUR = 30;

const KIND_WORDS: Record<string, string> = {
  sub1: "wants to subscribe for $1 a month",
  sub5: "wants to subscribe for $5 a month",
  plan: "wants to subscribe (asked through Yvonne)",
  paypal: "would like to donate through PayPal",
  taxfree: "would like to make a tax-deductible donation (501(c)(3))",
  patreon: "would like to support us on Patreon",
  donate: "would like to donate",
  help: "would like to help in another way",
};

// What one subscription adds each month (LNP43, Tony: "We need to workout how much they should
// get. Remember to estimate a bit high."). Worked out with our costs guessed high: after the
// payment fee, about half of each dollar goes to the resource. An AI credit is about one
// words-piece an answer writes; a quick answer costs us roughly 1 to 3 cents. Disk with backups
// is guessed at 20 cents a gigabyte a month. Tony can change these numbers here.
export const SUB_AMOUNTS = {
  space: { 1: "1 GB", 5: "10 GB", word: "server space" },
  ai: { 1: "5,000", 5: "30,000", word: "AI credits" },
} as const;

function wantWords(want: string, price: 1 | 5): string | undefined {
  const w = want === "server" ? "space" : want;
  if (w !== "space" && w !== "ai") return undefined;
  const a = SUB_AMOUNTS[w];
  return `extra ${a.word} (${a[price]} more a month)`;
}

function emailOk(e: string): boolean {
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e);
}

// Saves what they asked and alerts Tony. The words back to them, or a problem.
export async function supportAsked(
  kit: Kit,
  holder: string,
  personId: string | null,
  name: string,
  accountEmail: string,
  form: { kind: string; email: string; said: string; want?: string; plan?: string },
): Promise<string> {
  const kind = form.kind in KIND_WORDS ? form.kind : "donate";
  const email = (form.email.trim() || accountEmail).slice(0, 254);
  if (personId === null && !emailOk(email)) return "Please add your email so we can write back.";
  if (email !== "" && !emailOk(email)) return "That email doesn't look right.";
  const recent = await kit.db.sql<{ mine: number; all: number }[]>`
    select count(*) filter (where holder = ${holder})::int as mine, count(*)::int as all
    from assistants_support where at > now() - interval '1 hour'`;
  if ((recent[0]?.mine ?? 0) >= EACH_HOUR || (recent[0]?.all ?? 0) >= ALL_HOUR)
    return `We already have your note. Thank you! Anything more: ${CONTACT}.`;
  const sub = kind === "sub1" || kind === "sub5" || kind === "plan";
  const want =
    kind === "plan"
      ? form.plan
      : sub
        ? wantWords(form.want ?? "", kind === "sub5" ? 5 : 1)
        : undefined;
  const said = form.said.trim().slice(0, 2000);
  const saved = want === undefined ? said : `[for ${want}] ${said}`.trim();
  await kit.db.sql`
    insert into assistants_support (id, holder, kind, email, said)
    values (${newId()}, ${holder}, ${kind}, ${email}, ${saved})`;
  const who = personId === null ? `A visitor (${email})` : `${name} (${email || "no email"})`;
  const what =
    (KIND_WORDS[kind] ?? "would like to help") + (want === undefined ? "" : `, for ${want}`);
  const words = `Support: ${who} ${what}.`;
  await kit.events.emit("assistants.support", { personId, throughAssistant: false }, null, {
    said: said === "" ? words : `${words} They said: ${said.slice(0, 300)}`,
    link: "/phone-alerts/activity",
  });
  return sub
    ? "Thank you! We'll set up your subscription and email you soon."
    : "Thank you! We got your note and will write back soon.";
}

// Yvonne puts subscriptions together (LNP43, Tony: "It would be cool if Yvonne could facilitate
// thransactions too, offering stuff like 2 $1 AI token and 1 server-space subscription"). Once
// the person agrees she writes [[subscribe: space1=1; ai1=2]]; the request goes to Tony like the
// page's buttons, and the mark becomes a note of what was asked.
const SUB_MARK = /\[\[\s*subscribe\s*:([^\]]*)\]\]/gi;

export async function actOnSubscribe(
  kit: Kit,
  holder: string,
  personId: string | null,
  name: string,
  email: string,
  answer: string,
): Promise<string> {
  let out = answer;
  for (const m of [...answer.matchAll(SUB_MARK)]) {
    if (personId === null) {
      out = out.replace(
        m[0],
        "\n(Please sign in first to subscribe: needpedia.org/accounts/sign-in)\n",
      );
      continue;
    }
    const parts: string[] = [];
    let total = 0;
    for (const bit of (m[1] ?? "").split(/[;,]/)) {
      const f = /^\s*(space|ai)\s*(1|5)\s*=\s*(\d{1,2})\s*$/i.exec(bit);
      if (f === null) continue;
      const w = (f[1] ?? "").toLowerCase() === "ai" ? "ai" : "space";
      const price = f[2] === "5" ? 5 : 1;
      const n = Math.min(20, Number(f[3]));
      if (n === 0) continue;
      const a = SUB_AMOUNTS[w];
      parts.push(`${n} x $${price} ${a.word} (${a[price]} more each)`);
      total += n * price;
    }
    if (parts.length === 0) {
      out = out.replace(m[0], "");
      continue;
    }
    const plan = `${parts.join(", ")}: $${total} a month`;
    const said = await supportAsked(kit, holder, personId, name, email, {
      kind: "plan",
      email: "",
      said: "",
      plan,
    });
    const told = said.startsWith("Thank you")
      ? `\n(Subscription request sent: ${plan}. We'll email you to set it up.)\n`
      : `\n(${said})\n`;
    out = out.replace(m[0], told);
  }
  return out;
}

// A round choice drawn as a pill; the real round button stays for keyboards and screen readers.
function Pill(props: { name: string; value: string; label: string; checked?: boolean }) {
  return (
    <label class="support-pill">
      <input type="radio" name={props.name} value={props.value} checked={props.checked === true} />
      <span>{props.label}</span>
    </label>
  );
}

// One company mark in the "we accept" row, with its name for screen readers and on hover.
function Mark(props: { icon: string; label: string }) {
  return (
    <span class={`support-mark support-mark-${props.icon}`} title={props.label}>
      <Icon name={props.icon} label={props.label} />
    </span>
  );
}

// A big link out to a giving page. Addresses come only from DONATE_LINKS.
function GoButton(props: { href: string; label: string; icon?: string }) {
  return (
    <a class="button button-main support-go" href={props.href} rel="noopener">
      {props.icon === undefined ? null : <Icon name={props.icon} />}
      <span>{props.label}</span>
    </a>
  );
}

// One tile, a full-width row: icon, words, then what to press (LNP43, Tony: "Let's make all
// these tiles horizontal").
function Tile(props: {
  id: string;
  icon: string;
  title: string;
  tag?: string;
  action?: unknown;
  post?: boolean;
  children?: unknown;
}) {
  const inside = [
    <div class="support-card-body">
      <div class="support-card-top">
        <h2>{props.title}</h2>
        {props.tag === undefined ? null : <span class="support-tag">{props.tag}</span>}
      </div>
      {props.children}
    </div>,
    props.action === undefined ? null : <div class="support-card-act">{props.action}</div>,
  ];
  return (
    <section class="support-card" id={props.id}>
      <span class="support-card-icon">
        <Icon name={props.icon} />
      </span>
      {props.post === true ? (
        <form class="support-card-form" method="post" action="/assistants/support">
          {inside}
        </form>
      ) : (
        inside
      )}
    </section>
  );
}

export function SupportPage(props: { signedIn: boolean; email: string; note: string }) {
  const s = SUB_AMOUNTS;
  return (
    <div class="support-page">
      <div class="support-hero">
        <p class="support-kicker">A free, open-source nonprofit</p>
        <h1>Support Needpedia</h1>
        <p class="support-lead">
          People have good ideas for all kinds of things, but alone they usually won&#39;t manage to
          make their ideas a reality. With an archive for all the best ideas on Earth, packed full
          of support tools, we can make it incredibly easy to help each other, organize, and find
          solutions to the problems we&#39;re facing.
        </p>
        <p class="support-sub">
          So far Needpedia has been paid for mostly out of its founder&#39;s own pocket. Every bit
          helps keep it fast, free and independent. We&#39;re very grateful for any support you can
          give.
        </p>
      </div>
      {props.note === "" ? null : <p class="notice support-note">{props.note}</p>}

      <div class="support-ways">
        <Tile
          id="subscribe"
          icon="heart"
          title="Subscribe to Needpedia"
          tag="$1 or $5 a month"
          post={props.signedIn}
          action={
            props.signedIn ? (
              <div class="support-buttons">
                <Button label="$1 a month" name="kind" value="sub1" />
                <Button label="$5 a month" name="kind" value="sub5" />
              </div>
            ) : (
              <a class="button button-main" href="/accounts/sign-in">
                Sign in to subscribe
              </a>
            )
          }
        >
          <p>
            We provide users as much as we can, but with our limited resources they can run out
            pretty quickly. If you or your community needs more resources, feel free to subscribe
            for more.
          </p>
          <p class="support-small">
            Each $1 a month adds {s.space[1]} of server space or {s.ai[1]} AI credits; each $5 a
            month adds {s.space[5]} or {s.ai[5]}. Add as many as you like, one at a time, or ask
            Yvonne to put a few together for you.
          </p>
          {props.signedIn ? (
            <div class="support-pills" role="radiogroup" aria-label="Subscribe for">
              <Pill name="want" value="space" label="Server space" checked />
              <Pill name="want" value="ai" label="AI credits" />
            </div>
          ) : (
            <p class="support-small">
              <a href="/accounts/sign-in">Sign in</a> to subscribe, or tell us in the box below.
            </p>
          )}
        </Tile>

        <Tile
          id="donate"
          icon="fa-paypal"
          title="Donate with PayPal"
          tag="Fastest"
          action={<GoButton href={DONATE_LINKS.paypal} label="Donate with PayPal" />}
        >
          <p>Quick and simple. No PayPal account needed.</p>
          <div class="support-accept">
            <span class="support-accept-label">We accept</span>
            <Mark icon="fa-paypal" label="PayPal" />
            <Mark icon="fa-cc-visa" label="Visa" />
            <Mark icon="fa-cc-mastercard" label="Mastercard" />
            <Mark icon="fa-cc-amex" label="American Express" />
            <Mark icon="fa-cc-discover" label="Discover" />
            <Mark icon="fa-cc-apple-pay" label="Apple Pay" />
          </div>
        </Tile>

        <Tile
          id="tax-deductible"
          icon="university"
          title="Give tax-deductibly"
          tag="501(c)(3)"
          action={<GoButton href={DONATE_LINKS.taxfree} label="Make a tax-deductible donation" />}
        >
          <p>
            Give through our fiscal sponsor, The Know Agenda Foundation, a 501(c)(3) that helps
            young nonprofits and innovators in humanitarian tech. A portion of every donation made
            through their page also supports their work.
          </p>
        </Tile>

        <Tile
          id="patreon"
          icon="fa-patreon"
          title="Join us on Patreon"
          action={
            <GoButton href={DONATE_LINKS.patreon} label="Support us on Patreon" icon="fa-patreon" />
          }
        >
          <p>
            Back Needpedia on Patreon. We&#39;re using it to raise funding too, so every patron
            helps us grow.
          </p>
        </Tile>

        <Tile
          id="help"
          icon="users"
          title="Donate time instead"
          action={
            <a class="button button-main" href="/AI" data-open-helper="yes">
              Ask Yvonne about tasks
            </a>
          }
        >
          <p>
            We post tasks that we need help with. Feel free to simply let our AI know you want to
            find one that works for you.
          </p>
        </Tile>
      </div>

      <section class="support-tell" id="tell-us">
        <h2>Let us know</h2>
        <p class="support-small">
          Questions, or want to give or help? Tell us here and it reaches us right away, or write to{" "}
          <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
        </p>
        <form class="support-form" method="post" action="/assistants/support">
          <fieldset>
            <legend>I&#39;d like to</legend>
            <div class="support-pills">
              <Pill name="kind" value="paypal" label="Donate through PayPal" checked />
              <Pill name="kind" value="taxfree" label="Give tax-deductibly (501(c)(3))" />
              <Pill name="kind" value="patreon" label="Join on Patreon" />
              <Pill name="kind" value="help" label="Help another way" />
            </div>
          </fieldset>
          <label class="field">
            <span>Your email{props.signedIn ? " (we have it; change it if you like)" : ""}</span>
            <input type="email" name="email" value={props.email} autocomplete="email" />
          </label>
          <label class="field">
            <span>Anything you&#39;d like to tell us (optional)</span>
            <textarea name="said" rows={4} maxlength={2000}></textarea>
          </label>
          <Button label="Let us know" />
        </form>
      </section>
      <script src={`/browser/support-page.js?v=${STAMP}`} defer></script>
    </div>
  );
}
