// Supporting Needpedia (LNP42e), at /support (also /donate). Tony: "we should also give users an
// option to subscribe for 1 or 5 dollars a month and I'll get an alert so I can set that system
// up for them." "for now we'll have the link go to a placeholder post thanking them for their
// interests, mentioning we have paypal and a 501c3 option, and to let us know. Instead of giving
// them an email and hopin they use it, I wanna provide the email and a box that let's them just
// notify us directly. That's something I'll wanna know about immediately on my computer and via
// phone notification app." Each press becomes a phone alert (and shows on the Activity page).
import type { Kit } from "../../core/room-kit/offers.ts";
import { newId } from "../../core/ids/offers.ts";
import { Button, Hidden } from "../../theme/offers.tsx";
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
  donate: "would like to donate",
  help: "would like to help in another way",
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
  form: { kind: string; email: string; said: string },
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
  const said = form.said.trim().slice(0, 2000);
  await kit.db.sql`
    insert into assistants_support (id, holder, kind, email, said)
    values (${newId()}, ${holder}, ${kind}, ${email}, ${said})`;
  const who = personId === null ? `A visitor (${email})` : `${name} (${email || "no email"})`;
  const words = `Support: ${who} ${KIND_WORDS[kind] ?? "would like to help"}.`;
  await kit.events.emit("assistants.support", { personId, throughAssistant: false }, null, {
    said: said === "" ? words : `${words} They said: ${said.slice(0, 300)}`,
    link: "/phone-alerts/activity",
  });
  return kind === "sub1" || kind === "sub5"
    ? "Thank you! Tony will set up your subscription and write to you soon."
    : "Thank you! We got your note and will write back soon.";
}

function Choice(props: { kind: string; label: string; checked?: boolean }) {
  return (
    <label class="support-choice">
      <input type="radio" name="kind" value={props.kind} checked={props.checked === true} />{" "}
      {props.label}
    </label>
  );
}

export function SupportPage(props: { signedIn: boolean; email: string; note: string }) {
  return (
    <div class="support-page">
      <h1>Support Needpedia</h1>
      <p>
        Thank you for your interest! Needpedia is a free, open-source nonprofit project, paid for so
        far mostly out of its founder&#39;s own pocket. Every bit helps keep it fast, free and
        independent.
      </p>
      {props.note === "" ? null : <p class="notice support-note">{props.note}</p>}
      <section class="support-part" id="subscribe">
        <h2>Subscribe</h2>
        <p>
          $1 or $5 a month. Press one and we&#39;ll set it up with you (we&#39;re doing this by hand
          for now, so it may take a day or two).
        </p>
        {props.signedIn ? (
          <div class="support-buttons">
            <form method="post" action="/assistants/support">
              <Hidden name="kind" value="sub1" />
              <Button label="$1 a month" />
            </form>
            <form method="post" action="/assistants/support">
              <Hidden name="kind" value="sub5" />
              <Button label="$5 a month" />
            </form>
          </div>
        ) : (
          <p>
            <a href="/accounts/sign-in">Sign in</a> to subscribe, or use the box below.
          </p>
        )}
      </section>
      <section class="support-part" id="donate">
        <h2>Donate</h2>
        <p>Thank you! Two ways to give:</p>
        <ul class="support-links">
          <li>
            <a href={DONATE_LINKS.paypal} rel="noopener">
              Donate through PayPal
            </a>{" "}
            (a card, debit or Apple Pay works too, no PayPal account needed)
          </li>
          <li>
            <a href={DONATE_LINKS.taxfree} rel="noopener">
              Make a tax-deductible donation
            </a>{" "}
            through our fiscal sponsor, The Know Agenda Foundation, a 501(c)(3)
          </li>
        </ul>
        <p>
          Questions, or want to help another way? Write to{" "}
          <a href={`mailto:${CONTACT}`}>{CONTACT}</a> or tell us here:
        </p>
        <form class="support-form" method="post" action="/assistants/support">
          <fieldset>
            <legend>I&#39;d like to</legend>
            <Choice kind="paypal" label="Donate through PayPal" checked />
            <Choice kind="taxfree" label="Make a tax-deductible donation (501(c)(3))" />
            <Choice
              kind="help"
              label="Help another way (funding ideas, editing, spreading the word)"
            />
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
