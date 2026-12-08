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

const PICTURES = ["logo", "founder", "engineer", "lotte", "florence"];

export const room: Room = {
  key: "site-pages",
  mount(router, kit) {
    // The About Us pictures, put in the copy's files by tools/site-pictures.ts.
    router.get("/picture/:name", async (c) => {
      const name = c.req.param("name");
      if (!PICTURES.includes(name)) return c.notFound();
      const file = await kit.files.get(`site-pages/${name}`);
      if (file === null) return c.notFound();
      return c.body(new Uint8Array(file.bytes), 200, {
        "content-type": file.type,
        "cache-control": "public, max-age=86400",
      });
    });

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
