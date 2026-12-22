// Room 8: Groups. Group accounts with a name, a description, an owner and members.
// A group is open (anyone joins at once) or by request (the owner says yes or no).
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed, type Actor } from "../../core/permissions/offers.ts";
import { Check, Field, FileField, Icon, Modal, Select, TextArea } from "../../theme/offers.tsx";
import { AidHello, aidHolds, greetAid, mountModAid } from "./mod-aid.tsx";
import { nameOf, peopleMatching, PersonPicture, screen } from "../accounts/offers.tsx";
import { groupPostsChanged, postsOfGroup } from "../posts/offers.tsx";
import { latestTopics, topicCount, topicsSection } from "../topics/offers.tsx";
import { groupTasks, openTaskCounts, tasksSection } from "../task-cards/offers.tsx";

type Group = {
  id: string;
  name: string;
  about: string;
  ownerId: string;
  joinMode: string;
  parentId: string | null;
  logo: string | null;
  // Seen only by its members and the site's admins (LNP54c); for a layer, whether its group is.
  private: boolean;
};
type Member = { personId: string; status: string; admin: boolean };

async function groupById(db: Database, id: string): Promise<Group | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<
    {
      id: string;
      name: string;
      about: string;
      owner_id: string;
      join_mode: string;
      parent_id: string | null;
      logo_key: string | null;
      private: boolean;
    }[]
  >`
    select g.id, g.name, g.about, g.owner_id, g.join_mode, g.parent_id, g.logo_key,
      coalesce(t.private, g.private) as private
    from groups_groups g left join groups_groups t on t.id = g.parent_id where g.id = ${id}
  `;
  const r = rows[0];
  return r === undefined
    ? null
    : {
        id: r.id,
        name: r.name,
        about: r.about,
        ownerId: r.owner_id,
        joinMode: r.join_mode,
        parentId: r.parent_id,
        logo: r.logo_key === null ? null : r.id,
        private: r.private,
      };
}

// Private groups (LNP54c). Tony: "that way housemates and orgs can use our features without
// havin to run their own instance or expose their data to strangers." Their page, posts, Talk,
// tasks, members and even their name are for members and the site's admins; everyone else is
// told there is no such group. People come in by invitation.
// The private groups (and their layers) this person isn't in; every one of them for nobody.
export async function closedGroups(db: Database, personId: string | null): Promise<string[]> {
  const rows = await db.sql<{ id: string }[]>`
    select g.id from groups_groups g left join groups_groups t on t.id = g.parent_id
    where coalesce(t.private, g.private) and not exists (
      select 1 from groups_members m
      where m.group_id = coalesce(g.parent_id, g.id) and m.person_id = ${personId ?? ""}
        and m.status = 'member')
  `;
  return rows.map((r) => r.id);
}

// Whether this person may see a group: any public one; a private one for its members and the
// site's admins. False for a group that isn't there.
export async function maySeeGroup(db: Database, actor: Actor, groupId: string): Promise<boolean> {
  const group = await groupById(db, groupId);
  if (group === null) return false;
  if (!group.private) return true;
  if (actor.personId === null) return false;
  if (actor.level === "admin" || actor.level === "master_admin") return true;
  return !(await closedGroups(db, actor.personId)).includes(groupId);
}

// The group a comment or entry is written for: the one the person speaks for, but never a
// private one outside its own space, where its name would show.
export async function speakingGroup(
  db: Database,
  personId: string,
  spaceId: string | null,
): Promise<string | null> {
  const id = await actingGroup(db, personId);
  const group = id === null ? null : await groupById(db, id);
  return group === null || (group.private && group.id !== spaceId) ? null : group.id;
}

// A group with its layers.
async function withLayers(db: Database, id: string): Promise<string[]> {
  return [id, ...(await layersOf(db, id)).map((l) => l.id)];
}

// The layers of a group, in the order they were made.
async function layersOf(db: Database, groupId: string): Promise<{ id: string; name: string }[]> {
  return db.sql<{ id: string; name: string }[]>`
    select id, name from groups_groups where parent_id = ${groupId} order by created_at, id
  `;
}

// Each invited person and how they answered: pending, accepted or rejected.
async function invitesOf(db: Database, groupId: string): Promise<Map<string, string>> {
  const rows = await db.sql<{ person_id: string; status: string }[]>`
    select person_id, status from groups_invites where group_id = ${groupId}
  `;
  return new Map(rows.map((r) => [r.person_id, r.status]));
}

// Keeps a line for the group's bell page.
async function addNotice(db: Database, groupId: string, personId: string, kind: string) {
  await db.sql`
    insert into groups_notices (id, group_id, person_id, kind) values (${newId()}, ${groupId}, ${personId}, ${kind})
  `;
}

// Leaves a notice for one person; the notifications room writes it down.
// Buttons can ride along (yes, no, a look at someone's page); the key lets settle() take them
// away once the question is answered.
type NoticeButton = {
  label: string;
  href?: string;
  post?: string;
  confirm?: string;
  kind?: string;
};
async function tell(
  kit: Kit,
  from: string,
  to: string,
  says: string,
  link: string,
  extra: { buttons?: NoticeButton[]; key?: string; topic?: string } = {},
) {
  const by = { personId: from, throughAssistant: false };
  await kit.events.emit("groups.notice", by, null, { to, says, link, ...extra });
}

async function settle(kit: Kit, from: string, key: string) {
  await kit.events.emit("groups.settled", { personId: from, throughAssistant: false }, null, {
    key,
  });
}

// Where to go after an answer, with the old site's note.
function noted(back: string, note: string): string {
  return `${back}${back.includes("?") ? "&" : "?"}note=${encodeURIComponent(note)}`;
}

const askKey = (groupId: string, personId: string) => `groups:ask:${groupId}:${personId}`;
const inviteKey = (groupId: string, personId: string) => `groups:invite:${groupId}:${personId}`;

// A time the way the old site wrote it under notices: 5 Dec 2026 22:53 PM.
function oldTime(at: Date): string {
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const h = at.getUTCHours();
  const two = (n: number) => String(n).padStart(2, "0");
  const day = `${at.getUTCDate()} ${months[at.getUTCMonth()] ?? ""} ${at.getUTCFullYear()}`;
  return `${day} ${two(h)}:${two(at.getUTCMinutes())} ${h < 12 ? "AM" : "PM"}`;
}

function Note(props: { note: string | undefined }) {
  if (props.note === undefined || props.note === "") return null;
  return (
    <p class="notice" role="alert">
      {props.note.slice(0, 300)}
    </p>
  );
}

async function membersOf(db: Database, groupId: string): Promise<Member[]> {
  const rows = await db.sql<{ person_id: string; status: string; admin: boolean }[]>`
    select person_id, status, admin from groups_members where group_id = ${groupId} order by joined_at
  `;
  return rows.map((r) => ({ personId: r.person_id, status: r.status, admin: r.admin }));
}

// The admins of a group: members the owner chose (the owner is not listed here).
// The mod aids (LNP27, in mod-aid.tsx): the posts room asks whether a group holds new comments.
export { aidHolds };

export async function adminIdsOf(db: Database, groupId: string): Promise<string[]> {
  const rows = await db.sql<{ person_id: string }[]>`
    select person_id from groups_members where group_id = ${groupId} and status = 'member' and admin
    order by joined_at
  `;
  return rows.map((r) => r.person_id);
}

// The person who owns a group, or null (LNP45d: told when a task's checkback date passes).
export async function groupOwnerId(db: Database, groupId: string): Promise<string | null> {
  const rows = await db.sql<{ owner_id: string }[]>`
    select owner_id from groups_groups where id = ${groupId}
  `;
  return rows[0]?.owner_id ?? null;
}

// True when this person runs the group: its owner or one of its admins.
export async function runsGroup(db: Database, actor: Actor, groupId: string): Promise<boolean> {
  if (actor.personId === null || !isId(groupId)) return false;
  const rows = await db.sql<{ owner_id: string }[]>`
    select owner_id from groups_groups where id = ${groupId}
  `;
  const owner = rows[0]?.owner_id;
  if (owner === undefined) return false;
  const holder = { ownerId: owner, members: await adminIdsOf(db, groupId) };
  return allowed(actor, "groups.run", holder);
}

// A visit counts as new after half an hour away; reloads within that keep the earlier mark.
const VISIT_GAP_MS = 30 * 60 * 1000;

// When the person was last here before this visit, or null for a first visit.
async function lastVisitOf(db: Database, groupId: string, personId: string): Promise<Date | null> {
  const rows = await db.sql<{ at: Date; before_at: Date | null }[]>`
    select at, before_at from groups_visits where group_id = ${groupId} and person_id = ${personId}
  `;
  const v = rows[0];
  if (v === undefined) return null;
  return Date.now() - v.at.getTime() < VISIT_GAP_MS ? v.before_at : v.at;
}

// Notes this visit, and returns when the person was last here before it.
async function visit(db: Database, groupId: string, personId: string): Promise<Date | null> {
  const rows = await db.sql<{ at: Date; before_at: Date | null }[]>`
    select at, before_at from groups_visits where group_id = ${groupId} and person_id = ${personId}
  `;
  const v = rows[0];
  if (v === undefined) {
    await db.sql`
      insert into groups_visits (group_id, person_id) values (${groupId}, ${personId})
      on conflict do nothing
    `;
    return null;
  }
  if (Date.now() - v.at.getTime() < VISIT_GAP_MS) {
    await db.sql`
      update groups_visits set at = now() where group_id = ${groupId} and person_id = ${personId}
    `;
    return v.before_at;
  }
  await db.sql`
    update groups_visits set before_at = at, at = now()
    where group_id = ${groupId} and person_id = ${personId}
  `;
  return v.at;
}

function shortText(words: string, n: number): string {
  const flat = words
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > n ? `${flat.slice(0, n - 1)}...` : flat;
}

function day(at: Date): string {
  return at.toISOString().slice(0, 10);
}

// What the AI helper is told about a group the person is looking at: what it is, who runs it,
// who is in it, its open tasks, its newest talk and joins, and when the person was last there.
export async function groupBrief(db: Database, actor: Actor, groupId: string): Promise<string> {
  const group = await groupById(db, groupId);
  if (group === null || !(await maySeeGroup(db, actor, group.id))) return "";
  const me = actor.personId;
  const members = await membersOf(db, group.id);
  const joined = members.filter((m) => m.status === "member");
  const name = async (id: string) => (await nameOf(db, id)) ?? "someone";
  const admins = [];
  for (const m of joined) if (m.admin) admins.push(await name(m.personId));
  const memberNames = [];
  for (const m of joined.slice(0, 60)) memberNames.push(await name(m.personId));
  const mine = members.find((m) => m.personId === me);
  const role =
    me === group.ownerId
      ? "the owner"
      : mine?.status === "member"
        ? mine.admin
          ? "an admin"
          : "a member"
        : "not a member";
  const last = me === null ? null : await lastVisitOf(db, group.id, me);
  const lines = [
    `\n\nThe person is looking at the Needpedia group "${group.name}" (address /groups/${group.id}).`,
    `They are ${role} of it.` +
      (last === null ? "" : ` Before this visit they were last there on ${day(last)}.`),
    `About the group: ${shortText(group.about, 1500)}`,
    `Run by ${await name(group.ownerId)}` +
      (admins.length === 0 ? "." : `; admins: ${admins.join(", ")}.`),
    `Members (${joined.length}): ${memberNames.join(", ")}${joined.length > 60 ? ", ..." : ""}`,
  ];
  const tasks = await groupTasks(db, group.id);
  const open = tasks.filter((t) => t.status !== "Completed Tasks").slice(0, 40);
  lines.push(open.length === 0 ? "Open tasks: none." : "Open tasks:");
  for (const t of open) {
    const who = t.assigneeId === null ? "nobody yet" : await name(t.assigneeId);
    const skills = t.skills.length === 0 ? "" : `, skills: ${t.skills.join(", ")}`;
    lines.push(
      `- "${t.title}" (ID ${t.id}; ${t.status}, ${t.priority}, ${t.hours} hours${skills}; ` +
        `assigned to ${who}; added ${day(t.at)}` +
        `${t.checkBack === null ? "" : `; checkback ${t.checkBack.toISOString().slice(0, 10)}`}` +
        `${t.place === "" ? "" : `; place ${t.place}`}; address /task-cards/${t.id})`,
    );
  }
  const talk = await latestTopics(db, group.id, 15);
  lines.push(talk.length === 0 ? "Recent talk: none." : "Recent talk, newest first:");
  for (const t of talk)
    lines.push(
      `- ${await name(t.personId)} ${t.reply ? "replied" : "started a topic"} on ${day(t.at)}: ${shortText(t.body, 300)}`,
    );
  const joins = await db.sql<{ person_id: string; kind: string; at: Date }[]>`
    select person_id, kind, at from groups_notices where group_id = ${group.id} and kind <> 'asked'
    order by at desc limit 10
  `;
  for (const j of joins)
    lines.push(
      `- ${await name(j.person_id)} ${j.kind === "joined" ? "joined" : "left"} on ${day(j.at)}`,
    );
  lines.push(
    "If asked what happened since their last visit, sum up what is newer than that date. If asked " +
      "who could take a task or which tasks fit them, match task skills with what people have said; " +
      "never invent facts about people. If asked to write a topic, write it ready to paste into the " +
      "group's Talk tab. If asked whether the group fits them, ask what they care about and compare.",
  );
  return lines.join("\n").slice(0, 9000);
}

// The groups a person belongs to, by name.
export async function groupsOf(
  db: Database,
  personId: string,
): Promise<{ id: string; name: string }[]> {
  return db.sql<{ id: string; name: string }[]>`
    select g.id, g.name from groups_groups g join groups_members m on m.group_id = g.id
    where m.person_id = ${personId} and m.status = 'member' order by g.name
  `;
}

// The people in a group (the owner too), by ID.
export async function memberIdsOf(db: Database, groupId: string): Promise<string[]> {
  const rows = await db.sql<{ person_id: string }[]>`
    select person_id from groups_members where group_id = ${groupId} and status = 'member' order by joined_at
  `;
  return rows.map((r) => r.person_id);
}

// The names of groups by their IDs, for this person. Unknown IDs, and private groups they may
// not see, are left out.
export async function groupNames(
  db: Database,
  ids: string[],
  actor: Actor,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const wanted = [...new Set(ids.filter((id) => isId(id)))];
  if (wanted.length === 0) return out;
  const rows = await db.sql<{ id: string; name: string }[]>`
    select id, name from groups_groups where id in ${db.sql(wanted)}
  `;
  for (const r of rows) if (await maySeeGroup(db, actor, r.id)) out.set(r.id, r.name);
  return out;
}

// The group this person is speaking for, or null for themselves. Only counts while they are
// still a member.
// Open flags on groups, newest first, for the admins' Flags page: the group's name and
// description come along, since an admin sees what was flagged.
export async function openGroupFlags(db: Database): Promise<
  {
    id: string;
    groupId: string;
    personId: string;
    reason: string;
    at: Date;
    name: string;
    about: string;
  }[]
> {
  const rows = await db.sql<
    {
      id: string;
      group_id: string;
      person_id: string;
      reason: string;
      at: Date;
      name: string;
      about: string;
    }[]
  >`
    select f.id, f.group_id, f.person_id, f.reason, f.at, g.name, g.about
    from groups_flags f join groups_groups g on g.id = f.group_id
    where f.open order by f.at desc, f.id
  `;
  return rows.map((r) => ({
    id: r.id,
    groupId: r.group_id,
    personId: r.person_id,
    reason: r.reason,
    at: r.at,
    name: r.name,
    about: r.about,
  }));
}

// Takes a group's flag away once an admin has dealt with it. False when there was none.
export async function dropGroupFlag(db: Database, id: string): Promise<boolean> {
  const rows = await db.sql`delete from groups_flags where id = ${id} returning id`;
  return rows.length > 0;
}

export async function actingGroup(db: Database, personId: string): Promise<string | null> {
  const rows = await db.sql<{ group_id: string }[]>`
    select a.group_id from groups_acting a
    join groups_members m on m.group_id = a.group_id and m.person_id = a.person_id
    where a.person_id = ${personId} and m.status = 'member'
  `;
  return rows[0]?.group_id ?? null;
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

// Where a form asked to go back to, if it is an address on this site.
async function backTo(
  c: { req: { parseBody(): Promise<Record<string, unknown>> } },
  fallback: string,
) {
  const back = text(await c.req.parseBody(), "back");
  return back.startsWith("/") && !back.startsWith("//") ? back : fallback;
}

// Every word starting with a capital, as the old site's group picker shows names.
function titleCase(words: string): string {
  return words
    .toLowerCase()
    .replace(/(^|[\s_-])([a-z])/g, (_, gap: string, x: string) => gap + x.toUpperCase());
}

const JOIN_CHOICES = [
  { value: "open", label: "Anyone can join" },
  { value: "request", label: "People ask to join, the owner says yes or no" },
];

// The old site's New group and Edit Group form (groups/_form): Name, Body, Logo, then the
// button, Cancel, and Destroy when editing. A layer's form carries the group it belongs to.
function GroupForm(props: {
  name: string;
  about: string;
  joinMode: string;
  problem?: string | undefined;
  editing?: string | undefined;
  layerOf?: string | undefined;
  // Only the owner sees Destroy; admins edit the details.
  owns?: boolean | undefined;
  isPrivate?: boolean | undefined;
}) {
  const editing = props.editing;
  return (
    <div class="group-form">
      <h1>{editing === undefined ? "New group" : "Edit Group"}</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form
        method="post"
        action={editing === undefined ? "/groups/new" : `/groups/${editing}/edit`}
        enctype="multipart/form-data"
      >
        {props.layerOf === undefined ? null : (
          <input type="hidden" name="layer_of" value={props.layerOf} />
        )}
        <Field label="Name" name="name" value={props.name} />
        <TextArea label="Body" name="about" value={props.about} quiet big />
        <FileField label="Logo" name="logo" accept="image/jpeg, image/png" />
        {props.layerOf === undefined ? (
          <>
            <Select label="Joining" name="join" choices={JOIN_CHOICES} value={props.joinMode} />
            <Check label="Private group" name="private" checked={props.isPrivate} />
            <p class="meta">
              A private group is seen only by its members and Needpedia's admins: its page, posts,
              Talk, tasks and name. People come in only when you invite them. Nothing in it goes to
              other sites, and Yvonne sees it only while she's helping one of you.
            </p>
          </>
        ) : null}
        <div class="group-form-end">
          <button class="button button-main" type="submit">
            {editing === undefined ? "Create Group" : "Update Group"}
          </button>
          <a class="as-link" href={editing === undefined ? "/groups" : `/groups/${editing}`}>
            Cancel
          </a>
        </div>
      </form>
      {editing === undefined || props.owns === false ? null : (
        <form
          class="group-destroy"
          method="post"
          action={`/groups/${editing}/delete`}
          onsubmit="return confirm('Are you sure?')"
        >
          <button class="as-link text-danger" type="submit">
            Destroy
          </button>
        </form>
      )}
    </div>
  );
}

// The kind of picture file, read from its first bytes, or null when it is not JPEG or PNG.
function pictureType(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return "image/png";
  return null;
}

export const room: Room = {
  key: "groups",
  mount(router, kit) {
    // A private group's mod aid (an AI that reads comments) starts off: its runners turn it on.
    const aidOff = async (id: string): Promise<void> => {
      await kit.db.sql`
        insert into groups_aids (group_id, turned_on) values (${id}, false)
        on conflict (group_id) do nothing`;
      await kit.db.sql`update groups_aids set turned_on = false where group_id = ${id}`;
    };
    // Removes a group with its layers. A private one's posts become private to their writers.
    const dropGroup = async (id: string): Promise<void> => {
      const group = await groupById(kit.db, id);
      if (group?.private === true)
        await groupPostsChanged(kit.db, await withLayers(kit.db, id), true);
      await kit.db.sql`delete from groups_groups where id = ${id}`;
    };
    // A private group answers "not found" at every address to anyone who may not see it, except
    // that an invited person can say yes or no, and is asked at the group's own address.
    router.use("/:id/*", async (c, next) => {
      const group = await groupById(kit.db, c.req.param("id") ?? "");
      if (group === null || !group.private) return next();
      const actor = await actorOf(kit.db, c);
      if (await maySeeGroup(kit.db, actor, group.id)) return next();
      const invited =
        actor.personId !== null &&
        (await invitesOf(kit.db, group.id)).get(actor.personId) === "pending";
      const base = `/groups/${group.id}`;
      const path = new URL(c.req.url).pathname;
      if (!invited) return c.notFound();
      if (path === `${base}/accept-invite` || path === `${base}/reject-invite`) return next();
      if (path !== base || c.req.method !== "GET") return c.notFound();
      const body = (
        <div class="card center">
          <h1>{group.name}</h1>
          <p>You're invited to this private group. You can see it once you join.</p>
          <form class="inline" method="post" action={`${base}/accept-invite`}>
            <button class="button button-green" type="submit">
              Join Group
            </button>
          </form>{" "}
          <form class="inline" method="post" action={`${base}/reject-invite`}>
            <input type="hidden" name="back" value="/groups" />
            <button class="button button-plain" type="submit">
              No thanks
            </button>
          </form>
        </div>
      );
      return screen(c, kit, "Invitation", body);
    });

    // Delete account: this room's share of what the person made goes.
    kit.events.on("accounts.deleted", async (event) => {
      const p = event.data["person"];
      if (typeof p !== "string") return;
      // Groups they own go to the member who joined first; with no other member, the group goes.
      for (const g of await kit.db.sql<{ id: string }[]>`
        select id from groups_groups where owner_id = ${p}
      `) {
        const next = await kit.db.sql<{ person_id: string }[]>`
          select person_id from groups_members
          where group_id = ${g.id} and person_id <> ${p} and status = 'member'
          order by joined_at limit 1
        `;
        const heir = next[0]?.person_id;
        if (heir === undefined) await dropGroup(g.id);
        else await kit.db.sql`update groups_groups set owner_id = ${heir} where id = ${g.id}`;
      }
      await kit.db.sql`delete from groups_members where person_id = ${p}`;
      await kit.db.sql`delete from groups_invites where person_id = ${p}`;
      await kit.db.sql`delete from groups_acting where person_id = ${p}`;
      await kit.db.sql`delete from groups_notices where person_id = ${p}`;
      await kit.db.sql`delete from groups_flags where person_id = ${p}`;
      await kit.db.sql`delete from groups_visits where person_id = ${p}`;
      await kit.db.sql`delete from groups_aid_blocks where person_id = ${p}`;
      await kit.db.sql`delete from groups_aid_greeted where person_id = ${p}`;
      await kit.db.sql`
        update groups_aid_log set said = '', person_id = null where person_id = ${p}
      `;
    });

    // Each group's mod aid: its page, its settings and its reading of new comments.
    mountModAid(router, kit);

    // The Group List, as on the old site: a table of groups and their admins. Signed in, it
    // shows the groups other people run (or My Groups), with join, leave and log in as the group.
    router.get("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      const mine = c.req.query("user") !== undefined && me !== null;
      const words = (c.req.query("q") ?? "").trim().slice(0, 100);
      const like = `%${words.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
      const closed =
        me !== null && (actor.level === "admin" || actor.level === "master_admin")
          ? []
          : await closedGroups(kit.db, me);
      const rows = await kit.db.sql<
        {
          id: string;
          name: string;
          about: string;
          owner_id: string;
          join_mode: string;
          logo_key: string | null;
          status: string | null;
          members: number;
          private: boolean;
        }[]
      >`
        select g.private, g.id, g.name, g.about, g.owner_id, g.join_mode, g.logo_key,
          (select m.status from groups_members m where m.group_id = g.id and m.person_id = ${me ?? ""})
            as status,
          (select count(*)::int from groups_members m where m.group_id = g.id and m.status = 'member')
            as members
        from groups_groups g
        where not g.layer_only and not g.id = any(${closed})
          and (${me === null} or ${mine} or g.owner_id <> ${me ?? ""})
          and (not ${mine} or exists (select 1 from groups_members m
            where m.group_id = g.id and m.person_id = ${me ?? ""} and m.status = 'member'))
          and (${words === ""} or g.name ilike ${like} or g.about ilike ${like})
        order by members desc, g.created_at desc, g.id limit 1000
      `;
      const openCounts = await openTaskCounts(
        kit.db,
        rows.map((r) => r.id),
      );
      const flagged = new Set(
        me === null
          ? []
          : (
              await kit.db.sql<{ group_id: string }[]>`
                select group_id from groups_flags where person_id = ${me} and open
              `
            ).map((r) => r.group_id),
      );
      const owners = new Map<string, string>();
      for (const r of rows)
        if (!owners.has(r.owner_id))
          owners.set(r.owner_id, (await nameOf(kit.db, r.owner_id)) ?? "");
      const myGroups = me === null ? [] : await groupsOf(kit.db, me);
      const acting = me === null ? null : await actingGroup(kit.db, me);
      const myName = me === null ? "" : ((await nameOf(kit.db, me)) ?? "");
      const actAs = (group: string, label: string, confirmText?: string) => (
        <form
          class="inline"
          method="post"
          action="/groups/act-as"
          onsubmit={confirmText === undefined ? undefined : `return confirm('${confirmText}')`}
        >
          <input type="hidden" name="back" value="/groups" />
          <input type="hidden" name="group" value={group} />
          <button class={group === "" ? "as-link text-danger" : "as-link"} type="submit">
            {label}
          </button>
        </form>
      );
      const body = (
        <div class="center">
          <Note note={c.req.query("note")} />
          <div class="list-head">
            <h1>Group List</h1>
            <div>
              {me === null ? null : (
                <form method="post" action="/groups/act-as">
                  <input type="hidden" name="back" value="/groups" />
                  <span>Select Group </span>
                  <select name="group" aria-label="Select Group" onchange="this.form.submit()">
                    <option value="" selected={acting === null}>
                      {titleCase(myName)} (as individual)
                    </option>
                    {myGroups.map((g) => (
                      <option value={g.id} selected={acting === g.id}>
                        {titleCase(g.name)}
                      </option>
                    ))}
                  </select>
                  <noscript>
                    <button class="button button-plain small" type="submit">
                      Set
                    </button>
                  </noscript>
                </form>
              )}
            </div>
            <div class="list-head-end">
              {me === null ? null : (
                <>
                  {mine ? (
                    <a class="button button-main" href="/groups">
                      All Groups
                    </a>
                  ) : (
                    <a class="button button-main" href="/groups?user=me">
                      My Groups
                    </a>
                  )}
                  {allowed(actor, "groups.create") ? (
                    <a class="button button-main" href="/groups/new">
                      Add New Group
                    </a>
                  ) : null}
                </>
              )}
            </div>
          </div>
          <form class="group-search" method="get" action="/groups">
            {mine ? <input type="hidden" name="user" value="me" /> : null}
            <input
              type="search"
              name="q"
              value={words}
              placeholder="Find a group: try a cause, a place or a skill"
              aria-label="Find a group"
            />
            <button class="button button-main" type="submit">
              Search
            </button>
          </form>
          {rows.length === 0 ? (
            <p class="meta">{words === "" ? "No groups yet." : `No groups match "${words}".`}</p>
          ) : null}
          <div class="group-rows">
            {rows.map((g) => {
              const owner = owners.get(g.owner_id) ?? "";
              const isOwner = me === g.owner_id;
              const member = g.status === "member";
              const open = openCounts.get(g.id) ?? 0;
              return (
                <div class="card group-row">
                  <a href={`/groups/${g.id}`} tabindex={-1} aria-hidden="true">
                    {g.logo_key === null ? (
                      <span class="group-initial">{(g.name.trim()[0] ?? "?").toUpperCase()}</span>
                    ) : (
                      <img class="group-logo" src={`/groups/${g.id}/logo`} alt="" />
                    )}
                  </a>
                  <div class="group-row-text">
                    <h2>
                      <a href={`/groups/${g.id}`}>{g.name}</a>
                      {g.private ? <span class="group-badge">Private</span> : null}
                    </h2>
                    <p class="meta">
                      {g.members} {g.members === 1 ? "member" : "members"} - {open}{" "}
                      {open === 1 ? "open task" : "open tasks"} - Admin:{" "}
                      <a href={`/posts/by/${encodeURIComponent(owner)}`}>{owner}</a>
                    </p>
                    {g.about === "" || g.about === g.name ? null : <p>{shortText(g.about, 220)}</p>}
                  </div>
                  <div class="group-row-end">
                    {me === null || isOwner || member || g.status !== null ? null : (
                      <form class="inline" method="post" action={`/groups/${g.id}/join`}>
                        <input type="hidden" name="back" value="/groups" />
                        <button class="button button-main" type="submit">
                          {g.join_mode === "open" ? "Join" : "Request to Join"}
                        </button>
                      </form>
                    )}
                    {g.status === "requested" ? (
                      <span class="group-badge">Request pending</span>
                    ) : null}
                    {member && !isOwner ? (
                      <form
                        class="inline"
                        method="post"
                        action={`/groups/${g.id}/leave`}
                        onsubmit="return confirm('Once left, groups cannot be rejoined without insider permission')"
                      >
                        <input type="hidden" name="back" value="/groups" />
                        <button class="as-link text-danger" type="submit">
                          Leave Group
                        </button>
                      </form>
                    ) : null}
                    {me !== null && (member || isOwner)
                      ? acting === g.id
                        ? actAs("", "Logout", "Are you sure you want to logout?")
                        : actAs(g.id, "Login")
                      : null}
                    {me === null || isOwner ? null : flagged.has(g.id) ? (
                      <form class="inline" method="post" action={`/groups/${g.id}/unflag`}>
                        <button class="button button-main" type="submit" title="Un-Flag this group">
                          <Icon name="flag" label="Un-Flag this group" />
                        </button>
                      </form>
                    ) : (
                      <a class="button button-plain" href={`#flag-${g.id}`} title="Flag this group">
                        <Icon name="flag-checkered" label="Flag this group" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {me === null
            ? null
            : rows
                .filter((g) => g.owner_id !== me && !flagged.has(g.id))
                .map((g) => (
                  <Modal id={`flag-${g.id}`} title="Report this version">
                    <form method="post" action={`/groups/${g.id}/flag`}>
                      <TextArea label="Reason" name="reason" quiet id={`flag-reason-${g.id}`} />
                      <button class="button button-main" type="submit">
                        Create
                      </button>
                    </form>
                  </Modal>
                ))}
        </div>
      );
      return screen(c, kit, "Group List", body, { bare: true });
    });

    // Flag a group from the Group List, with a reason, as on the old site. Not your own group.
    router.post("/:id/flag", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const back = (note: string) => c.redirect(`/groups?note=${encodeURIComponent(note)}`, 303);
      if (group.ownerId === me) return back("You can't flag your own group.");
      const form = await c.req.parseBody();
      const raw = typeof form["reason"] === "string" ? form["reason"].trim().slice(0, 5000) : "";
      if (raw === "") return back("Reason can't be blank");
      const checked = await kit.doorIn.takeIn(raw, "profile");
      if (!checked.ok) return back("That reason is not allowed.");
      const had = await kit.db.sql`
        select 1 from groups_flags where group_id = ${group.id} and person_id = ${me} and open
      `;
      if (had.length === 0) {
        await kit.db.sql`
          insert into groups_flags (id, group_id, person_id, reason)
          values (${newId()}, ${group.id}, ${me}, ${checked.text})
        `;
      }
      return back("Flag was successfully added.");
    });

    // Take your flag off a group.
    router.post("/:id/unflag", async (c) => {
      const me = (await actorOf(kit.db, c)).personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      await kit.db.sql`delete from groups_flags where group_id = ${id} and person_id = ${me}`;
      return c.redirect(`/groups?note=${encodeURIComponent("You have unflagged this Group")}`, 303);
    });

    // Keeps an uploaded logo, replacing the old one. Returns false when the file is not a
    // JPEG or PNG picture of a sensible size.
    const saveLogo = async (groupId: string, form: Record<string, unknown>): Promise<boolean> => {
      const f = form["logo"];
      if (!(f instanceof File) || f.size === 0) return true;
      if (f.size > 3 * 1024 * 1024) return false;
      const bytes = new Uint8Array(await f.arrayBuffer());
      const type = pictureType(bytes);
      if (type === null) return false;
      const key = `groups/${groupId}/logo-${newId()}`;
      await kit.files.put(key, { bytes, type });
      const before = await kit.db.sql<{ logo_key: string | null }[]>`
        select logo_key from groups_groups where id = ${groupId}
      `;
      await kit.db
        .sql`update groups_groups set logo_key = ${key}, logo_type = ${type} where id = ${groupId}`;
      const old = before[0]?.logo_key;
      if (old !== undefined && old !== null) await kit.files.remove(old);
      return true;
    };

    // New group, or a new layer of a group (Add Layer sends layer_of).
    router.get("/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "groups.create")) return c.redirect("/accounts/sign-in", 303);
      const wanted = c.req.query("layer_of") ?? "";
      const layerOf = (await maySeeGroup(kit.db, actor, wanted))
        ? await groupById(kit.db, wanted)
        : null;
      return screen(
        c,
        kit,
        "New group",
        <GroupForm name="" about="" joinMode="open" layerOf={layerOf?.id} />,
      );
    });

    router.post("/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "groups.create") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const name = text(form, "name");
      const about = text(form, "about");
      const joinMode = text(form, "join") === "request" ? "request" : "open";
      const asked = await groupById(kit.db, text(form, "layer_of"));
      const parent = asked !== null && (await maySeeGroup(kit.db, actor, asked.id)) ? asked : null;
      const isPrivate = parent === null && text(form, "private") === "yes";
      const parentId = parent === null ? null : (parent.parentId ?? parent.id);
      const again = (problem: string) =>
        screen(
          c,
          kit,
          "New group",
          <GroupForm
            name={name}
            about={about}
            joinMode={joinMode}
            problem={problem}
            layerOf={parentId ?? undefined}
            isPrivate={isPrivate}
          />,
        );
      const n = await kit.doorIn.takeIn(name, "site");
      if (!n.ok || n.text.length > 100) return again("Please give the group a short name.");
      const a = await kit.doorIn.takeIn(about === "" ? n.text : about, "site");
      if (!a.ok) return again("Something in the body is not allowed.");
      const id = newId();
      await kit.db.sql`
        insert into groups_groups
          (id, name, about, owner_id, join_mode, parent_id, layer_only, private)
        values (${id}, ${n.text}, ${a.text}, ${actor.personId}, ${joinMode}, ${parentId},
          ${parentId !== null}, ${isPrivate})
      `;
      await kit.db.sql`
        insert into groups_members (group_id, person_id, status)
        values (${id}, ${actor.personId}, 'member')
      `;
      if (isPrivate) await aidOff(id);
      if (!(await saveLogo(id, form)))
        return c.redirect(
          `/groups/${id}?note=${encodeURIComponent("The logo must be a JPEG or PNG picture.")}`,
          303,
        );
      const by = { personId: actor.personId, throughAssistant: false };
      await kit.events.emit("groups.created", by, null, { groupId: id, name: n.text });
      // The pop-up about mod aids opens once, after a person creates their first group (LNP28).
      const hello = parentId === null && !isPrivate && (await greetAid(kit.db, actor.personId));
      return c.redirect(
        `/groups/${id}?note=${encodeURIComponent("Group was successfully created.")}` +
          (hello ? "#mod-aid-hello" : ""),
        303,
      );
    });

    router.get("/:id/edit", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (!(await runsGroup(kit.db, actor, group.id)))
        return c.redirect(`/groups/${group.id}`, 303);
      return screen(
        c,
        kit,
        "Edit Group",
        <GroupForm
          name={group.name}
          about={group.about}
          joinMode={group.joinMode}
          editing={group.id}
          layerOf={group.parentId ?? undefined}
          owns={actor.personId === group.ownerId}
          isPrivate={group.private}
        />,
      );
    });

    router.post("/:id/edit", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (!(await runsGroup(kit.db, actor, group.id)))
        return c.redirect(`/groups/${group.id}`, 303);
      const owns = actor.personId === group.ownerId;
      const form = await c.req.parseBody();
      const name = text(form, "name");
      const about = text(form, "about");
      const joinMode =
        group.parentId !== null
          ? group.joinMode
          : text(form, "join") === "request"
            ? "request"
            : "open";
      const isPrivate = group.parentId !== null ? group.private : text(form, "private") === "yes";
      const again = (problem: string) =>
        screen(
          c,
          kit,
          "Edit Group",
          <GroupForm
            name={name}
            about={about}
            joinMode={joinMode}
            problem={problem}
            editing={group.id}
            layerOf={group.parentId ?? undefined}
            owns={owns}
            isPrivate={isPrivate}
          />,
        );
      const n = await kit.doorIn.takeIn(name, "site");
      if (!n.ok || n.text.length > 100) return again("Please give the group a short name.");
      let body = "";
      if (about !== "") {
        const a = await kit.doorIn.takeIn(about, "site");
        if (!a.ok) return again("Something in the body is not allowed.");
        body = a.text;
      }
      await kit.db.sql`
        update groups_groups set name = ${n.text}, about = ${body}, join_mode = ${joinMode}
        where id = ${group.id}
      `;
      if (group.parentId === null && isPrivate !== group.private) {
        await kit.db.sql`update groups_groups set private = ${isPrivate} where id = ${group.id}`;
        await groupPostsChanged(kit.db, await withLayers(kit.db, group.id), false);
        if (isPrivate) await aidOff(group.id);
      }
      if (!(await saveLogo(group.id, form)))
        return again("The logo must be a JPEG or PNG picture.");
      return c.redirect(
        `/groups/${group.id}?note=${encodeURIComponent("Group was successfully updated.")}`,
        303,
      );
    });

    // Destroy: the group, its layers, members, invitations and bell lines go. Only its owner may.
    router.post("/:id/delete", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "groups.manage", { ownerId: group.ownerId, members: [] }))
        return c.redirect(`/groups/${group.id}`, 303);
      const keys = await kit.db.sql<{ logo_key: string | null }[]>`
        select logo_key from groups_groups where id = ${group.id} or parent_id = ${group.id}
      `;
      await dropGroup(group.id);
      for (const k of keys) if (k.logo_key !== null) await kit.files.remove(k.logo_key);
      const back = group.parentId === null ? "/groups" : `/groups/${group.parentId}`;
      return c.redirect(
        `${back}?note=${encodeURIComponent("Group was successfully destroyed.")}`,
        303,
      );
    });

    // Picks who this person speaks for: themselves, or one of their groups.
    router.post("/act-as", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const groupId = text(form, "group");
      const back = text(form, "back");
      const mine = await groupsOf(kit.db, actor.personId);
      await kit.db.sql`delete from groups_acting where person_id = ${actor.personId}`;
      if (
        mine.some((g) => g.id === groupId) &&
        allowed(actor, "groups.act-as", {
          ownerId: actor.personId,
          members: [],
        })
      ) {
        await kit.db.sql`
          insert into groups_acting (person_id, group_id) values (${actor.personId}, ${groupId})
        `;
      }
      return c.redirect(back.startsWith("/") && !back.startsWith("//") ? back : "/posts", 303);
    });

    // One group's page. Up top: the group, how big and busy it is, and the one button to join.
    // Then tabs: Overview (about, what's new, help wanted, the AI helper), Talk (topics), Tasks,
    // Members (with join requests and admins) and Posts. Tabs open by address (#talk, #topics,
    // #tasks, #members, #posts), so links and the old pop-up addresses land on the right one.
    router.get("/:id", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      const members = await membersOf(kit.db, group.id);
      const mine = members.find((m) => m.personId === me);
      const isOwner = me !== null && me === group.ownerId;
      const isMember = mine?.status === "member";
      const isLayer = group.parentId !== null;
      const runs = await runsGroup(kit.db, actor, group.id);
      const joined = members.filter((m) => m.status === "member");
      const asking = members.filter((m) => m.status === "requested");
      const invite = me === null ? undefined : (await invitesOf(kit.db, group.id)).get(me);
      const names = new Map<string, string>();
      const nameFor = async (id: string) => {
        if (!names.has(id)) names.set(id, (await nameOf(kit.db, id)) ?? "?");
        return names.get(id) ?? "?";
      };
      for (const m of members) await nameFor(m.personId);
      await nameFor(group.ownerId);
      const adminNames = joined.filter((m) => m.admin).map((m) => names.get(m.personId) ?? "?");
      const posts = await postsOfGroup(kit.db, actor, group.id);
      for (const p of posts) await nameFor(p.ownerId);
      const tasks = await groupTasks(kit.db, group.id);
      for (const t of tasks) await nameFor(t.personId);
      const openTasks = tasks.filter((t) => t.status !== "Completed Tasks");
      const talk = await latestTopics(kit.db, group.id, 10);
      for (const t of talk) await nameFor(t.personId);
      const topics = await topicCount(kit.db, group.id);
      const lastVisit = me === null ? null : await visit(kit.db, group.id, me);
      const noticeCount = await kit.db.sql<{ n: number }[]>`
        select count(*)::int as n from groups_notices where group_id = ${group.id}
      `;
      const hasNotices = (noticeCount[0]?.n ?? 0) > 0;
      const joins = await kit.db.sql<{ person_id: string; kind: string; at: Date }[]>`
        select person_id, kind, at from groups_notices where group_id = ${group.id} and kind = 'joined'
        order by at desc limit 10
      `;
      for (const j of joins) await nameFor(j.person_id);
      const top = group.parentId === null ? group : await groupById(kit.db, group.parentId);
      const layers = top === null ? [] : await layersOf(kit.db, top.id);
      const base = `/groups/${group.id}`;
      // People who can be invited: everyone not in the group and not already invited.
      let invitable: { personId: string; name: string }[] = [];
      const words = (c.req.query("q") ?? "").trim();
      if (runs && !isLayer) {
        const invited = await invitesOf(kit.db, group.id);
        invitable = (await peopleMatching(kit.db, words)).filter(
          (p) =>
            p.personId !== me &&
            !joined.some((m) => m.personId === p.personId) &&
            invited.get(p.personId) !== "pending",
        );
      }
      const canAsk =
        me !== null &&
        !isOwner &&
        mine === undefined &&
        !isLayer &&
        invite === undefined &&
        allowed(actor, "groups.ask-to-join");
      const personLink = (id: string) => (
        <a href={`/posts/by/${encodeURIComponent(names.get(id) ?? "")}`}>{names.get(id)}</a>
      );
      // What's new: newest topics, tasks, posts and joins, marked when newer than the last visit.
      type News = { at: Date; line: unknown; href: string };
      const news: News[] = [
        ...talk.map((t) => ({
          at: t.at,
          href: "#topics",
          line: (
            <>
              <b>{names.get(t.personId)}</b> {t.reply ? "replied in Talk: " : "started a topic: "}
              <span class="meta">{shortText(t.body, 90)}</span>
            </>
          ),
        })),
        ...tasks.slice(0, 10).map((t) => ({
          at: t.at,
          href: `#task-${t.id}`,
          line: (
            <>
              <b>{names.get(t.personId)}</b> added a task: {t.title}
            </>
          ),
        })),
        ...posts.slice(0, 10).map((p) => ({
          at: p.createdAt,
          href: `/posts/${p.number}`,
          line: (
            <>
              <b>{names.get(p.ownerId)}</b> posted: {p.title}
            </>
          ),
        })),
        ...joins.map((j) => ({
          at: j.at,
          href: "#members",
          line: (
            <>
              <b>{names.get(j.person_id)}</b> joined the group
            </>
          ),
        })),
      ]
        .sort((a, b) => b.at.getTime() - a.at.getTime())
        .slice(0, 8);
      const newCount = lastVisit === null ? 0 : news.filter((n) => n.at > lastVisit).length;
      const helperOn = me !== null && kit.ai !== null && kit.chatbot.member === "";
      const ask = (label: string, says: string) => (
        <form class="inline" method="post" action="/assistants/send">
          <input type="hidden" name="thread" value="" />
          <input type="hidden" name="group" value={group.id} />
          <input type="hidden" name="body" value={says} />
          <button class="button button-plain" type="submit">
            {label}
          </button>
        </form>
      );
      const stat = (n: number, one: string, many: string) => (
        <span>
          <b>{n}</b> {n === 1 ? one : many}
        </span>
      );
      const body = (
        <div class="group-page">
          <Note note={c.req.query("note")} />
          <div class="group-top small-buttons">
            {isLayer ? (
              <a class="button button-main" href={`/groups/${group.parentId ?? ""}`}>
                Back
              </a>
            ) : (
              <a class="button button-white" href="/groups">
                Back to Groups
              </a>
            )}
            <span class="group-top-end">
              {isMember && hasNotices ? (
                <a
                  class="group-bell"
                  href={`${base}/notifications`}
                  aria-label="Group notifications"
                >
                  <Icon name="bell" size="big" />
                </a>
              ) : null}
              {runs ? (
                <a class="button button-main" href={`${base}/edit`}>
                  {isLayer ? "Edit Layer" : "Edit"}
                </a>
              ) : null}
              {runs ? (
                <a class="button button-main" href={`/groups/${top?.id ?? group.id}/mod-aid`}>
                  Mod aid
                </a>
              ) : (
                <a
                  class="button button-grey"
                  href={`/groups/${top?.id ?? group.id}/mod-aid/instructions`}
                >
                  Mod aid's instructions
                </a>
              )}
              <details class="drop">
                <summary class="button button-grey">
                  Layers <span class="caret">&#9660;</span>
                </summary>
                <div class="drop-menu">
                  {isLayer && top !== null ? <a href={`/groups/${top.id}`}>Default Layer</a> : null}
                  <a href={`/groups/new?layer_of=${top?.id ?? group.id}`}>Add Layer</a>
                  {layers.map((l) => (
                    <a href={`/groups/${l.id}`}>{l.name}</a>
                  ))}
                </div>
              </details>
            </span>
          </div>
          <header class="card group-hero">
            {group.logo === null ? (
              <span class="group-initial" aria-hidden="true">
                {(group.name.trim()[0] ?? "?").toUpperCase()}
              </span>
            ) : (
              <img class="group-logo" src={`/groups/${group.id}/logo`} alt="" />
            )}
            <div class="group-hero-text">
              {isLayer ? <p class="group-kind">Layer of {top?.name ?? ""}</p> : null}
              <h1 class="group-name">{group.name}</h1>
              {group.private ? (
                <p class="group-kind">Private: only members and Needpedia's admins see it</p>
              ) : null}
              <p class="group-stats">
                {stat(joined.length, "member", "members")}
                {stat(openTasks.length, "open task", "open tasks")}
                {stat(topics, "topic", "topics")}
                {stat(posts.length, "post", "posts")}
              </p>
              <p class="group-run">
                Run by {personLink(group.ownerId)}
                {adminNames.length === 0 ? null : <> with {adminNames.join(", ")}</>}
              </p>
              <div class="group-act">
                {canAsk ? (
                  <form class="inline" method="post" action={`${base}/join`}>
                    <button class="button button-main button-big" type="submit">
                      {group.joinMode === "open" ? "Join" : "Request to Join"}
                    </button>
                  </form>
                ) : null}
                {me === null && !isLayer ? (
                  <a class="button button-main button-big" href="/accounts/sign-in">
                    Sign in to join
                  </a>
                ) : null}
                {mine?.status === "requested" ? (
                  <span class="group-badge">Request pending</span>
                ) : null}
                {invite === "pending" && !isMember ? (
                  <form class="inline" method="post" action={`${base}/accept-invite`}>
                    <button class="button button-green button-big" type="submit">
                      Join Group
                    </button>
                  </form>
                ) : null}
                {isOwner ? <span class="group-badge">You run this group</span> : null}
                {isMember && !isOwner ? (
                  <>
                    <span class="group-badge">
                      {mine.admin ? "You're an admin" : "You're a member"}
                    </span>
                    <form
                      class="inline"
                      method="post"
                      action={`${base}/leave`}
                      onsubmit="return confirm('Once left, groups cannot be rejoined without insider permission')"
                    >
                      <button class="as-link text-danger" type="submit">
                        Leave Group
                      </button>
                    </form>
                  </>
                ) : null}
              </div>
            </div>
          </header>
          <nav class="group-tabs" aria-label="Group sections">
            <a href="#overview">
              Overview{newCount > 0 ? <span class="tab-new">{newCount}</span> : null}
            </a>
            <a href="#topics">Talk</a>
            <a href="#tasks">Tasks</a>
            <a href="#members">
              Members
              {runs && asking.length > 0 ? <span class="tab-new">{asking.length}</span> : null}
            </a>
            <a href="#posts">Posts</a>
          </nav>
          <section class="tab-panel" id="overview">
            <div class="card group-box">
              <h2>About</h2>
              <p class="group-about">{group.about === "" ? "No description yet." : group.about}</p>
            </div>
            {helperOn ? (
              <div class="card group-box group-helper">
                <h2>Ask the AI helper</h2>
                <p class="meta">The helper reads this group's tasks, talk and members to answer.</p>
                <div class="group-asks">
                  {isMember || isOwner ? (
                    <>
                      {ask(
                        "Catch me up",
                        `Catch me up on ${group.name}: what has happened since my last visit?`,
                      )}
                      {ask(
                        "Which tasks fit me?",
                        `Which open tasks in ${group.name} could I help with?`,
                      )}
                      {ask(
                        "Who could take a task?",
                        `Who in ${group.name} could take its open tasks?`,
                      )}
                      {ask("Help me write a topic", `Help me write a new topic for ${group.name}.`)}
                    </>
                  ) : (
                    <>
                      {ask("Is this group for me?", `Is ${group.name} a good fit for me?`)}
                      {ask(
                        "What do they need help with?",
                        `What does ${group.name} need help with?`,
                      )}
                    </>
                  )}
                </div>
              </div>
            ) : null}
            <div class="card group-box">
              <h2>
                What's new
                {newCount > 0 ? (
                  <span class="tab-new">{newCount} since your last visit</span>
                ) : null}
              </h2>
              {news.length === 0 ? (
                <p class="meta">Nothing yet. Start a topic or add a task to get things going.</p>
              ) : (
                <ul class="group-news">
                  {news.map((n) => (
                    <li class={lastVisit !== null && n.at > lastVisit ? "is-new" : undefined}>
                      <a href={n.href}>{n.line}</a>
                      <span class="meta"> {day(n.at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {openTasks.length === 0 ? null : (
              <div class="card group-box">
                <h2>Help wanted</h2>
                <ul class="group-news">
                  {openTasks.slice(0, 4).map((t) => (
                    <li>
                      <a href={`#task-${t.id}`}>{t.title}</a>
                      <span class="meta">
                        {" "}
                        {t.priority}, {t.hours} hrs
                        {t.skills.length === 0 ? "" : `, ${t.skills.slice(0, 4).join(", ")}`}
                        {t.assigneeId === null
                          ? ""
                          : `, taken by ${names.get(t.assigneeId) ?? "someone"}`}
                      </span>
                    </li>
                  ))}
                </ul>
                <a href="#tasks">See all tasks</a>
              </div>
            )}
          </section>
          <section class="tab-panel" id="talk">
            {await topicsSection(c, kit, actor, group)}
          </section>
          <section class="tab-panel" id="work">
            {await tasksSection(c, kit, actor, group)}
          </section>
          <section class="tab-panel" id="members">
            {runs && asking.length > 0 ? (
              <div class="card group-box" id="request">
                <h2>Requests List</h2>
                <p>
                  <a href="#members">See all members ({joined.length})</a>
                </p>
                <ul class="people-list">
                  {asking.map((m) => (
                    <li>
                      <span class="person-dot">
                        <PersonPicture personId={m.personId} />
                      </span>
                      <div>
                        <h5>{personLink(m.personId)}</h5>
                        <form
                          class="inline"
                          method="post"
                          action={`${base}/answer/${m.personId}/yes`}
                        >
                          <button class="pill pill-info" type="submit" title="Accept Request">
                            <Icon name="check" label="Accept Request" />
                          </button>
                        </form>
                        <form
                          class="inline"
                          method="post"
                          action={`${base}/answer/${m.personId}/no`}
                          onsubmit="return confirm('Are you sure?')"
                        >
                          <button class="pill pill-danger" type="submit" title="Reject Request">
                            <Icon name="trash" label="Reject Request" />
                          </button>
                        </form>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div class="card group-box">
              <div class="group-box-head">
                <h2>Members ({joined.length})</h2>
                {runs && !isLayer ? (
                  <a class="button button-main" href="#invite">
                    Invite Users
                  </a>
                ) : null}
              </div>
              {me === null ? (
                <p class="meta">Sign in to see who is in this group.</p>
              ) : (
                <ul class="people-list">
                  {joined.map((m) => (
                    <li>
                      <span class="person-dot">
                        <PersonPicture personId={m.personId} />
                      </span>
                      <div>
                        <h5>
                          {personLink(m.personId)}{" "}
                          {m.personId === group.ownerId ? (
                            <span class="group-badge">Owner</span>
                          ) : m.admin ? (
                            <span class="group-badge">Admin</span>
                          ) : null}
                        </h5>
                        {isOwner && m.personId !== group.ownerId ? (
                          <form class="inline" method="post" action={`${base}/admin/${m.personId}`}>
                            <input type="hidden" name="make" value={m.admin ? "no" : "yes"} />
                            <button class="as-link small" type="submit">
                              {m.admin ? "Remove admin" : "Make admin"}
                            </button>
                          </form>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
          <section class="tab-panel" id="posts">
            <div class="card group-box">
              <h2>Posts</h2>
              {posts.length === 0 ? (
                <p class="meta">No posts for this group yet.</p>
              ) : (
                <table class="old-table">
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Post type</th>
                      <th>Created at</th>
                      <th>User</th>
                    </tr>
                  </thead>
                  <tbody>
                    {posts.map((p) => (
                      <tr>
                        <td>
                          <a href={`/posts/${p.number}`}>{p.title}</a>
                        </td>
                        <td>{p.type === "quick" ? "quick_share" : p.type}</td>
                        <td>{p.createdAt.toISOString().slice(0, 10)}</td>
                        <td>{personLink(p.ownerId)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
          {runs && !isLayer ? (
            <Modal id="invite" title="Invite people">
              <form class="search" method="get" action={`${base}#invite`}>
                <input
                  type="search"
                  name="q"
                  value={words}
                  placeholder="Search for users..."
                  aria-label="Search for users"
                />
              </form>
              <ul class="people-list">
                {invitable.map((p) => (
                  <li>
                    <span class="person-dot">
                      <PersonPicture personId={p.personId} />
                    </span>
                    <div>
                      <h5>{p.name}</h5>
                      <form method="post" action={`${base}/invite/${p.personId}`}>
                        <button class="pill pill-info" type="submit">
                          Invite
                        </button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            </Modal>
          ) : null}
          {runs ? <AidHello groupId={top?.id ?? group.id} /> : null}
        </div>
      );
      return screen(c, kit, group.name, body, { bare: true });
    });

    // The group's logo picture.
    router.get("/:id/logo", async (c) => {
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const rows = await kit.db.sql<{ logo_key: string | null }[]>`
        select logo_key from groups_groups where id = ${id}
      `;
      const key = rows[0]?.logo_key;
      if (key === undefined || key === null) return c.notFound();
      const file = await kit.files.get(key);
      if (file === null) return c.notFound();
      return c.body(new Uint8Array(file.bytes), 200, {
        "content-type": file.type,
        "cache-control": "private, max-age=86400",
      });
    });

    // The owner makes a member an admin, or takes it back. Admins answer join requests, invite
    // people, edit the group's details and run its tasks.
    router.post("/:id/admin/:personId", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const holder = { ownerId: group.ownerId, members: [] };
      if (!allowed(actor, "groups.manage", holder) || actor.personId === null)
        return c.redirect(`/groups/${group.id}`, 303);
      const personId = c.req.param("personId");
      const make = text(await c.req.parseBody(), "make") === "yes";
      const back = `/groups/${group.id}`;
      const changed = await kit.db.sql`
        update groups_members set admin = ${make}
        where group_id = ${group.id} and person_id = ${personId} and status = 'member'
          and person_id <> ${group.ownerId}
        returning person_id
      `;
      if (changed.length === 0)
        return c.redirect(`${noted(back, "Member not found.")}#members`, 303);
      const who = (await nameOf(kit.db, actor.personId)) ?? "Someone";
      const says = make
        ? `${who} made you an admin of ${group.name}`
        : `${who} took back your admin role in ${group.name}`;
      await tell(kit, actor.personId, personId, says, back, { topic: "answered" });
      const name = (await nameOf(kit.db, personId)) ?? "They";
      const note = make ? `${name} is now an admin.` : `${name} is no longer an admin.`;
      return c.redirect(`${noted(back, note)}#members`, 303);
    });

    // Asks to join (or joins an open group). Someone turned down, or who left, cannot ask
    // again: only an invitation brings them back.
    router.post("/:id/join", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null || !allowed(actor, "groups.ask-to-join"))
        return c.redirect("/accounts/sign-in", 303);
      const back = await backTo(c, `/groups/${group.id}`);
      if (group.parentId !== null || me === group.ownerId || group.private)
        return c.redirect(back, 303);
      const status = group.joinMode === "open" ? "member" : "requested";
      const made = await kit.db.sql`
        insert into groups_members (group_id, person_id, status)
        values (${group.id}, ${me}, ${status}) on conflict do nothing returning person_id
      `;
      if (made.length > 0) {
        await addNotice(kit.db, group.id, me, status === "member" ? "joined" : "asked");
        const who = (await nameOf(kit.db, me)) ?? "Someone";
        const says =
          status === "member"
            ? `${who} joined ${group.name}`
            : `${who} requested to join ${group.name} group`;
        const g = `/groups/${group.id}`;
        for (const to of [group.ownerId, ...(await adminIdsOf(kit.db, group.id))])
          await tell(
            kit,
            me,
            to,
            says,
            g,
            status === "member"
              ? { topic: "joined" }
              : {
                  topic: "asked",
                  key: askKey(group.id, me),
                  buttons: [
                    { label: "View profile", href: `/posts/by/${encodeURIComponent(who)}` },
                    { label: "Accept Request", post: `${g}/answer/${me}/yes` },
                    {
                      label: "Reject Request",
                      post: `${g}/answer/${me}/no`,
                      confirm: "Are you sure?",
                      kind: "danger",
                    },
                  ],
                },
          );
      }
      const note =
        made.length === 0 || status === "member" ? "" : "Request has been sent successfully.";
      const sep = back.includes("?") ? "&" : "?";
      return c.redirect(note === "" ? back : `${back}${sep}note=${encodeURIComponent(note)}`, 303);
    });

    router.post("/:id/leave", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      const back = await backTo(c, `/groups/${group.id}`);
      if (me === null || me === group.ownerId) return c.redirect(back, 303);
      const gone = await kit.db.sql`
        update groups_members set status = 'left'
        where group_id = ${group.id} and person_id = ${me} and status = 'member'
        returning person_id
      `;
      if (gone.length === 0)
        return c.redirect(
          `${back}${back.includes("?") ? "&" : "?"}note=${encodeURIComponent("You are not a member of this group.")}`,
          303,
        );
      await kit.db
        .sql`delete from groups_acting where person_id = ${me} and group_id = ${group.id}`;
      await addNotice(kit.db, group.id, me, "left");
      const who = (await nameOf(kit.db, me)) ?? "Someone";
      await tell(
        kit,
        me,
        group.ownerId,
        `${who} left the ${group.name} group`,
        `/groups/${group.id}`,
      );
      return c.redirect(
        `${back}${back.includes("?") ? "&" : "?"}note=${encodeURIComponent("You have left the group.")}`,
        303,
      );
    });

    // The owner says yes or no to someone who asked to join.
    router.post("/:id/answer/:personId/:yes", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (!(await runsGroup(kit.db, actor, group.id)) || actor.personId === null)
        return c.redirect(`/groups/${group.id}`, 303);
      const personId = c.req.param("personId");
      const yes = c.req.param("yes") === "yes";
      const changed = await kit.db.sql`
        update groups_members set status = ${yes ? "member" : "rejected"}
        where group_id = ${group.id} and person_id = ${personId} and status = 'requested'
        returning person_id
      `;
      const back = await backTo(c, `/groups/${group.id}`);
      await settle(kit, actor.personId, askKey(group.id, personId));
      if (changed.length === 0) return c.redirect(noted(back, "Request not found."), 303);
      if (yes) await addNotice(kit.db, group.id, personId, "joined");
      const who = (await nameOf(kit.db, actor.personId)) ?? "Someone";
      const says = yes
        ? `${who} accepted your request to join ${group.name} group`
        : `Your request to join ${group.name} group has been rejected.`;
      await tell(kit, actor.personId, personId, says, `/groups/${group.id}`, { topic: "answered" });
      const note = yes ? "Request accepted." : "Request rejected.";
      return c.redirect(noted(back, note), 303);
    });

    // The owner invites someone from the Invite Users pop-up.
    router.post("/:id/invite/:personId", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (!(await runsGroup(kit.db, actor, group.id)) || actor.personId === null)
        return c.redirect(`/groups/${group.id}`, 303);
      const personId = c.req.param("personId");
      const name = isId(personId) ? await nameOf(kit.db, personId) : null;
      const say = (note: string) =>
        c.redirect(`/groups/${group.id}?note=${encodeURIComponent(note)}`, 303);
      if (name === null) return say("Group or user not found.");
      const members = await membersOf(kit.db, group.id);
      if (members.some((m) => m.personId === personId && m.status === "member"))
        return say("User is already a member of this group.");
      if ((await invitesOf(kit.db, group.id)).get(personId) === "pending")
        return say("User is already invited to this group.");
      await kit.db.sql`
        delete from groups_invites where group_id = ${group.id} and person_id = ${personId}
      `;
      await kit.db.sql`
        insert into groups_invites (group_id, person_id, status) values (${group.id}, ${personId}, 'pending')
      `;
      const who = (await nameOf(kit.db, actor.personId)) ?? "Someone";
      const says = `${who} has invited you to join ${group.name} group`;
      const g = `/groups/${group.id}`;
      await tell(kit, actor.personId, personId, says, g, {
        topic: "invited",
        key: inviteKey(group.id, personId),
        buttons: [
          { label: "Accept Invitation", post: `${g}/accept-invite` },
          {
            label: "Reject Invitation",
            post: `${g}/reject-invite`,
            confirm: "Are you sure?",
            kind: "danger",
          },
        ],
      });
      return say(`Invitation sent to ${name}.`);
    });

    // Join Group: the invited person says yes.
    router.post("/:id/accept-invite", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      if (!allowed(actor, "groups.answer-invite", { ownerId: me, members: [] }))
        return c.redirect(`/groups/${group.id}`, 303);
      const used = await kit.db.sql`
        update groups_invites set status = 'accepted'
        where group_id = ${group.id} and person_id = ${me} and status = 'pending' returning person_id
      `;
      const back = await backTo(c, `/groups/${group.id}`);
      await settle(kit, me, inviteKey(group.id, me));
      if (used.length === 0) return c.redirect(noted(back, "Invitation not found."), 303);
      await kit.db.sql`
        delete from groups_members where group_id = ${group.id} and person_id = ${me}
      `;
      await kit.db.sql`
        insert into groups_members (group_id, person_id, status) values (${group.id}, ${me}, 'member')
      `;
      await addNotice(kit.db, group.id, me, "joined");
      const who = (await nameOf(kit.db, me)) ?? "Someone";
      await tell(kit, me, group.ownerId, `${who} joined ${group.name}`, `/groups/${group.id}`, {
        topic: "joined",
      });
      return c.redirect(noted(back, "You have joined the group as a member."), 303);
    });

    // The invited person says no.
    router.post("/:id/reject-invite", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      const used = await kit.db.sql`
        update groups_invites set status = 'rejected'
        where group_id = ${group.id} and person_id = ${me} and status = 'pending' returning person_id
      `;
      const back = await backTo(c, `/groups/${group.id}`);
      await settle(kit, me, inviteKey(group.id, me));
      if (used.length === 0) return c.redirect(noted(back, "Invitation not found."), 303);
      const says = `Invitation to join the group ${group.name} has been rejected.`;
      await tell(kit, me, group.ownerId, says, `/groups/${group.id}`, { topic: "declined" });
      return c.redirect(noted(back, "Rejected invitation."), 303);
    });

    // Group Notifications, behind the bell: who asked to join, joined or left. Members only.
    router.get("/:id/notifications", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const members = await membersOf(kit.db, group.id);
      const memberIds = members.filter((m) => m.status === "member").map((m) => m.personId);
      const holder = { ownerId: group.ownerId, members: memberIds };
      if (
        actor.personId === null ||
        !memberIds.includes(actor.personId) ||
        !allowed(actor, "groups.read-notices", holder)
      ) {
        const note = "You are not authorized to view this page.";
        return c.redirect(`/groups/${group.id}?note=${encodeURIComponent(note)}`, 303);
      }
      const rows = await kit.db.sql<{ person_id: string; kind: string; at: Date }[]>`
        select person_id, kind, at from groups_notices where group_id = ${group.id}
        order by at desc limit 500
      `;
      const items = [];
      for (const r of rows) {
        const name = (await nameOf(kit.db, r.person_id)) ?? "Someone";
        const who =
          r.person_id === actor.personId ? (
            "You"
          ) : (
            <a href={`/posts/by/${encodeURIComponent(name)}`}>{name}</a>
          );
        const g = <a href={`/groups/${group.id}`}>{group.name}</a>;
        const line =
          r.kind === "asked" ? (
            <>
              {who} requested to join {g} group
            </>
          ) : r.kind === "joined" ? (
            <>
              {who} joined {g}
            </>
          ) : (
            <>
              {who} left the {g} group
            </>
          );
        items.push(
          <div class="card notice-card">
            <h5>{line}</h5>
            <em class="meta">{oldTime(r.at)}</em>
          </div>,
        );
      }
      const body = (
        <div class="group-notices">
          <a class="button button-grey" href={`/groups/${group.id}`}>
            back to group
          </a>
          <h1 class="center">
            <b>Group Notifications</b>
          </h1>
          {items}
        </div>
      );
      return screen(c, kit, "Group Notifications", body, { bare: true });
    });
  },
};

// A group as the admin Groups list (the old dashboards/group) shows it.
export type AdminGroup = {
  id: string;
  name: string;
  ownerId: string;
  createdAt: Date;
  flags: number;
  invitations: number;
  members: string[];
  requests: string[];
};

// Every group, newest first (or just one by its ID). At most 100000.
export async function adminGroups(db: Database, id: string | null = null): Promise<AdminGroup[]> {
  if (id !== null && !isId(id)) return [];
  const one = id === null ? db.sql`` : db.sql`where g.id = ${id}`;
  const rows = await db.sql<
    {
      id: string;
      name: string;
      owner_id: string;
      created_at: Date;
      flags: number;
      invitations: number;
      members: string[] | null;
      requests: string[] | null;
    }[]
  >`
    select g.id, g.name, g.owner_id, g.created_at,
      (select count(*)::int from groups_flags f where f.group_id = g.id) as flags,
      (select count(*)::int from groups_invites i where i.group_id = g.id) as invitations,
      (select array_agg(m.person_id order by m.joined_at) from groups_members m
        where m.group_id = g.id and m.status = 'member') as members,
      (select array_agg(m.person_id order by m.joined_at) from groups_members m
        where m.group_id = g.id and m.status = 'requested') as requests
    from groups_groups g ${one}
    order by g.created_at desc, g.id limit 100000
  `;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    ownerId: r.owner_id,
    createdAt: r.created_at,
    flags: r.flags,
    invitations: r.invitations,
    members: r.members ?? [],
    requests: r.requests ?? [],
  }));
}

// One person in one group, as the old admin Memberships and Requests lists showed it. The ID
// is the group's ID and the person's ID joined by a dash.
export type AdminMember = {
  id: string;
  groupId: string;
  groupName: string;
  personId: string;
  role: string;
  at: Date;
};

// Every membership (or, with "requested", every ask to join), newest first. At most 100000.
export async function adminMembers(
  db: Database,
  status: "member" | "requested",
  id: string | null = null,
): Promise<AdminMember[]> {
  const at = id === null ? -1 : id.lastIndexOf("-");
  if (id !== null && at < 0) return [];
  const one =
    id === null
      ? db.sql``
      : db.sql`and m.group_id = ${id.slice(0, at)} and m.person_id = ${id.slice(at + 1)}`;
  const rows = await db.sql<
    { group_id: string; name: string; person_id: string; admin: boolean; joined_at: Date }[]
  >`
    select m.group_id, g.name, m.person_id, m.admin, m.joined_at
    from groups_members m join groups_groups g on g.id = m.group_id
    where m.status = ${status} ${one}
    order by m.joined_at desc, m.group_id, m.person_id limit 100000
  `;
  return rows.map((r) => ({
    id: `${r.group_id}-${r.person_id}`,
    groupId: r.group_id,
    groupName: r.name,
    personId: r.person_id,
    role: r.admin ? "admin" : "member",
    at: r.joined_at,
  }));
}

// The admin Destroy on a membership or an ask to join: the person is taken out of the group
// (or their ask goes).
export async function adminDropMember(db: Database, id: string): Promise<boolean> {
  const at = id.lastIndexOf("-");
  if (at < 0) return false;
  const rows = await db.sql<{ group_id: string }[]>`
    delete from groups_members
    where group_id = ${id.slice(0, at)} and person_id = ${id.slice(at + 1)}
    returning group_id
  `;
  return rows.length > 0;
}
