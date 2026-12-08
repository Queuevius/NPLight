// Room 23: Site pages. The old site's pages linked from its footer: Contact Us, About Us, Terms
// of Service, Privacy and Careers, with the old words. Open to everyone, signed in or not.
import type { Room } from "../../core/room-kit/offers.ts";
import { ABOUT_TEXT, CAREERS_TEXT, PRIVACY_TEXT, TERMS_TEXT } from "../../core/adapters/offers.ts";
import { screen } from "../accounts/offers.tsx";

const CONTACT_TEXT =
  "<p>You can reach us directly at Needpedia@gmail.com or by finding us on Facebook and other " +
  "social media sites.</p>";

// Address here, the old heading, the words, and whether the words are centred (as on the old
// Contact Us page).
const PAGES: [string, string, string, boolean][] = [
  ["contact", "Contact Us", CONTACT_TEXT, true],
  ["about", "About Needpedia", ABOUT_TEXT, false],
  ["terms", "Terms of Service", TERMS_TEXT, false],
  ["privacy", "Privacy Policy", PRIVACY_TEXT, false],
  ["careers", "Careers at Needpedia", CAREERS_TEXT, false],
];

export const room: Room = {
  key: "site-pages",
  mount(router, kit) {
    for (const [path, heading, words, centred] of PAGES) {
      router.get(`/${path}`, (c) =>
        screen(
          c,
          kit,
          heading,
          <div class="site-page">
            <h1 class="center">
              <b>{heading}</b>
            </h1>
            <div
              class={centred ? "card site-page-words center" : "card site-page-words"}
              dangerouslySetInnerHTML={{ __html: words }}
            />
          </div>,
        ),
      );
    }
  },
};
