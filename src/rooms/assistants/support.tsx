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
import { Button, Icon } from "../../theme/offers.tsx";
import { DONATE_LINKS } from "../../core/adapters/offers.ts";

export const SUPPORT_ADDRESS = "/support";
const CONTACT = "Info@Needpedia.org";
// No flood: a few a person each hour, and a ceiling for everyone together.
const EACH_HOUR = 3;
const ALL_HOUR = 30;

const KIND_WORDS: Record<string, string> = {
  sub1: "wants to subscribe for $1 a month",
  sub5: "wants to subscribe for $5 a month",
  paypal: "would like to donate through PayPal",
  taxfree: "would like to make a tax-deductible donation (501(c)(3))",
  patreon: "would like to support us on Patreon",
  donate: "would like to donate",
  help: "would like to help in another way",
};

// What a subscription is for (Tony, LNP43: "extra server resources or AI tokens, (they can buy
// both but a lotta people are only gonna want one)").
const WANT_WORDS: Record<string, string> = {
  ai: "extra AI credits",
  server: "extra server resources",
  both: "extra AI credits and server resources",
};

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
  form: { kind: string; email: string; said: string; want?: string },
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
  const sub = kind === "sub1" || kind === "sub5";
  const want = sub ? WANT_WORDS[form.want ?? ""] : undefined;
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
    ? "Thank you! Tony will set up your subscription and write to you soon."
    : "Thank you! We got your note and will write back soon.";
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

function Card(props: {
  id: string;
  icon: string;
  title: string;
  tag?: string;
  children?: unknown;
}) {
  return (
    <section class="support-card" id={props.id}>
      <div class="support-card-top">
        <span class="support-card-icon">
          <Icon name={props.icon} />
        </span>
        <h2>{props.title}</h2>
        {props.tag === undefined ? null : <span class="support-tag">{props.tag}</span>}
      </div>
      {props.children}
    </section>
  );
}

export function SupportPage(props: { signedIn: boolean; email: string; note: string }) {
  return (
    <div class="support-page">
      <header class="support-hero">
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
      </header>
      {props.note === "" ? null : <p class="notice support-note">{props.note}</p>}

      <div class="support-ways">
        <Card id="subscribe" icon="heart" title="Subscribe to Needpedia" tag="$1 or $5 a month">
          <p>
            Get extra AI credits or extra server resources each month. Most people want one; you can
            have both.
          </p>
          {props.signedIn ? (
            <form class="support-sub-form" method="post" action="/assistants/support">
              <div class="support-pills" role="radiogroup" aria-label="Subscribe for">
                <Pill name="want" value="ai" label="AI credits" checked />
                <Pill name="want" value="server" label="Server resources" />
                <Pill name="want" value="both" label="Both" />
              </div>
              <div class="support-buttons">
                <Button label="$1 a month" name="kind" value="sub1" />
                <Button label="$5 a month" name="kind" value="sub5" />
              </div>
              <p class="support-small">
                We set these up by hand for now, so it may take a day or two.
              </p>
            </form>
          ) : (
            <p class="support-small">
              <a href="/accounts/sign-in">Sign in</a> to subscribe, or tell us in the box below.
            </p>
          )}
        </Card>

        <Card id="donate" icon="fa-paypal" title="Donate with PayPal" tag="Fastest">
          <p>Quick and simple. No PayPal account needed.</p>
          <p class="support-accept-label">We accept</p>
          <div class="support-accept">
            <Mark icon="fa-paypal" label="PayPal" />
            <Mark icon="fa-cc-visa" label="Visa" />
            <Mark icon="fa-cc-mastercard" label="Mastercard" />
            <Mark icon="fa-cc-amex" label="American Express" />
            <Mark icon="fa-cc-discover" label="Discover" />
            <Mark icon="fa-cc-apple-pay" label="Apple Pay" />
          </div>
          <GoButton href={DONATE_LINKS.paypal} label="Donate with PayPal" />
        </Card>

        <Card id="tax-deductible" icon="university" title="Give tax-deductibly" tag="501(c)(3)">
          <p>
            Give through our fiscal sponsor, The Know Agenda Foundation, a 501(c)(3) nonprofit. They
            are a really cool organization we&#39;re proud to be associated with. A portion of every
            donation made through their page also goes toward helping them.
          </p>
          <GoButton href={DONATE_LINKS.taxfree} label="Make a tax-deductible donation" />
        </Card>

        <Card id="patreon" icon="fa-patreon" title="Join us on Patreon">
          <p>
            Back Needpedia on Patreon. We&#39;re using it to raise funding too, so every patron
            helps us grow.
          </p>
          <GoButton href={DONATE_LINKS.patreon} label="Support us on Patreon" icon="fa-patreon" />
        </Card>
      </div>

      <section class="support-help" id="help">
        <span class="support-card-icon">
          <Icon name="users" />
        </span>
        <div>
          <h2>No money to spare? You can still help a lot.</h2>
          <p>
            We need lots of help with all kinds of things: editing, spreading the word, social
            media, finding funding that fits our values, and more. We have tasks posted. Ask Yvonne,
            our AI helper, what needs doing.
          </p>
          <a class="button button-plain" href="/AI">
            Ask Yvonne about tasks
          </a>
        </div>
      </section>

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
    </div>
  );
}
