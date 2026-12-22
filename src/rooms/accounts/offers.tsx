// Room 1: Accounts. Sign up, sign in and sign out, and each person's public name.
// The name is a full name, as on the old site ("Full Name"): capitals and spaces are fine.
import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { newSecret, secretHash, visitorId, whoIs, type Change } from "../../core/auth/offers.ts";
import { newId } from "../../core/ids/offers.ts";
import { isEmailAddress, phoneNumber } from "../../core/adapters/offers.ts";
import { actorOf, allowed, levelOf } from "../../core/permissions/offers.ts";
import { Field, Icon, LinkButton, Page, STAMP } from "../../theme/offers.tsx";
import { unreadCount } from "../notifications/offers.tsx";
import { actingGroup, groupsOf } from "../groups/offers.tsx";
import { chatMenu, personScreen, profileSidebar } from "../messages/offers.tsx";
import { toPostHtml } from "../../core/post-text/offers.ts";
import { TourPanel, TutorialPopUp, tourStepFor, tutorialFor } from "../onboarding/offers.tsx";

// A full name as typed, with runs of spaces made one, or null when it can't be one.
export function cleanName(raw: string): string | null {
  const name = raw.replace(/\s+/g, " ").trim();
  return name.length >= 1 && name.length <= 100 && !/[<>@,/]/.test(name) ? name : null;
}

// The old site's password rule (users.password_complexity, and Devise's 6 to 128 letters),
// with its words. Null when the password is fine.
export function passwordProblem(password: string): string | null {
  if (password.length < 6) return "Password is too short (minimum is 6 characters)";
  if (password.length > 128) return "Password is too long (maximum is 128 characters)";
  const ok = /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password);
  if (!ok || !/[#?!@$%^&*_-]/.test(password))
    return (
      "Password Complexity requirement not met. Please use: 1 uppercase, 1 lowercase, 1 digit " +
      "and 1 special character"
    );
  return null;
}

// Whether someone else already goes by this name (capitals not counted).
async function nameTaken(db: Database, name: string, personId: string | null): Promise<boolean> {
  const rows = await db.sql`
    select 1 from accounts_people where lower(name) = lower(${name}) and person_id <> ${personId ?? ""}
  `;
  return rows.length > 0;
}

// The old site's pictures for someone with no picture of their own. On their Wall: a man in a
// suit (its img_avatar picture). Everywhere else: a grey square with a white head (profile).
const SUIT_FACE = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">',
  '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">',
  '<stop offset="0" stop-color="#4c8daf"/><stop offset="1" stop-color="#2f6c86"/></linearGradient></defs>',
  '<rect width="500" height="500" fill="url(#g)"/>',
  '<path d="M 320 80 L 500 260 V 500 H 330 V 300 Z" fill="#275d71" opacity="0.8"/>',
  '<path d="M 30 500 C 40 420 60 380 100 365 L 185 330 H 315 L 400 365 C 440 380 460 420 470 500 Z" fill="#555"/>',
  '<path d="M 180 326 H 320 L 300 425 L 250 500 L 200 425 Z" fill="#fff"/>',
  '<path d="M 185 250 H 315 V 326 L 250 372 L 185 326 Z" fill="#fdd2a8"/>',
  '<path d="M 222 383 L 250 372 L 278 383 L 270 408 H 230 Z M 232 408 H 268 L 280 500 H 220 Z" fill="#a458a2"/>',
  '<path d="M 180 328 L 140 346 L 162 418 L 146 430 L 232 500 H 245 L 200 412 Z" fill="#484848"/>',
  '<path d="M 320 328 L 360 346 L 338 418 L 354 430 L 268 500 H 255 L 300 412 Z" fill="#484848"/>',
  '<ellipse cx="155" cy="215" rx="15" ry="32" fill="#fdd2a8"/>',
  '<ellipse cx="345" cy="215" rx="15" ry="32" fill="#fdd2a8"/>',
  '<path d="M 158 185 C 158 95 342 95 342 185 C 342 255 318 298 282 314 C 262 322 238 322 218 314',
  ' C 182 298 158 255 158 185 Z" fill="#fdd2a8"/>',
  '<path d="M 152 200 C 140 110 185 66 250 66 C 318 66 362 108 348 200 L 336 175 C 330 158 318 150 300 155',
  ' C 270 165 235 150 210 128 C 185 140 170 165 165 200 Z" fill="#454545"/>',
  "</svg>",
].join("");
const GREY_FACE = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">',
  '<rect width="400" height="400" fill="#c5c5c5"/>',
  '<ellipse cx="200" cy="540" rx="185" ry="240" fill="#fff"/>',
  '<circle cx="200" cy="172" r="128" fill="#c5c5c5"/><circle cx="200" cy="172" r="116" fill="#fff"/>',
  "</svg>",
].join("");

// The address of a person's picture: their own, or the old site's picture for none.
export function pictureAddress(personId: string, onWall = false): string {
  return `/accounts/picture/${encodeURIComponent(personId)}${onWall ? "?wall=1" : ""}`;
}

// A person's picture, for any page that shows people.
export function PersonPicture(props: { personId: string; cls?: string; onWall?: boolean }) {
  return (
    <img
      class={props.cls ?? "person-picture"}
      src={pictureAddress(props.personId, props.onWall === true)}
      alt="Avatar"
      loading="lazy"
    />
  );
}

// The most pictures one person's album keeps, and the most added in one go.
const MAX_ALBUM = 500;
const MAX_ADDED = 20;

// The longest About text kept.
const MAX_ABOUT = 20000;

// A day as the old About page writes it: day.month.year.
function dayOf(d: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(d.getUTCDate())}.${two(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

// The biggest picture kept, as on the old site's other picture boxes.
const MAX_PICTURE_BYTES = 5 * 1024 * 1024;

// The kind of picture file, read from its first bytes, or null when it is not JPEG or PNG.
function pictureType(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return "image/png";
  return null;
}

// The public name of a person, or null when they have none.
export async function nameOf(db: Database, personId: string): Promise<string | null> {
  const rows = await db.sql<{ name: string; gone: boolean }[]>`
    select name, deleted_at is not null as gone from accounts_people where person_id = ${personId}
  `;
  const row = rows[0];
  if (row === undefined) return null;
  return row.gone ? "Deleted account" : row.name;
}

// A person's name and the ID they have on the old site (uuid), for another instance's program.
export async function personForElsewhere(
  db: Database,
  personId: string,
): Promise<{ name: string; uuid: string | null }> {
  const rows = await db.sql<{ name: string; old_uuid: string | null }[]>`
    select name, old_uuid from accounts_people where person_id = ${personId}`;
  return { name: rows[0]?.name ?? "Needpedia person", uuid: rows[0]?.old_uuid ?? null };
}

// The person an address's ?uuid= means: their ID here, or the ID they had on needpedia.org.
export async function personIdFor(db: Database, uuid: string): Promise<string | null> {
  const rows = await db.sql<{ person_id: string }[]>`
    select person_id from accounts_people where person_id = ${uuid} or old_uuid = ${uuid} limit 1
  `;
  return rows[0]?.person_id ?? null;
}

// A person whose posts come from another Needpedia instance (such as the old site): found by
// the ID they have there (uuid), or added with ID and NAME. They get no sign-in here: their
// account lives on their own instance. Gives their ID here.
export async function personFromAfar(
  db: Database,
  p: { uuid: string; id: string; name: string },
): Promise<string> {
  if (p.uuid !== "") {
    const found = await personIdFor(db, p.uuid);
    if (found !== null) return found;
  }
  const have = await db.sql<{ person_id: string }[]>`
    select person_id from accounts_people where person_id = ${p.id}`;
  if (have[0] !== undefined) return have[0].person_id;
  const want = p.name.trim().slice(0, 60) || "person";
  let name = want;
  for (
    let n = 2;
    (await db.sql`select 1 from accounts_people where name = ${name}`).length > 0;
    n++
  )
    name = `${want} ${n}`;
  await db.sql`
    insert into accounts_people (person_id, name, old_uuid)
    values (${p.id}, ${name}, ${p.uuid === "" ? null : p.uuid})
    on conflict do nothing`;
  return p.id;
}

// Folds one account into another (LNP50e: the old site's Jolty into Jolty): the old site's ID
// moves over, so the bridge brings that account's posts to the one kept, and the other account
// is marked deleted (no longer found in People search). Its rooms move its own things first.
export async function foldPerson(db: Database, fromId: string, intoId: string): Promise<void> {
  const rows = await db.sql<{ old_uuid: string | null }[]>`
    select old_uuid from accounts_people where person_id = ${fromId}`;
  const uuid = rows[0]?.old_uuid ?? null;
  await db.sql`
    update accounts_people set old_uuid = null, deleted_at = coalesce(deleted_at, now())
    where person_id = ${fromId}`;
  if (uuid !== null)
    await db.sql`
      update accounts_people set old_uuid = ${uuid} where person_id = ${intoId} and old_uuid is null`;
}

// Sets a person's profile picture from its bytes (Jolty's, LNP50); null when done, else why
// not. The old picture's file goes.
export async function setPersonPicture(
  kit: Kit,
  personId: string,
  bytes: Uint8Array,
): Promise<string | null> {
  const type = pictureType(bytes);
  if (type === null || bytes.length > MAX_PICTURE_BYTES)
    return "The picture must be a JPEG or PNG of 5 MB or less";
  const old = await kit.db.sql<{ file_key: string }[]>`
    select file_key from accounts_pictures where person_id = ${personId}
  `;
  const key = `accounts/${personId}/${newId()}`;
  await kit.files.put(key, { bytes, type });
  await kit.db.sql`delete from accounts_pictures where person_id = ${personId}`;
  await kit.db.sql`
    insert into accounts_pictures (person_id, file_key, file_type)
    values (${personId}, ${key}, ${type})
  `;
  for (const o of old) await kit.files.remove(o.file_key);
  return null;
}

// A person's profile picture file (Jolty's goes with its posts, LNP50); null for none.
export async function personPictureFile(
  kit: Kit,
  personId: string,
): Promise<{ bytes: Uint8Array; type: string } | null> {
  const rows = await kit.db.sql<{ file_key: string }[]>`
    select file_key from accounts_pictures where person_id = ${personId}
  `;
  const key = rows[0]?.file_key;
  return key === undefined ? null : kit.files.get(key);
}

// Every person's ID and name, by name, for the admin pages' User pickers.
export async function everyone(db: Database): Promise<{ personId: string; name: string }[]> {
  const rows = await db.sql<{ person_id: string; name: string }[]>`
    select person_id, name from accounts_people order by lower(name), person_id limit 100000
  `;
  return rows.map((r) => ({ personId: r.person_id, name: r.name }));
}

// One person's details for the admin Users show page: their name, About text, Location, the
// day their account began, whether it was deleted, their old needpedia.org ID, and their level.
export async function personDetails(
  db: Database,
  personId: string,
): Promise<{
  personId: string;
  name: string;
  about: string;
  location: string;
  joinedAt: Date | null;
  deleted: boolean;
  oldUuid: string | null;
  comment: string;
  level: string;
} | null> {
  const rows = await db.sql<
    {
      person_id: string;
      name: string;
      about: string;
      location: string;
      joined_at: Date | null;
      deleted: boolean;
      old_uuid: string | null;
      comment: string;
    }[]
  >`
    select person_id, name, about, location, joined_at, deleted_at is not null as deleted,
      old_uuid, comment
    from accounts_people where person_id = ${personId}
  `;
  const row = rows[0];
  if (row === undefined) return null;
  return {
    personId: row.person_id,
    name: row.name,
    about: row.about,
    location: row.location,
    joinedAt: row.joined_at,
    deleted: row.deleted,
    oldUuid: row.old_uuid,
    comment: row.comment,
    level: await levelOf(db, row.person_id),
  };
}

// Sets the admin's note about one person, as the old Comment form did.
export async function setPersonComment(
  db: Database,
  personId: string,
  comment: string,
): Promise<boolean> {
  const rows = await db.sql<{ person_id: string }[]>`
    update accounts_people set comment = ${comment.slice(0, 1000)}
    where person_id = ${personId} returning person_id
  `;
  return rows.length > 0;
}

// People whose name has these letters in it, as the old site's People search. At most 200.
// Deleted accounts are left out (LNP50e).
export async function peopleMatching(
  db: Database,
  words: string,
): Promise<{ personId: string; name: string }[]> {
  const like = `%${words.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  const rows = await db.sql<{ person_id: string; name: string }[]>`
    select person_id, name from accounts_people
    where name ilike ${like} and deleted_at is null order by name limit 200
  `;
  return rows.map((r) => ({ personId: r.person_id, name: r.name }));
}

// The person who goes by this name, or null. Names copied over from the old site can have
// capitals and spaces, such as "Tony B", so any name is looked up as it is.
// A name made fit for a fediverse account: small letters, digits and _, at most 24 long, so a
// number can be added when the name is taken.
export function fediverseBase(name: string): string {
  const b = name
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24)
    .replace(/_+$/, "");
  return b === "" ? "person" : b;
}

// The person's fediverse account name, made the first time it is needed. Null for a deleted
// account or nobody.
export async function fediverseName(db: Database, personId: string): Promise<string | null> {
  const read = async () =>
    (
      await db.sql<{ name: string; fedi_name: string | null; gone: boolean }[]>`
        select name, fedi_name, deleted_at is not null as gone
        from accounts_people where person_id = ${personId}`
    )[0];
  const row = await read();
  if (row === undefined || row.gone) return null;
  if (row.fedi_name !== null) return row.fedi_name;
  const base = fediverseBase(row.name);
  for (let n = 1; n <= 200; n++) {
    const pick = n === 1 ? base : `${base}_${n}`;
    try {
      const done = await db.sql`
        update accounts_people set fedi_name = ${pick}
        where person_id = ${personId} and fedi_name is null
          and not exists (select 1 from accounts_people o where o.fedi_name = ${pick})`;
      if (done.count > 0) return pick;
    } catch {
      // Someone else took it at the same moment: try the next.
    }
    const now = await read();
    if (now?.fedi_name !== null && now?.fedi_name !== undefined) return now.fedi_name;
  }
  return null;
}

// The person with this fediverse account name. A person who has not needed one yet but whose
// name would make it gets it now, so they can be found before they ever post.
export async function personByFediverseName(
  db: Database,
  fediName: string,
): Promise<{ personId: string; name: string } | null> {
  if (!/^[a-z0-9_]{1,30}$/.test(fediName)) return null;
  const rows = await db.sql<{ person_id: string; name: string }[]>`
    select person_id, name from accounts_people
    where fedi_name = ${fediName} and deleted_at is null`;
  const row = rows[0];
  if (row !== undefined) return { personId: row.person_id, name: row.name };
  // Names that could make it: the same words with anything else between and around them (a
  // name cut short to 24 letters may go on).
  const words = fediName.split("_").join("[^a-z0-9]+");
  const namePattern = `^[^a-z0-9_]*${words}${fediName.length >= 24 ? "" : "[^a-z0-9_]*$"}`;
  const waiting = await db.sql<{ person_id: string; name: string }[]>`
    select person_id, name from accounts_people
    where fedi_name is null and deleted_at is null
      and lower(name) ~ ${namePattern}
    order by person_id limit 20`;
  for (const w of waiting) {
    if (fediverseBase(w.name) !== fediName) continue;
    if ((await fediverseName(db, w.person_id)) === fediName)
      return { personId: w.person_id, name: w.name };
  }
  return null;
}

export async function personNamed(
  db: Database,
  name: string,
): Promise<{ personId: string; name: string } | null> {
  if (name === "" || name.length > 200) return null;
  const rows = await db.sql<{ person_id: string; name: string }[]>`
    select person_id, name from accounts_people where name = ${name}
  `;
  const row = rows[0];
  return row === undefined ? null : { personId: row.person_id, name: row.name };
}

export type BarInfo = {
  name: string | null;
  unread?: number;
  admin?: "admin" | "master_admin" | null;
  groups?: { id: string; name: string }[];
  acting?: string | null;
  here?: string;
  // The address the butler button's AI helper opens, or none to leave the button out.
  helper?: string;
  // The chat button and its conversations, for a signed-in person.
  chat?: Child;
};

// The token the outside AI helper knows a person by, as the old site's user_token: the
// person's ID, or for a visitor an ID kept in their browser.
export function helperToken(c: Context, personId: string | null): string {
  return personId ?? visitorId(c);
}

// The AI helper's address. This copy's own helper (the assistants room) unless a setting names
// an outside one; an outside one gets the old site's settings: the token, and firsttime for a
// signed-in person. In the bar, the helper is told which post the page shows, as on the old site.
export function helperAddress(
  kit: Kit,
  token: string,
  signedIn: boolean,
  inBar: boolean,
  post = "",
): string {
  const base = signedIn ? kit.chatbot.member : kit.chatbot.guest;
  if (base === "") {
    if (!inBar) return "/AI";
    const own = new URLSearchParams({ sidebar: "false" });
    if (post !== "") own.set("post", post);
    return `/assistants/chat?${own.toString()}`;
  }
  const q = new URLSearchParams({ user_token: token });
  if (inBar) q.set("sidebar", "false");
  if (signedIn) q.set("firsttime", "true");
  return `${base}?${q.toString()}`;
}

function Helper(props: { frame: string; signedIn: boolean }) {
  return (
    <li>
      <details class="drop" id="helper-drop">
        <summary title="AI helper">
          <Icon name="butler" label="AI helper" size="big" />
        </summary>
        <div class="drop-menu helper-menu">
          {props.signedIn && !props.frame.startsWith("/assistants/chat") ? (
            <div class="helper-see-all">
              <a class="text-main small" href="/AI">
                See All
              </a>
            </div>
          ) : null}
          <iframe class="helper-frame" src={props.frame} title="AI helper" loading="lazy"></iframe>
        </div>
      </details>
      <script src={`/browser/keep-place.js?v=${STAMP}`} defer></script>
    </li>
  );
}

// The old site's map picture in the bar: the world map of Geomaxing posts.
function MapLink() {
  return (
    <li>
      <a href="/posts/geo_maxing_posts" title="Map">
        <Icon name="map-small" label="Map" size="big" />
      </a>
    </li>
  );
}

// The white bar of icons along the top of every page, as on needpedia.org: home, search (for
// people signed in, as there), notifications, groups, and a menu for the account. People in
// groups pick who they speak for at the end of the bar.
export function Bar(props: BarInfo) {
  const groups = props.groups ?? [];
  return (
    <ul class="bar">
      <li>
        <a href="/" title="Home">
          <Icon name="home" label="Home" size="big" />
        </a>
      </li>
      {props.name === null ? null : (
        <li>
          <details class="drop">
            <summary title="Search">
              <Icon name="search" label="Search" size="big" />
            </summary>
            <div class="drop-menu">
              <form class="search" method="get" action="/posts">
                <input name="q" type="search" placeholder="Search or #tag" aria-label="Search" />
                <button class="button button-plain small" type="submit" title="Search">
                  Go
                </button>
              </form>
            </div>
          </details>
        </li>
      )}
      {props.name === null ? (
        <>
          <li>
            <a class="text-link" href="/accounts/sign-up">
              Sign Up
            </a>
          </li>
          <li>
            <a class="text-link" href="/accounts/sign-in">
              Login
            </a>
          </li>
          <MapLink />
          {props.helper === undefined ? null : <Helper frame={props.helper} signedIn={false} />}
        </>
      ) : (
        <>
          {props.chat ?? null}
          <MapLink />
          <li>
            <a href="/bartering" title="Time Bank">
              <Icon name="university" label="Time Bank" size="big" />
            </a>
          </li>
          <li>
            <a
              href="/notifications"
              title="Notifications"
              class={props.unread === undefined || props.unread === 0 ? "" : "unread"}
            >
              <Icon name="bell" label="Notifications" size="big" />
            </a>
          </li>
          <li>
            <a href="/groups" title="Groups">
              <Icon name="users" label="Groups" size="big" />
            </a>
          </li>
          {props.helper === undefined ? null : <Helper frame={props.helper} signedIn={true} />}
          <li>
            <details class="drop">
              <summary title="Account">
                <Icon name="rss" label="Account" size="big" />
                <span class="caret">&#9660;</span>
              </summary>
              <div class="drop-menu end">
                {props.admin === "master_admin" ? (
                  <a href="/master_admin">Master Admin Area</a>
                ) : null}
                {props.admin === "master_admin" || props.admin === "admin" ? (
                  <a href="/admin">Admin Area</a>
                ) : null}
                <a href="/posts/feed">{props.name}</a>
                <a href="/posts/new">Write a post</a>
                <hr />
                <form method="post" action="/accounts/sign-out">
                  <button class="as-link" type="submit">
                    Logout
                  </button>
                </form>
              </div>
            </details>
          </li>
          {groups.length === 0 ? null : (
            <li class="acting">
              <form method="post" action="/groups/act-as">
                <input type="hidden" name="back" value={props.here ?? "/posts"} />
                <select
                  name="group"
                  aria-label="Speak as"
                  onchange="this.form.submit()"
                  title="Who you post and comment as"
                >
                  <option value="" selected={props.acting === null}>
                    {props.name} (as individual)
                  </option>
                  {groups.map((g) => (
                    <option value={g.id} selected={props.acting === g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <noscript>
                  <button class="button button-plain small" type="submit">
                    Set
                  </button>
                </noscript>
              </form>
            </li>
          )}
        </>
      )}
    </ul>
  );
}

// The name of whoever is signed in on this request, or null.
export async function signedInName(c: Context, db: Database): Promise<string | null> {
  const who = whoIs(c);
  return who === null ? null : nameOf(db, who.personId);
}

// A whole page with the bar on top. A bare page lays out its own cards.
// ---- The one-time check before a first Have, Want or Time Bank post (owner's choice) ----

// The pages that need it, and where Not now goes from each.
const CHECKED_PAGES: { path: string; type?: string; leave: string }[] = [
  { path: "/posts/new", type: "have", leave: "/posts/have" },
  { path: "/posts/new", type: "want", leave: "/posts/want" },
  { path: "/bartering/gigs/new", leave: "/bartering" },
];

function checkedPage(path: string, type: string): { back: string; leave: string } | null {
  const hit = CHECKED_PAGES.find((p) => p.path === path && (p.type ?? "") === type);
  if (hit === undefined) return null;
  return {
    back: hit.type === undefined ? hit.path : `${hit.path}?type=${hit.type}`,
    leave: hit.leave,
  };
}

// Where a finished check goes back to: only one of the pages above.
function checkBack(raw: string): string {
  const [path, query] = raw.split("?");
  const type = new URLSearchParams(query ?? "").get("type") ?? "";
  return checkedPage(path ?? "", type)?.back ?? "/posts";
}

// Whether a person has passed the check.
export async function isChecked(db: Database, personId: string): Promise<boolean> {
  const rows = await db.sql`
    select 1 from accounts_checks where person_id = ${personId} and checked_at is not null
  `;
  return rows.length > 0;
}

// Whether a person must pass the check first. A copy that cannot send texts asks no one.
// Rooms that make these posts ask before saving.
export async function needsCheck(kit: Kit, personId: string): Promise<boolean> {
  return kit.texts.ready && !(await isChecked(kit.db, personId));
}

const CHECK_WORDS =
  "Before your first Have, Want or Time Bank post, we just need to make sure no one is using " +
  "Needpedia for anything unethical or illegal. If you see anything questionable on our " +
  "platform please immediately let us know.";
const CHECK_HOW =
  "We'll text a code to your phone, one time only. Your account is verified from then on.";

function PhoneForm(props: { back: string; leave: string }) {
  return (
    <form method="post" action="/accounts/check/send">
      <input type="hidden" name="back" value={props.back} />
      <div class="field quiet">
        <label for="field-phone">Phone number</label>
        <input
          id="field-phone"
          name="phone"
          type="tel"
          autocomplete="tel"
          placeholder="Phone number"
        />
      </div>
      <button class="button button-main" type="submit">
        Text me the code
      </button>{" "}
      <a href={props.leave}>Not now</a>
    </form>
  );
}

// The one-time notice (Tony, LNP24: "a 1 time pop up that asks the user if they're over 16 and
// informs them"): Yvonne reads everything, private messages too. It pops up on every page until
// the person answers. A first version for Tony to adjust.
async function needsRules(db: Database, personId: string): Promise<boolean> {
  const rows = await db.sql<{ rules_answer: string | null }[]>`
    select rules_answer from accounts_people where person_id = ${personId}`;
  const r = rows[0];
  return r !== undefined && r.rules_answer !== "ok";
}

// Shelved (Tony, LNP25: "Remove that pop up, I don't know how I want to inform people yet"):
// set to true to bring the notice back.
const RULES_POP_UP = false;

// Pages the notice links to, where it does not pop up over them.
const RULES_FREE =
  /^\/(?:rules|terms|privacy|site-pages\/(?:rules|terms|privacy)|accounts\/under-16)$/;

function RulesPopUp(props: { back: string }) {
  return (
    <div class="modal tutorial-pop-up" id="rulesModal" role="dialog" aria-label="Before you go on">
      <div class="modal-dialog">
        <div class="modal-body">
          <h5>Before you go on</h5>
          <p>Needpedia is for people 16 and over.</p>
          <p>
            Yvonne, Needpedia's AI helper, reads everything written on Needpedia, private messages
            included, except private posts and private groups, to help keep people safe. If she sees
            something that might hurt someone, she may remind you of the rules or let the site
            admins know. Obvious jokes are treated as jokes.
          </p>
          <p>
            <a href="/rules">Read the short rules</a>
          </p>
          <form method="post" action="/accounts/rules" class="row">
            <input type="hidden" name="back" value={props.back} />
            <button class="button button-main" type="submit" name="answer" value="ok">
              I'm 16 or over, got it
            </button>{" "}
            <button class="button button-plain" type="submit" name="answer" value="under-16">
              I'm under 16
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function CheckPopUp(props: { back: string; leave: string }) {
  return (
    <div class="modal tutorial-pop-up" id="checkModal" role="dialog" aria-label="One quick check">
      <div class="modal-dialog">
        <div class="tutorial-close">
          <a class="modal-close" href={props.leave} aria-label="Close" title="Close">
            &times;
          </a>
        </div>
        <div class="modal-body">
          <h5>One quick check</h5>
          <p>{CHECK_WORDS}</p>
          <p>{CHECK_HOW}</p>
          <PhoneForm back={props.back} leave={props.leave} />
        </div>
      </div>
    </div>
  );
}

// The code page. The box tells phones a texted code goes here, so they offer to fill it in.
function CheckForm(props: {
  back: string;
  leave: string;
  phone: string | null;
  note?: string | undefined;
}) {
  const note =
    props.note === undefined || props.note === "" ? null : <p class="notice">{props.note}</p>;
  if (props.phone === null)
    return (
      <div class="card auth-card">
        <h1 class="center">One quick check</h1>
        {note}
        <p>{CHECK_WORDS}</p>
        <p>{CHECK_HOW}</p>
        <PhoneForm back={props.back} leave={props.leave} />
      </div>
    );
  return (
    <div class="card auth-card">
      <h1 class="center">One quick check</h1>
      {note}
      <p class="center">We texted a code to {props.phone}. Your phone may fill it in for you.</p>
      <form method="post" action="/accounts/check">
        <input type="hidden" name="back" value={props.back} />
        <div class="field quiet">
          <label for="field-code">Code</label>
          <input
            id="field-code"
            name="code"
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            placeholder="Code"
            autofocus
          />
        </div>
        <button class="button button-main auth-submit" type="submit">
          Check my code
        </button>
      </form>
      <form method="post" action="/accounts/check/send" class="auth-links">
        <input type="hidden" name="back" value={props.back} />
        <input type="hidden" name="phone" value={props.phone} />
        <button class="as-link" type="submit">
          Send a new code
        </button>
      </form>
      <div class="auth-links">
        <a href={`/accounts/check?back=${encodeURIComponent(props.back)}&change=1`}>
          Use a different number
        </a>
      </div>
      <script src={`/browser/one-time-code.js?v=${STAMP}`} defer></script>
    </div>
  );
}

export async function screen(
  c: Context,
  kit: Kit,
  title: string,
  body: Child,
  opts: { bare?: boolean } = {},
) {
  const name = await signedInName(c, kit.db);
  const who = whoIs(c);
  const info: BarInfo = { name, here: new URL(c.req.url).pathname };
  const onPost = /^\/posts\/([0-9a-z]{1,30})$/.exec(info.here ?? "");
  const token = helperToken(c, who?.personId ?? null);
  info.helper = helperAddress(kit, token, who !== null, true, onPost?.[1] ?? "");
  if (who !== null) {
    info.unread = await unreadCount(kit.db, who.personId);
    const level = await levelOf(kit.db, who.personId);
    info.admin = level === "admin" || level === "master_admin" ? level : null;
    info.groups = await groupsOf(kit.db, who.personId);
    info.acting = await actingGroup(kit.db, who.personId);
    info.chat = await chatMenu(kit.db, who.personId);
  }
  // The old site's tutorial pop-up, once per person, on the page its link names.
  const url = new URL(c.req.url);
  const old = c.req.header("x-np-old-address") ?? "";
  const tutorial =
    who === null ? null : await tutorialFor(kit.db, who.personId, [url.pathname, old]);
  // A guided tour the person is on: the AI helper beside the page, saying this step's words.
  const tour = who === null ? null : await tourStepFor(kit.db, who.personId);
  // The one-time check pops up on the pages that need it, until the person has passed it.
  const toCheck =
    who === null ? null : checkedPage(url.pathname, url.searchParams.get("type") ?? "");
  const askCheck = toCheck !== null && who !== null && (await needsCheck(kit, who.personId));
  const askRules =
    RULES_POP_UP &&
    who !== null &&
    !askCheck &&
    !RULES_FREE.test(url.pathname) &&
    !RULES_FREE.test(old) &&
    (await needsRules(kit.db, who.personId));
  const thanks =
    toCheck !== null && url.searchParams.get("checked") === "1"
      ? "Thanks, your account is verified. You won't be asked again."
      : null;
  return c.html(
    `<!doctype html>${(
      <Page
        title={title}
        lang="en"
        look={kit.look}
        nav={<Bar {...info} />}
        bare={opts.bare === true}
      >
        {thanks === null ? null : <p class="notice">{thanks}</p>}
        {body}
        {askCheck && toCheck !== null ? (
          <CheckPopUp back={toCheck.back} leave={toCheck.leave} />
        ) : null}
        {askRules ? <RulesPopUp back={(old === "" ? url.pathname : old) + url.search} /> : null}
        {tour === null ? null : <TourPanel step={tour} here={old === "" ? url.pathname : old} />}
        {tutorial === null || askCheck || askRules ? null : (
          <TutorialPopUp
            id={tutorial.id}
            content={tutorial.content}
            back={(old === "" ? url.pathname : old) + url.search}
          />
        )}
      </Page>
    )}`,
  );
}

// The Settings page's lower part: the account, then the devices signed in, each with Sign out,
// and the choice to be signed out when the browser closes (otherwise you stay signed in).
export async function accountSettings(c: Context, kit: Kit): Promise<Child> {
  const name = (await signedInName(c, kit.db)) ?? "";
  const email = (await kit.auth.emailOf(c)) ?? "";
  const hasPassword = await kit.auth.hasPassword(c);
  const devices = await kit.auth.devices(c);
  const current = hasPassword ? (
    <>
      <Field label="Current Password" name="current_password" type="password" quiet />
      <p class="meta">We need your current password to confirm your changes</p>
    </>
  ) : (
    <p class="meta">You have no password yet (you came in by an email link), so none is asked.</p>
  );
  const onClose = (await kit.auth.signOutOnClose(c)) === true;
  return (
    <>
      <details class="card settings-card" id="account">
        <summary>
          <h2>Account</h2>
        </summary>
        <form method="post" action="/accounts/account">
          <Field label="Full Name" name="name" value={name} quiet />
          <Field label="Email Address" name="email" type="email" value={email} quiet />
          <Field label="New Password" name="password" type="password" quiet />
          <p class="meta auth-rule">
            Leave password blank if you don't want to change it. A new one must include at least one
            uppercase letter, one lowercase letter, one digit, and one special character from these
            (#?!@$%^&*_-).
          </p>
          <Field label="Confirm Password" name="password_confirmation" type="password" quiet />
          {current}
          <button class="button button-main auth-submit" type="submit">
            Save Changes
          </button>
        </form>
        <a class="button button-main auth-submit" href="/survey">
          Provide Feedback
        </a>
        <p class="center">
          <a class="danger-link" href="/accounts/delete">
            Delete my account
          </a>
        </p>
      </details>
      <details class="card settings-card" id="devices">
        <summary>
          <h2>Signed-in devices</h2>
        </summary>
        {devices.map((d) => (
          <div class="settings-row">
            <span>
              {d.name}
              {d.current ? <b> (this device)</b> : null}
              <br />
              <small class="meta">
                {d.keep ? "Kept signed in. " : ""}Last used{" "}
                {d.lastSeenAt.toISOString().slice(0, 10)}
              </small>
            </span>
            <span class="settings-buttons">
              <form method="post" action={`/accounts/devices/${d.id}/keep`}>
                <input type="hidden" name="on" value={d.keep ? "no" : "yes"} />
                <button class="button button-plain" type="submit">
                  {d.keep ? "Stop keeping signed in" : "Keep signed in"}
                </button>
              </form>
              <form method="post" action={`/accounts/devices/${d.id}/sign-out`}>
                <button class="button button-plain" type="submit">
                  Sign out
                </button>
              </form>
            </span>
          </div>
        ))}
        <p class="meta">
          Keep signed in: that device stays signed in until you sign it out here, even if you don't
          visit for months or close the browser.
        </p>
        <form method="post" action="/accounts/sign-out-on-close">
          <label class="settings-check">
            <input type="checkbox" name="on" value="yes" checked={onClose} /> Sign me out when I
            close the browser
          </label>
          <button class="button button-plain" type="submit">
            Save
          </button>
        </form>
      </details>
    </>
  );
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

// The old site's Sign Up box (devise/registrations/new): a centered card, boxes named only by
// their grey placeholder words, a full-width Sign up button, then the Log in link.
function SignUpForm(props: { name: string; email: string; problem?: string }) {
  return (
    <div class="card auth-card">
      <h1 class="center">Sign Up</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action="/accounts/sign-up">
        <Field label="Full Name" name="name" value={props.name} quiet />
        <Field label="Email Address" name="email" type="email" value={props.email} quiet />
        <Field label="Password" name="password" type="password" quiet />
        <p class="meta auth-rule">
          Password must include at least one uppercase letter, one lowercase letter, one digit, and
          one special character from these (#?!@$%^&*_-).
        </p>
        <Field label="Confirm Password" name="password_confirmation" type="password" quiet />
        <button class="button button-main auth-submit" type="submit">
          Sign up
        </button>
      </form>
      <div class="auth-links">
        <a href="/accounts/sign-in">Log in</a>
      </div>
    </div>
  );
}

// The old site's Log in box (devise/sessions/new), with the links NP Light has under OR.
function SignInForm(props: { email: string; problem?: string | undefined }) {
  return (
    <div class="card auth-card">
      <h1 class="center">Log in</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action="/accounts/sign-in">
        <Field label="Email Address" name="email" type="email" value={props.email} quiet />
        <Field label="Password" name="password" type="password" quiet />
        <button class="button button-main auth-submit" type="submit">
          Log in
        </button>
      </form>
      <div class="auth-divider">
        <span>OR</span>
      </div>
      <div class="auth-links">
        <a href="/accounts/sign-up">Sign up</a>
        <br />
        <a href="/accounts/password/new">Forgot your password?</a>
        <br />
        <a href="/accounts/unlock/new">Didn&#39;t receive unlock instructions?</a>
      </div>
    </div>
  );
}

// The old Forgot your password page: Reset your password, with Log in and Sign up below.
function ResetForm(props: { email: string; problem?: string }) {
  return (
    <div class="card auth-card">
      <h1 class="center">Reset your password</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action="/accounts/password/new">
        <p class="center">
          Enter your email address below and we will send you a link to reset your password.
        </p>
        <Field label="Email Address" name="email" type="email" value={props.email} quiet />
        <button class="button button-main auth-submit" type="submit">
          Send password reset email
        </button>
      </form>
      <div class="auth-links">
        <a href="/accounts/sign-in">Log in</a>
        <br />
        <a href="/accounts/sign-up">Sign up</a>
      </div>
    </div>
  );
}

// The page the reset email links to: Change your password.
function NewPasswordForm(props: { code: string; problem?: string }) {
  return (
    <div class="card auth-card">
      <h1 class="center">Change your password</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action="/accounts/password/edit">
        <input type="hidden" name="reset_password_token" value={props.code} />
        <Field label="Password" name="password" type="password" quiet />
        <p class="meta">6 characters minimum</p>
        <Field label="Confirm Password" name="password_confirmation" type="password" quiet />
        <button class="button button-main auth-submit" type="submit">
          Change my password
        </button>
      </form>
      <div class="auth-links">
        <a href="/accounts/sign-in">Log in</a>
        <br />
        <a href="/accounts/sign-up">Sign up</a>
      </div>
    </div>
  );
}

// The old site's emails about an account, word for word, as plain text.
const SAYS_CHANGED = "We're contacting you to notify you that your password has been changed.";
function resetEmail(email: string, link: string) {
  return {
    to: email,
    subject: "Reset password instructions",
    text:
      `Hello ${email},\n\nSomeone has requested a link to change your password. ` +
      `You can do this through the link below.\n\nChange my password: ${link}\n\n` +
      "If you didn't request this, please ignore this email.\n\n" +
      "Your password won't change until you access the link above and create a new one.",
  };
}

// The old Resend unlock instructions page: it had none of the other sign-in pages' styling.
function UnlockForm(props: { email: string; problem?: string | undefined }) {
  return (
    <div class="card auth-card">
      <h2>Resend unlock instructions</h2>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action="/accounts/unlock/new">
        <Field label="Email" name="email" type="email" value={props.email} />
        <button class="button button-main" type="submit">
          Resend unlock instructions
        </button>
      </form>
      <div>
        <a href="/accounts/sign-in">Log in</a>
        <br />
        <a href="/accounts/sign-up">Sign up</a>
        <br />
        <a href="/accounts/password/new">Forgot your password?</a>
      </div>
    </div>
  );
}

function unlockEmail(email: string, link: string) {
  return {
    to: email,
    subject: "Unlock instructions",
    text:
      `Hello ${email}!\n\nYour account has been locked due to an excessive number of ` +
      `unsuccessful sign in attempts.\n\nClick the link below to unlock your account:\n\n` +
      `Unlock my account: ${link}`,
  };
}

// The old Invite Friend page: Send invitation.
function InviteForm(props: { email: string; problem?: string | undefined }) {
  return (
    <div class="card auth-card wide">
      <h1 class="center">Send invitation</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action="/accounts/invitation/new">
        <Field label="Email" name="email" type="email" value={props.email} hint="Email" />
        <button class="button button-main auth-submit" type="submit">
          Send an invitation
        </button>
      </form>
    </div>
  );
}

// The page the invitation email links to: Set your password.
function AcceptForm(props: { code: string; name: string; problem?: string }) {
  return (
    <div class="card auth-card wide">
      <h1 class="center">Set your password</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action="/accounts/invitation/accept">
        <input type="hidden" name="invitation_token" value={props.code} />
        <Field label="Full Name" name="name" value={props.name} quiet />
        <Field label="Password" name="password" type="password" hint="Password" />
        <Field
          label="Password confirmation"
          name="password_confirmation"
          type="password"
          hint="Confirm Password"
        />
        <button class="button button-main auth-submit" type="submit">
          Set my password
        </button>
      </form>
    </div>
  );
}

function inviteEmail(email: string, home: string, link: string) {
  return {
    to: email,
    subject: "Invitation instructions",
    text:
      `Hello ${email}\n\nSomeone has invited you to ${home}/, you can accept it through the ` +
      `link below.\n\n${link}\n\nIf you don't want to accept the invitation, please ignore ` +
      "this email. Your account won't be created until you access the link above and set your " +
      "password.",
  };
}

// True when the old site's Invite Friend switch is on for this person.
export async function canInvite(db: Database, personId: string | null): Promise<boolean> {
  if (personId === null) return false;
  const rows = await db.sql`
    select 1 from accounts_features where person_id = ${personId} and feature = 'invitable'
  `;
  return rows.length > 0;
}

// One invitation waiting to become an account, as the old admin Invitations list showed it.
export type Invite = {
  email: string;
  invitedBy: string;
  madeAt: Date;
};

// Every invitation waiting to become an account, newest first, as the old admin list showed.
export async function invites(db: Database): Promise<Invite[]> {
  const rows = await db.sql<{ email: string; invited_by: string; made_at: Date }[]>`
    select email, invited_by, made_at from accounts_invites order by made_at desc, email asc
  `;
  return rows.map((r) => ({ email: r.email, invitedBy: r.invited_by, madeAt: r.made_at }));
}

// Removes one invitation by its email, as the old admin Destroy did.
export async function dropInvite(db: Database, email: string): Promise<boolean> {
  const rows = await db.sql`
    delete from accounts_invites where email = ${email} returning email
  `;
  return rows.length > 0;
}

export const room: Room = {
  key: "accounts",
  mount(router, kit) {
    router.get("/", async (c) => {
      const name = await signedInName(c, kit.db);
      const body =
        name === null ? (
          <>
            <h1>Accounts</h1>
            <p>Sign in or make an account to write posts.</p>
            <LinkButton href="/accounts/sign-in" label="Sign in" />{" "}
            <LinkButton href="/accounts/sign-up" label="Sign up" kind="plain" />
          </>
        ) : (
          <>
            <h1>Accounts</h1>
            <p>You are signed in as {name}.</p>
          </>
        );
      return screen(c, kit, "Accounts", body);
    });

    router.get("/sign-up", (c) =>
      screen(c, kit, "Sign up", <SignUpForm name="" email="" />, { bare: true }),
    );

    router.post("/sign-up", async (c) => {
      const actor = await actorOf(kit.db, c);
      const form = await c.req.parseBody();
      const typed = text(form, "name");
      const name = cleanName(typed) ?? typed.trim();
      const email = text(form, "email").trim();
      const password = text(form, "password");
      const again = (problem: string) =>
        screen(c, kit, "Sign up", <SignUpForm name={name} email={email} problem={problem} />, {
          bare: true,
        });
      if (!allowed(actor, "accounts.sign-up")) return again("Signing up is closed.");
      if (actor.personId !== null) return again("You are already signed in.");
      if (cleanName(typed) === null)
        return again("Name can't be blank, and has at most 100 letters and no < > @ , /");
      const checked = await kit.doorIn.takeIn(name, "profile");
      if (!checked.ok) return again("That name is not allowed.");
      if (await nameTaken(kit.db, name, null)) return again("That name is taken.");
      const weak = passwordProblem(password);
      if (weak !== null) return again(weak);
      // As on the old site, a confirmation that was sent must match; one not sent is not checked.
      const confirm = form["password_confirmation"];
      if (typeof confirm === "string" && confirm !== password)
        return again("Password confirmation doesn't match Password");
      let personId: string | null;
      try {
        personId = await kit.auth.addLogin(email, password);
      } catch {
        return again("That email address does not look right.");
      }
      if (personId === null) return again("That email already has an account. Sign in instead.");
      try {
        await kit.db.sql`
          insert into accounts_people (person_id, name) values (${personId}, ${name})
        `;
      } catch {
        return again("That name is taken.");
      }
      await kit.events.emit("accounts.signed-up", { personId, throughAssistant: false }, null, {
        name,
      });
      await kit.auth.signIn(c, email, password);
      return c.redirect("/posts", 303);
    });

    router.get("/sign-in", (c) => {
      const note = c.req.query("note");
      return screen(c, kit, "Log in", <SignInForm email="" problem={note} />, { bare: true });
    });

    // Sends an email, noting in the copy's output (never on the page) when it could not go.
    const mail = async (m: { to: string; subject: string; text: string }): Promise<boolean> => {
      try {
        await kit.email.send(m);
        return true;
      } catch (e) {
        console.log(`Email "${m.subject}" not sent: ${String(e)}`);
        return false;
      }
    };
    const passwordChanged = async (email: string | null) => {
      if (email !== null)
        await mail({
          to: email,
          subject: "Password Changed",
          text: `Hello ${email}!\n\n${SAYS_CHANGED}`,
        });
    };

    // Forgot your password, as on the old site.
    router.get("/password/new", (c) =>
      screen(c, kit, "Reset your password", <ResetForm email="" />, { bare: true }),
    );
    router.post("/password/new", async (c) => {
      const form = await c.req.parseBody();
      const email = text(form, "email").trim();
      const made = await kit.auth.startReset(email);
      if (made === null)
        return screen(
          c,
          kit,
          "Reset your password",
          <ResetForm email={email} problem="Email not found" />,
          {
            bare: true,
          },
        );
      const link = `${kit.home}/accounts/password/edit?reset_password_token=${made.code}`;
      await mail(resetEmail(made.email, link));
      const said =
        "You will receive an email with instructions on how to reset your password in a few minutes.";
      return c.redirect(`/accounts/sign-in?note=${encodeURIComponent(said)}`, 303);
    });
    router.get("/password/edit", (c) => {
      const code = (c.req.query("reset_password_token") ?? "").slice(0, 100);
      return screen(c, kit, "Change your password", <NewPasswordForm code={code} />, {
        bare: true,
      });
    });
    router.post("/password/edit", async (c) => {
      const form = await c.req.parseBody();
      const code = text(form, "reset_password_token").slice(0, 100);
      const password = text(form, "password");
      const again = (problem: string) =>
        screen(c, kit, "Change your password", <NewPasswordForm code={code} problem={problem} />, {
          bare: true,
        });
      const weak = passwordProblem(password);
      if (weak !== null) return again(weak);
      if (text(form, "password_confirmation") !== password)
        return again("Password confirmation doesn't match Password");
      const personId = await kit.auth.finishReset(c, code, password);
      if (personId === null) return again("Reset password token is invalid");
      await passwordChanged(await kit.auth.emailOfPerson(personId));
      const said = "Your password has been changed successfully. You are now signed in.";
      return c.redirect(`/posts?note=${encodeURIComponent(said)}`, 303);
    });

    // Didn't receive unlock instructions, and the link in the email, as on the old site.
    const unlockPage = (c: Context, email: string, problem?: string) =>
      screen(c, kit, "Resend unlock instructions", <UnlockForm email={email} problem={problem} />, {
        bare: true,
      });
    router.get("/unlock/new", (c) => unlockPage(c, ""));
    router.post("/unlock/new", async (c) => {
      const form = await c.req.parseBody();
      const email = text(form, "email").trim().slice(0, 300);
      const made = await kit.auth.startUnlock(email);
      if (made === "not found") return unlockPage(c, email, "Email not found");
      if (made === "not locked") return unlockPage(c, email, "Email was not locked");
      await mail(unlockEmail(made.email, `${kit.home}/accounts/unlock?unlock_token=${made.code}`));
      const said =
        "You will receive an email with instructions for how to unlock your account in a few minutes.";
      return c.redirect(`/accounts/sign-in?note=${encodeURIComponent(said)}`, 303);
    });
    router.get("/unlock", async (c) => {
      const code = (c.req.query("unlock_token") ?? "").slice(0, 100);
      const personId = await kit.auth.finishUnlock(code);
      if (personId === null) return unlockPage(c, "", "Unlock token is invalid");
      const said = "Your account has been unlocked successfully. Please sign in to continue.";
      return c.redirect(`/accounts/sign-in?note=${encodeURIComponent(said)}`, 303);
    });

    // Invite Friend, for people the old site's invitable switch was on for.
    const sayAt = (to: string, said: string) =>
      `${to}${to.includes("?") ? "&" : "?"}note=${encodeURIComponent(said)}`;
    const inviter = async (c: Context) => {
      const who = whoIs(c);
      if (who === null)
        return c.redirect(
          sayAt("/accounts/sign-in", "You need to sign in or sign up before continuing."),
          303,
        );
      if (!(await canInvite(kit.db, who.personId)))
        return c.redirect(sayAt("/posts", "You do not have permission to invite friends."), 303);
      return who.personId;
    };
    const invitePage = (c: Context, email: string, problem?: string) =>
      screen(c, kit, "Send invitation", <InviteForm email={email} problem={problem} />, {
        bare: true,
      });
    router.get("/invitation/new", async (c) => {
      const who = await inviter(c);
      return typeof who === "string" ? invitePage(c, "") : who;
    });
    router.post("/invitation/new", async (c) => {
      const who = await inviter(c);
      if (typeof who !== "string") return who;
      const form = await c.req.parseBody();
      const email = text(form, "email").trim().toLowerCase().slice(0, 300);
      if (email === "") return invitePage(c, email, "Email can't be blank");
      if (!isEmailAddress(email)) return invitePage(c, email, "Email is invalid");
      if ((await kit.auth.emailTaken(email)) === true)
        return invitePage(c, email, "Email has already been taken");
      const code = newSecret();
      await kit.db.sql`delete from accounts_invites where email = ${email}`;
      await kit.db.sql`
        insert into accounts_invites (email, code_hash, invited_by)
        values (${email}, ${secretHash(code)}, ${who})
      `;
      const link = `${kit.home}/accounts/invitation/accept?invitation_token=${code}`;
      await mail(inviteEmail(email, kit.home, link));
      return c.redirect(sayAt("/posts", `An invitation email has been sent to ${email}.`), 303);
    });
    const invited = async (code: string) => {
      if (code === "") return null;
      const [row] = await kit.db.sql<{ email: string }[]>`
        select email from accounts_invites where code_hash = ${secretHash(code)}
      `;
      return row?.email ?? null;
    };
    const badInvite = (c: Context) =>
      c.redirect(sayAt("/posts", "The invitation token provided is not valid!"), 303);
    router.get("/invitation/accept", async (c) => {
      const code = (c.req.query("invitation_token") ?? "").slice(0, 100);
      if (whoIs(c) !== null) return c.redirect(sayAt("/posts", "You are already signed in."), 303);
      if ((await invited(code)) === null) return badInvite(c);
      return screen(c, kit, "Set your password", <AcceptForm code={code} name="" />, {
        bare: true,
      });
    });
    router.post("/invitation/accept", async (c) => {
      if (whoIs(c) !== null) return c.redirect(sayAt("/posts", "You are already signed in."), 303);
      const form = await c.req.parseBody();
      const code = text(form, "invitation_token").slice(0, 100);
      const typed = text(form, "name");
      const name = cleanName(typed) ?? typed.trim();
      const password = text(form, "password");
      const email = await invited(code);
      if (email === null) return badInvite(c);
      const again = (problem: string) =>
        screen(
          c,
          kit,
          "Set your password",
          <AcceptForm code={code} name={name} problem={problem} />,
          {
            bare: true,
          },
        );
      if (cleanName(typed) === null)
        return again("Name can't be blank, and has at most 100 letters and no < > @ , /");
      const checked = await kit.doorIn.takeIn(name, "profile");
      if (!checked.ok) return again("That name is not allowed.");
      if (await nameTaken(kit.db, name, null)) return again("That name is taken.");
      const weak = passwordProblem(password);
      if (weak !== null) return again(weak);
      if (text(form, "password_confirmation") !== password)
        return again("Password confirmation doesn't match Password");
      const personId = await kit.auth.addLogin(email, password);
      if (personId === null) return again("Email has already been taken");
      try {
        await kit.db
          .sql`insert into accounts_people (person_id, name) values (${personId}, ${name})`;
      } catch {
        return again("That name is taken.");
      }
      await kit.db.sql`delete from accounts_invites where email = ${email}`;
      await kit.events.emit("accounts.signed-up", { personId, throughAssistant: false }, null, {
        name,
      });
      await kit.auth.signIn(c, email, password);
      return c.redirect(
        sayAt("/posts", "Your password was set successfully. You are now signed in."),
        303,
      );
    });

    // The one-time check: a code texted to the person's phone, typed in (or filled in) once.
    const leaveFor = (back: string): string =>
      back.includes("type=have")
        ? "/posts/have"
        : back.includes("type=want")
          ? "/posts/want"
          : "/bartering";
    const checkPage = async (c: Context, back: string, note?: string, change = false) => {
      const who = whoIs(c);
      if (who === null) return c.redirect("/accounts/sign-in", 303);
      if (!(await needsCheck(kit, who.personId)))
        return c.redirect(`${back}${back.includes("?") ? "&" : "?"}checked=1`, 303);
      const [row] = await kit.db.sql<{ phone: string | null }[]>`
        select phone from accounts_checks where person_id = ${who.personId}
      `;
      const phone = change ? null : (row?.phone ?? null);
      const body = <CheckForm back={back} leave={leaveFor(back)} phone={phone} note={note} />;
      return screen(c, kit, "One quick check", body, { bare: true });
    };
    router.get("/check", (c) =>
      checkPage(
        c,
        checkBack(c.req.query("back") ?? ""),
        c.req.query("note"),
        c.req.query("change") === "1",
      ),
    );
    // The answer to the one-time notice about Yvonne and the age rule.
    router.post("/rules", async (c) => {
      const who = whoIs(c);
      if (who === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const answer = text(form, "answer") === "ok" ? "ok" : "under-16";
      await kit.db.sql`
        update accounts_people set rules_answer = ${answer}, rules_at = now()
        where person_id = ${who.personId}`;
      const back = text(form, "back").slice(0, 500);
      const here = back.startsWith("/") && !back.startsWith("//") && !back.includes("\\");
      if (answer === "ok") return c.redirect(here ? back : "/", 303);
      await kit.auth.signOut(c);
      return c.redirect("/accounts/under-16", 303);
    });
    router.get("/under-16", (c) =>
      screen(
        c,
        kit,
        "Needpedia is for people 16 and over",
        <div class="card auth-card">
          <h1 class="center">Needpedia is for people 16 and over</h1>
          <p>
            Thanks for being honest. You've been signed out. You're welcome back when you're 16.
          </p>
          <p>
            <a href="/">Back to the front page</a>
          </p>
        </div>,
      ),
    );

    router.post("/check/send", async (c) => {
      const who = whoIs(c);
      if (who === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const back = checkBack(text(form, "back"));
      if (!(await needsCheck(kit, who.personId))) return checkPage(c, back);
      const phone = phoneNumber(text(form, "phone").slice(0, 40));
      if (phone === null)
        return checkPage(
          c,
          back,
          "Please type a phone number, with its country code if outside the US.",
          true,
        );
      const taken = await kit.db.sql`
        select 1 from accounts_checks
        where phone = ${phone} and person_id <> ${who.personId} and checked_at is not null
      `;
      if (taken.length > 0)
        return checkPage(c, back, "That phone number is already used by another account.", true);
      const [last] = await kit.db.sql<{ recent: boolean }[]>`
        select sent_at > now() - interval '1 minute' as recent
        from accounts_checks where person_id = ${who.personId}
      `;
      if (last?.recent === true)
        return checkPage(
          c,
          back,
          "A code was just sent. Please wait a minute before asking again.",
        );
      let sent = false;
      try {
        sent = await kit.texts.start(phone);
      } catch (e) {
        console.log(`Text not sent: ${String(e)}`);
      }
      if (!sent)
        return checkPage(
          c,
          back,
          "We couldn't text that number. Please check it and try again.",
          true,
        );
      await kit.db.sql`delete from accounts_checks where person_id = ${who.personId}`;
      await kit.db.sql`
        insert into accounts_checks (person_id, phone, sent_at, tries)
        values (${who.personId}, ${phone}, now(), 0)
      `;
      const note = "We sent you a code.";
      return c.redirect(
        `/accounts/check?back=${encodeURIComponent(back)}&note=${encodeURIComponent(note)}`,
        303,
      );
    });
    router.post("/check", async (c) => {
      const who = whoIs(c);
      if (who === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const back = checkBack(text(form, "back"));
      const typed = text(form, "code").replace(/\s/g, "").slice(0, 20);
      const [row] = await kit.db.sql<{ phone: string | null; tries: number; fresh: boolean }[]>`
        select phone, tries, sent_at > now() - interval '10 minutes' as fresh
        from accounts_checks where person_id = ${who.personId}
      `;
      if (row === undefined || row.phone === null)
        return checkPage(c, back, "Please ask for a code first.");
      if (row.tries >= 5) return checkPage(c, back, "Too many tries. Please ask for a new code.");
      if (!row.fresh)
        return checkPage(c, back, "That code has run out. Please ask for a new code.");
      let right = false;
      try {
        right = /^\d{4,10}$/.test(typed) && (await kit.texts.check(row.phone, typed));
      } catch (e) {
        console.log(`Code not checked: ${String(e)}`);
      }
      if (!right) {
        await kit.db
          .sql`update accounts_checks set tries = tries + 1 where person_id = ${who.personId}`;
        return checkPage(c, back, "That code is not right. Please try again.");
      }
      await kit.db
        .sql`update accounts_checks set checked_at = now() where person_id = ${who.personId}`;
      return c.redirect(`${back}${back.includes("?") ? "&" : "?"}checked=1`, 303);
    });

    // The link in the email sent to a new address: the change takes effect now.
    router.get("/confirm-email", async (c) => {
      const code = (c.req.query("confirmation_token") ?? "").slice(0, 100);
      const personId = await kit.auth.finishEmailChange(code);
      if (personId === null) {
        const body = (
          <div class="card auth-card">
            <h1 class="center">Resend confirmation instructions</h1>
            <p class="notice">Confirmation token is invalid</p>
          </div>
        );
        return screen(c, kit, "Confirmation", body, { bare: true });
      }
      const said = "Your email address has been successfully confirmed.";
      const to = whoIs(c) === null ? "/accounts/sign-in" : "/posts";
      return c.redirect(`${to}?note=${encodeURIComponent(said)}`, 303);
    });

    router.post("/sign-in", async (c) => {
      const form = await c.req.parseBody();
      const email = text(form, "email").trim();
      const password = text(form, "password");
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "accounts.sign-in"))
        return screen(c, kit, "Log in", <SignInForm email={email} problem="Closed." />, {
          bare: true,
        });
      const tried = await kit.auth.tryPassword(c, email, password);
      if ("problem" in tried) {
        if (tried.unlock !== undefined) {
          const link = `${kit.home}/accounts/unlock?unlock_token=${tried.unlock.code}`;
          await mail(unlockEmail(tried.unlock.email, link));
        }
        const problem =
          tried.problem === "locked"
            ? "Your account is locked."
            : tried.problem === "last try"
              ? "You have one more attempt before your account is locked."
              : "That email and password do not match an account.";
        return screen(c, kit, "Log in", <SignInForm email={email} problem={problem} />, {
          bare: true,
        });
      }
      return c.redirect("/posts", 303);
    });

    // A one-time sign-in link, made by tools/admin.ts. It keeps this browser signed in.
    router.get("/link/:code", async (c) => {
      const personId = await kit.auth.signInWithCode(c, c.req.param("code"));
      if (personId === null) {
        const body = (
          <>
            <h1>Link used up</h1>
            <p>This sign-in link was already used or is more than a day old.</p>
          </>
        );
        return screen(c, kit, "Link used up", body);
      }
      return c.redirect("/posts", 303);
    });

    router.post("/sign-out", async (c) => {
      await kit.auth.signOut(c);
      return c.redirect("/posts", 303);
    });

    // The old Pictures page (profile/pictures): a person's album, two pictures a row; pressing
    // one shows it big. On your own page, Edit swaps in the old Add Pictures form. Old
    // addresses: /pictures, and /add_pictures for the form.
    router.get("/pictures", (c) =>
      personScreen(c, kit, "Pictures", "/pictures", async (p) => {
        const pics = await kit.db.sql<{ id: string }[]>`
          select id from accounts_album where person_id = ${p.personId} order by at, id
        `;
        if (p.mine && c.req.query("edit") === "1") {
          return (
            <div class="add-details" id="user_picture">
              <h1 class="center">Add Pictures</h1>
              <form method="post" action="/accounts/pictures" enctype="multipart/form-data">
                <div class="form-group">
                  <input
                    id="field-pictures"
                    name="pictures"
                    type="file"
                    multiple
                    accept="image/jpeg, image/png"
                    aria-label="Pictures"
                  />
                </div>
                <div class="album album-small">
                  {pics.map((x) => (
                    <img src={`/accounts/album/${x.id}`} alt="Nature" loading="lazy" />
                  ))}
                </div>
                <div class="form-group">
                  <button class="button button-main" type="submit">
                    Update User
                  </button>
                </div>
              </form>
            </div>
          );
        }
        return (
          <div id="user_picture">
            <div class="about-head">
              <h4>Pictures:</h4>
              {p.mine ? (
                <a class="button about-edit" href="/pictures?edit=1">
                  Edit
                </a>
              ) : null}
            </div>
            <div class="album">
              {pics.map((x) => (
                <>
                  <a class="album-picture" href={`#album-${x.id}`}>
                    <img src={`/accounts/album/${x.id}`} alt="Nature" loading="lazy" />
                  </a>
                  <a class="lightbox" id={`album-${x.id}`} href="#close" title="Press to close">
                    <img src={`/accounts/album/${x.id}`} alt="Nature, large" loading="lazy" />
                  </a>
                </>
              ))}
            </div>
          </div>
        );
      }),
    );

    // Add Pictures: adds the chosen pictures to your own album, then back to Pictures with the
    // old site's notice (its spelling kept).
    router.post("/pictures", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      if (!allowed(actor, "accounts.edit-profile", { ownerId: me, members: [] })) {
        return c.redirect("/pictures", 303);
      }
      const form = await c.req.parseBody({ all: true });
      const raw = form["pictures"];
      const files = (Array.isArray(raw) ? raw : [raw]).filter(
        (f): f is File => f instanceof File && f.size > 0,
      );
      const back = (why: string) => c.redirect(`/pictures?note=${encodeURIComponent(why)}`, 303);
      const counted = await kit.db.sql<{ n: number }[]>`
        select count(*)::int as n from accounts_album where person_id = ${me}
      `;
      const have = counted[0]?.n ?? 0;
      if (files.length > MAX_ADDED || have + files.length > MAX_ALBUM) {
        return back(`Pictures: at most ${MAX_ADDED} at a time and ${MAX_ALBUM} in all.`);
      }
      const kept: { bytes: Uint8Array; type: string }[] = [];
      for (const f of files) {
        const bytes = new Uint8Array(await f.arrayBuffer());
        const type = pictureType(bytes);
        if (f.size > MAX_PICTURE_BYTES || type === null) {
          return back("Pictures must be JPEG or PNG pictures of 5 MB or less");
        }
        kept.push({ bytes, type });
      }
      for (const k of kept) {
        const id = newId();
        const key = `accounts/${me}/album/${id}`;
        await kit.files.put(key, k);
        await kit.db.sql`
          insert into accounts_album (id, person_id, file_key, file_type)
          values (${id}, ${me}, ${key}, ${k.type})
        `;
      }
      return back("Aad detail was successfully updated.");
    });

    // One picture from someone's album. Anyone may see it, as on the old site.
    router.get("/album/:id", async (c) => {
      const rows = await kit.db.sql<{ file_key: string }[]>`
        select file_key from accounts_album where id = ${c.req.param("id")}
      `;
      const key = rows[0]?.file_key;
      const file = key === undefined ? null : await kit.files.get(key);
      if (file === null) return c.notFound();
      return c.body(new Uint8Array(file.bytes), 200, {
        "content-type": file.type,
        "cache-control": "public, max-age=86400",
      });
    });

    // Delete account: what goes and what stays, then the button. Tony (7 Dec 2026) chose "Keep
    // wiki posts, delete the rest" over the old site's deleting everything.
    router.get("/delete", async (c) => {
      if (whoIs(c) === null) return c.redirect("/accounts/sign-in", 303);
      const body = (
        <div class="card settings-card settings-page">
          <h1>Delete your account?</h1>
          <p>
            <b>Deleted for good:</b> your sign-in, Wall posts, Have and Want posts, messages,
            friends, pictures, About, tokens and their replies, ratings, flags, gigs, tracking and
            your Settings.
          </p>
          <p>
            <b>Kept, shown as by "Deleted account":</b> your Subject, Problem, Idea and other wiki
            posts, your comments on them, objectives and related content you added, and your past
            edits, so nobody else's work loses its place. Group task cards and group talk stay with
            the group; groups you own pass to their longest-standing member.
          </p>
          <div class="delete-choices">
            <a class="button button-main" href="/Settings">
              No, back to Settings
            </a>
            <form
              method="post"
              action="/accounts/delete"
              onsubmit="return confirm('Are you sure?')"
            >
              <button class="button button-danger" type="submit">
                Yes, delete my account
              </button>
            </form>
          </div>
        </div>
      );
      return screen(c, kit, "Delete account", body);
    });

    router.post("/delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      await kit.events.emit("accounts.deleted", { personId: me, throughAssistant: false }, null, {
        person: me,
      });
      for (const f of await kit.db.sql<{ file_key: string }[]>`
        select file_key from accounts_album where person_id = ${me}
        union all select file_key from accounts_pictures where person_id = ${me}
      `)
        await kit.files.remove(f.file_key);
      await kit.db.sql`delete from accounts_album where person_id = ${me}`;
      await kit.db.sql`delete from accounts_pictures where person_id = ${me}`;
      await kit.db.sql`
        update accounts_people set about = '', location = '', deleted_at = now()
        where person_id = ${me}
      `;
      await kit.auth.deleteLogin(c);
      return c.redirect("/accounts/sign-in", 303);
    });

    // Settings: change your name, email or password. Each goes back to Settings with a note.
    const back = (c: Context, note: string) =>
      c.redirect(`/Settings?note=${encodeURIComponent(note)}#account`, 303);
    const changed: Record<Change, string> = {
      done: "",
      "wrong password": "Current password is invalid",
      "bad email": "Email is invalid",
      "email taken": "Email has already been taken",
      "signed out": "Please sign in again.",
    };

    // As the old site: any change needs the current password (unless you have none yet).
    router.post("/account", async (c) => {
      const who = whoIs(c);
      if (who === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const typed = text(form, "name");
      const name = cleanName(typed);
      const password = text(form, "password");
      const current = text(form, "current_password");
      if (name === null)
        return back(c, "Name can't be blank, and has at most 100 letters and no < > @ , /");
      if (password !== "") {
        const weak = passwordProblem(password);
        if (weak !== null) return back(c, weak);
        if (text(form, "password_confirmation") !== password)
          return back(c, "Password confirmation doesn't match Password");
      }
      const was = await nameOf(kit.db, who.personId);
      if (name !== was) {
        if (!(await kit.doorIn.takeIn(name, "profile")).ok)
          return back(c, "That name is not allowed.");
        if (await nameTaken(kit.db, name, who.personId)) return back(c, "That name is taken.");
      }
      // The email change checks the current password first, so nothing changes on a wrong one.
      // A new address waits until it is confirmed from its own inbox, as on the old site.
      const asked = await kit.auth.startEmailChange(c, text(form, "email"), current);
      if (asked.said !== "done") return back(c, changed[asked.said]);
      if (password !== "") {
        await kit.auth.changePassword(c, current, password);
        await passwordChanged(await kit.auth.emailOf(c));
      }
      if (name !== was) {
        await kit.db
          .sql`update accounts_people set name = ${name} where person_id = ${who.personId}`;
      }
      if (asked.code !== undefined && asked.email !== undefined) {
        const link = `${kit.home}/accounts/confirm-email?confirmation_token=${asked.code}`;
        await mail({
          to: asked.email,
          subject: "Confirmation instructions",
          text:
            `Welcome ${asked.email}!\n\nYou can confirm your account email through the link below:` +
            `\n\nConfirm my account: ${link}`,
        });
        return back(
          c,
          "You updated your account successfully, but we need to verify your new email address. " +
            "Please check your email and follow the confirm link to confirm your new email address.",
        );
      }
      return back(c, "Your account has been updated successfully.");
    });

    // Settings: sign out one of your devices. Signing out this one signs you out here.
    router.post("/devices/:id/sign-out", async (c) => {
      if (whoIs(c) === null) return c.redirect("/accounts/sign-in", 303);
      const id = c.req.param("id");
      const here = (await kit.auth.devices(c)).find((d) => d.id === id)?.current === true;
      await kit.auth.signOutDevice(c, id);
      if (here) return c.redirect("/accounts/sign-in", 303);
      return c.redirect(
        `/Settings?note=${encodeURIComponent("That device is signed out.")}#devices`,
        303,
      );
    });

    // Settings: keep one device signed in, or stop keeping it.
    router.post("/devices/:id/keep", async (c) => {
      if (whoIs(c) === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const on = form["on"] === "yes";
      await kit.auth.keepDevice(c, c.req.param("id"), on);
      const said = on
        ? "That device will stay signed in."
        : "That device is no longer kept signed in.";
      return c.redirect(`/Settings?note=${encodeURIComponent(said)}#devices`, 303);
    });

    // Settings: be signed out when the browser closes, or stay signed in (the default).
    router.post("/sign-out-on-close", async (c) => {
      if (whoIs(c) === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      await kit.auth.setSignOutOnClose(c, form["on"] === "yes");
      return c.redirect(
        `/Settings?note=${encodeURIComponent("Your settings have been saved.")}#devices`,
        303,
      );
    });

    // The old About page (profile/about): the sidebar, then About, Location and Create Date.
    // On your own page, Edit swaps in the old Add Details form. ?uuid= picks the person.
    router.get("/about", async (c) => {
      const actor = await actorOf(kit.db, c);
      const uuid = (c.req.query("uuid") ?? "").trim().slice(0, 60);
      const personId = uuid === "" ? actor.personId : uuid;
      if (personId === null) return c.redirect("/accounts/sign-in", 303);
      const rows = await kit.db.sql<
        { name: string; about: string; location: string; joined_at: Date | null }[]
      >`
        select name, about, location, joined_at from accounts_people where person_id = ${personId}
      `;
      const p = rows[0];
      if (p === undefined) return c.notFound();
      const mine = actor.personId === personId;
      const editing = mine && c.req.query("edit") === "1";
      const note = c.req.query("note");
      const shown = editing ? (
        <div class="add-details">
          <h1 class="center">Add Details</h1>
          <form method="post" action="/accounts/about">
            <div class="form-group">
              <label for="field-about">About</label>:<br />
              <textarea
                id="field-about"
                class="form-box post-text-box"
                name="about"
                rows={8}
                placeholder="About"
                data-editor="short"
              >
                {toPostHtml(p.about)}
              </textarea>
            </div>
            <div class="form-group">
              <label for="field-location">Location</label>:<br />
              <input
                id="field-location"
                class="form-box"
                name="location"
                type="text"
                value={p.location}
                placeholder="Location"
              />
            </div>
            <div class="form-group">
              <button class="button button-main" type="submit">
                Update User
              </button>
            </div>
          </form>
          <script src="/browser/editor.js" defer></script>
        </div>
      ) : (
        <>
          <div class="about-head">
            <h4>About:</h4>
            {mine ? (
              <a class="button about-edit" href="/about?edit=1">
                Edit
              </a>
            ) : null}
          </div>
          <div class="post-text" dangerouslySetInnerHTML={{ __html: toPostHtml(p.about) }} />
          <h4>Location:</h4>
          <p>{p.location}</p>
          <h4>Create Date:</h4>
          <p>{p.joined_at === null ? "" : dayOf(p.joined_at)}</p>
        </>
      );
      const body = (
        <div class="social-page">
          {note === undefined ? null : <p class="notice">{note.slice(0, 300)}</p>}
          <div class="social-box">
            <div class="wall-row">
              {await profileSidebar(kit.db, actor.personId, personId, uuid, p.name, "/about")}
              <div class="wall-main">
                <div class="card about-card" id="about_location">
                  {shown}
                </div>
              </div>
            </div>
          </div>
        </div>
      );
      return screen(c, kit, "About", body);
    });

    // Update User, from Add Details: only your own About and Location. Back to About after.
    router.post("/about", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      if (!allowed(actor, "accounts.edit-profile", { ownerId: me, members: [] })) {
        return c.redirect("/accounts/about", 303);
      }
      const form = await c.req.parseBody();
      const back = (why: string) => c.redirect(`/about?note=${encodeURIComponent(why)}`, 303);
      const rawAbout = toPostHtml(text(form, "about").slice(0, MAX_ABOUT));
      const rawPlace = text(form, "location").trim().slice(0, 255);
      const about = rawAbout === "" ? null : await kit.doorIn.takeIn(rawAbout, "profile");
      const place = rawPlace === "" ? null : await kit.doorIn.takeIn(rawPlace, "profile");
      if (about !== null && !about.ok) return back("About: that text is not allowed.");
      if (place !== null && !place.ok) return back("Location: that text is not allowed.");
      const keptAbout = about === null ? "" : toPostHtml(about.text);
      const keptPlace = place === null ? "" : place.text;
      await kit.db.sql`
        update accounts_people set about = ${keptAbout}, location = ${keptPlace} where person_id = ${me}
      `;
      return back("Your details have been successfully updated.");
    });

    // A person's picture. Anyone may see it, as on the old site. With none, the old default.
    router.get("/picture/:personId", async (c) => {
      const rows = await kit.db.sql<{ file_key: string }[]>`
        select file_key from accounts_pictures where person_id = ${c.req.param("personId")}
      `;
      const key = rows[0]?.file_key;
      const file = key === undefined ? null : await kit.files.get(key);
      const tag = `"${file === null ? (c.req.query("wall") === "1" ? "suit" : "grey") : key}"`;
      const head = { etag: tag, "cache-control": "no-cache" };
      if (c.req.header("if-none-match") === tag) return c.body(null, 304, head);
      if (file !== null) {
        return c.body(new Uint8Array(file.bytes), 200, { ...head, "content-type": file.type });
      }
      const face = c.req.query("wall") === "1" ? SUIT_FACE : GREY_FACE;
      return c.body(face, 200, { ...head, "content-type": "image/svg+xml" });
    });

    // Update Profile Image: the picture from the Wall's camera button. Back to the Wall after.
    router.post("/picture", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      if (!allowed(actor, "accounts.edit-profile", { ownerId: me, members: [] })) {
        return c.redirect("/posts/wall", 303);
      }
      const form = await c.req.parseBody();
      const f = form["profile_image"];
      if (!(f instanceof File) || f.size === 0) return c.redirect("/posts/wall", 303);
      const bytes = new Uint8Array(await f.arrayBuffer());
      const type = pictureType(bytes);
      if (f.size > MAX_PICTURE_BYTES || type === null) {
        const why = "Profile image must be a JPEG or PNG picture of 5 MB or less";
        return c.redirect(`/wall?note=${encodeURIComponent(why)}`, 303);
      }
      const old = await kit.db.sql<{ file_key: string }[]>`
        select file_key from accounts_pictures where person_id = ${me}
      `;
      const key = `accounts/${me}/${newId()}`;
      await kit.files.put(key, { bytes, type });
      await kit.db.sql`delete from accounts_pictures where person_id = ${me}`;
      await kit.db.sql`
        insert into accounts_pictures (person_id, file_key, file_type) values (${me}, ${key}, ${type})
      `;
      for (const o of old) await kit.files.remove(o.file_key);
      const done = encodeURIComponent("Your profile image has been changed");
      return c.redirect(`/wall?note=${done}`, 303);
    });
  },
};

// One person as the admin Users list shows them: their name, sign-in email, level, and when
// they joined. The email and level live in other rooms' tables, so this reads them here and
// hands back plain values; the admin room never touches those tables itself.
export type AdminUser = {
  personId: string;
  name: string;
  email: string;
  level: string;
  joinedAt: Date | null;
  gone: boolean;
};

// Every person, newest first, for the admin Users list. At most 100000.
export async function usersForAdmin(db: Database): Promise<AdminUser[]> {
  const rows = await db.sql<
    {
      person_id: string;
      name: string;
      email: string;
      level: string | null;
      joined_at: Date | null;
      gone: boolean;
    }[]
  >`
    select p.person_id, p.name, l.email, c.level, p.joined_at, p.deleted_at is not null as gone
    from accounts_people p
    join auth_logins l on l.person_id = p.person_id
    left join core_levels c on c.person_id = p.person_id
    where p.deleted_at is null
    order by p.joined_at desc nulls last, p.person_id
    limit 100000
  `;
  return rows.map((r) => ({
    personId: r.person_id,
    name: r.name,
    email: r.email,
    level: r.level ?? "person",
    joinedAt: r.joined_at,
    gone: r.gone,
  }));
}

// Removes one person, as the old admin Destroy did. Their account is marked gone (the same
// way a person deletes their own account here), so their posts stay as by "Deleted account".
// The admin room calls this; it never touches these tables itself.
export async function dropUser(db: Database, personId: string): Promise<boolean> {
  const rows = await db.sql<{ person_id: string }[]>`
    update accounts_people set deleted_at = now()
    where person_id = ${personId} and deleted_at is null
    returning person_id
  `;
  return rows.length > 0;
}

// The admin New User form: makes an account the way signing up does (the same name and
// password rules, the same welcome for other rooms), without signing anyone in. Returns the
// new person's ID, or what was wrong.
export async function adminMakePerson(
  kit: Kit,
  v: { name: string; email: string; password: string },
): Promise<{ personId: string } | { problem: string }> {
  const name = cleanName(v.name);
  if (name === null)
    return { problem: "Name can't be blank, and has at most 100 letters and no < > @ , /" };
  const checked = await kit.doorIn.takeIn(name, "profile");
  if (!checked.ok) return { problem: "That name is not allowed." };
  if (await nameTaken(kit.db, name, null)) return { problem: "That name is taken." };
  const weak = passwordProblem(v.password);
  if (weak !== null) return { problem: weak };
  let personId: string | null;
  try {
    personId = await kit.auth.addLogin(v.email.trim(), v.password);
  } catch {
    return { problem: "That email address does not look right." };
  }
  if (personId === null) return { problem: "Email has already been taken" };
  try {
    await kit.db.sql`insert into accounts_people (person_id, name) values (${personId}, ${name})`;
  } catch {
    return { problem: "That name is taken." };
  }
  await kit.events.emit("accounts.signed-up", { personId, throughAssistant: false }, null, {
    name,
  });
  return { personId };
}

// The admin Edit User form's parts kept here: the name, whether the account is disabled (gone,
// as the old Disabled switch), and the old Invite Friend switch. Returns what was wrong, or
// null when it was saved.
export async function adminSavePerson(
  kit: Kit,
  personId: string,
  v: { name: string; disabled: boolean; invitable: boolean },
): Promise<string | null> {
  const name = cleanName(v.name);
  if (name === null) return "Name can't be blank, and has at most 100 letters and no < > @ , /";
  const checked = await kit.doorIn.takeIn(name, "profile");
  if (!checked.ok) return "That name is not allowed.";
  if (await nameTaken(kit.db, name, personId)) return "That name is taken.";
  const rows = await kit.db.sql<{ person_id: string }[]>`
    update accounts_people set name = ${name},
      deleted_at = case when ${v.disabled} then coalesce(deleted_at, now()) else null end
    where person_id = ${personId} returning person_id
  `;
  if (rows.length === 0) return "Can not find this User";
  if (v.invitable)
    await kit.db.sql`
      insert into accounts_features (person_id, feature) values (${personId}, 'invitable')
      on conflict (person_id, feature) do nothing
    `;
  else
    await kit.db.sql`
      delete from accounts_features where person_id = ${personId} and feature = 'invitable'
    `;
  return null;
}
