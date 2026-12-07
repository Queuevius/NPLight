// Room 8: Groups. Group accounts with a name, a description, an owner and members.
// A group is open (anyone joins at once) or by request (the owner says yes or no).
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Field, FileField, Icon, Modal, Select, TextArea } from "../../theme/offers.tsx";
import { nameOf, peopleMatching, PersonPicture, screen } from "../accounts/offers.tsx";
import { postsOfGroup } from "../posts/offers.tsx";
import { topicsSection } from "../topics/offers.tsx";
import { tasksSection } from "../task-cards/offers.tsx";

type Group = {
  id: string;
  name: string;
  about: string;
  ownerId: string;
  joinMode: string;
  parentId: string | null;
  logo: string | null;
};
type Member = { personId: string; status: string };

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
    }[]
  >`
    select id, name, about, owner_id, join_mode, parent_id, logo_key from groups_groups where id = ${id}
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
      };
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
  const rows = await db.sql<{ person_id: string; status: string }[]>`
    select person_id, status from groups_members where group_id = ${groupId} order by joined_at
  `;
  return rows.map((r) => ({ personId: r.person_id, status: r.status }));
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

// The names of groups by their IDs. Unknown IDs are left out.
export async function groupNames(db: Database, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const wanted = [...new Set(ids.filter((id) => isId(id)))];
  if (wanted.length === 0) return out;
  const rows = await db.sql<{ id: string; name: string }[]>`
    select id, name from groups_groups where id in ${db.sql(wanted)}
  `;
  for (const r of rows) out.set(r.id, r.name);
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
          <Select label="Joining" name="join" choices={JOIN_CHOICES} value={props.joinMode} />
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
      {editing === undefined ? null : (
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
        if (heir === undefined) await kit.db.sql`delete from groups_groups where id = ${g.id}`;
        else await kit.db.sql`update groups_groups set owner_id = ${heir} where id = ${g.id}`;
      }
      await kit.db.sql`delete from groups_members where person_id = ${p}`;
      await kit.db.sql`delete from groups_invites where person_id = ${p}`;
      await kit.db.sql`delete from groups_acting where person_id = ${p}`;
      await kit.db.sql`delete from groups_notices where person_id = ${p}`;
      await kit.db.sql`delete from groups_flags where person_id = ${p}`;
    });

    // The Group List, as on the old site: a table of groups and their admins. Signed in, it
    // shows the groups other people run (or My Groups), with join, leave and log in as the group.
    router.get("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      const mine = c.req.query("user") !== undefined && me !== null;
      const rows = await kit.db.sql<
        { id: string; name: string; owner_id: string; join_mode: string; status: string | null }[]
      >`
        select g.id, g.name, g.owner_id, g.join_mode,
          (select m.status from groups_members m where m.group_id = g.id and m.person_id = ${me ?? ""})
            as status
        from groups_groups g
        where not g.layer_only
          and (${me === null} or ${mine} or g.owner_id <> ${me ?? ""})
          and (not ${mine} or exists (select 1 from groups_members m
            where m.group_id = g.id and m.person_id = ${me ?? ""} and m.status = 'member'))
        order by g.created_at, g.id limit 1000
      `;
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
          <table class="old-table">
            <thead>
              <tr>
                <th>Group Name</th>
                <th>Admin</th>
                <th></th>
                <th></th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((g) => {
                const owner = owners.get(g.owner_id) ?? "";
                const isOwner = me === g.owner_id;
                const member = g.status === "member";
                return (
                  <tr>
                    <td>
                      <a href={`/groups/${g.id}`}>{g.name}</a>
                    </td>
                    <td>
                      <a href={`/posts/by/${encodeURIComponent(owner)}`}>{owner}</a>
                    </td>
                    <td>
                      {me === null || isOwner || member || g.status !== null ? null : (
                        <form class="inline" method="post" action={`/groups/${g.id}/join`}>
                          <input type="hidden" name="back" value="/groups" />
                          <button class="button button-main" type="submit">
                            {g.join_mode === "open" ? "Join" : "Request to Join"}
                          </button>
                        </form>
                      )}
                      {g.status === "requested" ? "Request pending" : null}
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
                    </td>
                    <td>
                      {me === null || isOwner ? null : flagged.has(g.id) ? (
                        <form class="inline" method="post" action={`/groups/${g.id}/unflag`}>
                          <button
                            class="button button-main"
                            type="submit"
                            title="Un-Flag this group"
                          >
                            <Icon name="flag" label="Un-Flag this group" />
                          </button>
                        </form>
                      ) : (
                        <a
                          class="button button-plain"
                          href={`#flag-${g.id}`}
                          title="Flag this group"
                        >
                          <Icon name="flag-checkered" label="Flag this group" />
                        </a>
                      )}
                    </td>
                    <td>
                      {me !== null && (member || isOwner)
                        ? acting === g.id
                          ? actAs("", "Logout", "Are you sure you want to logout?")
                          : actAs(g.id, "Login")
                        : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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
      const layerOf = await groupById(kit.db, c.req.query("layer_of") ?? "");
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
      const parent = await groupById(kit.db, text(form, "layer_of"));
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
          />,
        );
      const n = await kit.doorIn.takeIn(name, "site");
      if (!n.ok || n.text.length > 100) return again("Please give the group a short name.");
      const a = await kit.doorIn.takeIn(about === "" ? n.text : about, "site");
      if (!a.ok) return again("Something in the body is not allowed.");
      const id = newId();
      await kit.db.sql`
        insert into groups_groups (id, name, about, owner_id, join_mode, parent_id, layer_only)
        values (${id}, ${n.text}, ${a.text}, ${actor.personId}, ${joinMode}, ${parentId}, ${parentId !== null})
      `;
      await kit.db.sql`
        insert into groups_members (group_id, person_id, status)
        values (${id}, ${actor.personId}, 'member')
      `;
      if (!(await saveLogo(id, form)))
        return c.redirect(
          `/groups/${id}?note=${encodeURIComponent("The logo must be a JPEG or PNG picture.")}`,
          303,
        );
      const by = { personId: actor.personId, throughAssistant: false };
      await kit.events.emit("groups.created", by, null, { groupId: id, name: n.text });
      return c.redirect(
        `/groups/${id}?note=${encodeURIComponent("Group was successfully created.")}`,
        303,
      );
    });

    router.get("/:id/edit", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "groups.manage", { ownerId: group.ownerId, members: [] }))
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
        />,
      );
    });

    router.post("/:id/edit", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "groups.manage", { ownerId: group.ownerId, members: [] }))
        return c.redirect(`/groups/${group.id}`, 303);
      const form = await c.req.parseBody();
      const name = text(form, "name");
      const about = text(form, "about");
      const joinMode =
        group.parentId !== null
          ? group.joinMode
          : text(form, "join") === "request"
            ? "request"
            : "open";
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
        update groups_groups set name = ${n.text}, about = ${body}, join_mode = ${joinMode} where id = ${group.id}
      `;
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
      await kit.db.sql`delete from groups_groups where id = ${group.id}`;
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

    // One group's page, as the old site's groups/show: a row of buttons, the group's card,
    // then Topics and Tasks. The owner's lists open in pop-ups.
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
      const joined = members.filter((m) => m.status === "member");
      const asking = members.filter((m) => m.status === "requested");
      const invite = me === null ? undefined : (await invitesOf(kit.db, group.id)).get(me);
      const names = new Map<string, string>();
      const nameFor = async (id: string) => {
        if (!names.has(id)) names.set(id, (await nameOf(kit.db, id)) ?? "?");
        return names.get(id) ?? "?";
      };
      for (const m of members) await nameFor(m.personId);
      const ownerName = await nameFor(group.ownerId);
      const posts = await postsOfGroup(kit.db, actor, group.id);
      for (const p of posts) await nameFor(p.ownerId);
      const noticeCount = await kit.db.sql<{ n: number }[]>`
        select count(*)::int as n from groups_notices where group_id = ${group.id}
      `;
      const hasNotices = (noticeCount[0]?.n ?? 0) > 0;
      const top = group.parentId === null ? group : await groupById(kit.db, group.parentId);
      const layers = top === null ? [] : await layersOf(kit.db, top.id);
      const base = `/groups/${group.id}`;
      // People the owner can invite: everyone not in the group and not already invited.
      let invitable: { personId: string; name: string }[] = [];
      const words = (c.req.query("q") ?? "").trim();
      if (isOwner && !isLayer) {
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
            {!isLayer && isOwner && asking.length > 0 ? (
              <a class="button button-main" href="#request">
                Request List
              </a>
            ) : null}
            {!isLayer && isOwner ? (
              <a class="button button-main" href="#invite">
                Invite Users
              </a>
            ) : null}
            {!isLayer && isOwner && joined.length > 0 ? (
              <a class="button button-main" href="#members">
                Members
              </a>
            ) : null}
            {canAsk ? (
              <form class="inline" method="post" action={`${base}/join`}>
                <button class="button button-main" type="submit">
                  {group.joinMode === "open" ? "Join" : "Request to Join"}
                </button>
              </form>
            ) : null}
            {isMember && !isOwner ? (
              <form
                class="inline"
                method="post"
                action={`${base}/leave`}
                onsubmit="return confirm('Once left, groups cannot be rejoined without insider permission')"
              >
                <button class="button button-red" type="submit">
                  Leave Group
                </button>
              </form>
            ) : null}
            {invite === "pending" && !isMember ? (
              <form class="inline" method="post" action={`${base}/accept-invite`}>
                <button class="button button-green" type="submit">
                  Join Group
                </button>
              </form>
            ) : null}
            {posts.length > 0 ? (
              <a class="button button-main" href="#posts">
                Posts list
              </a>
            ) : null}
            {isMember && hasNotices ? (
              <a class="group-bell" href={`${base}/notifications`} aria-label="Group notifications">
                <Icon name="bell" size="big" />
              </a>
            ) : null}
            {isOwner ? (
              <a class="button button-main" href={`${base}/edit`}>
                Edit
              </a>
            ) : null}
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
          </div>
          <h1 class="center">{isLayer ? "Layer" : "Show group"}</h1>
          <div class="group-card-row">
            {isLayer && isOwner ? (
              <a class="button button-main group-edit-layer" href={`${base}/edit`}>
                Edit Layer
              </a>
            ) : null}
            <div class="card group-card">
              {group.logo === null ? null : (
                <img class="group-logo" src={`/groups/${group.id}/logo`} alt="" />
              )}
              <dl class="group-facts">
                <dt>Name:</dt>
                <dd>{group.name}</dd>
                <dt>Group admin:</dt>
                <dd>{ownerName}</dd>
                <dt>Content</dt>
                <dd>{group.about}</dd>
              </dl>
            </div>
          </div>
          {await topicsSection(c, kit, actor, group)}
          {await tasksSection(c, kit, actor, group)}
          {isOwner && !isLayer ? (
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
          {isOwner && asking.length > 0 ? (
            <Modal id="request" title="Requests List">
              <h3 class="center">Requests List</h3>
              {joined.length > 0 ? (
                <p class="center">
                  <a href="#members">See all members ({joined.length})</a>
                </p>
              ) : null}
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
            </Modal>
          ) : null}
          {isOwner && joined.length > 0 ? (
            <Modal id="members" title="Members List">
              <ul class="people-list">
                {joined.map((m) => (
                  <li>
                    <span class="person-dot">
                      <PersonPicture personId={m.personId} />
                    </span>
                    <h5>{personLink(m.personId)}</h5>
                  </li>
                ))}
              </ul>
            </Modal>
          ) : null}
          {posts.length > 0 ? (
            <Modal id="posts" title="Group list">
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
            </Modal>
          ) : null}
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
      if (group.parentId !== null || me === group.ownerId) return c.redirect(back, 303);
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
        await tell(
          kit,
          me,
          group.ownerId,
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
      const holder = { ownerId: group.ownerId, members: [] };
      if (!allowed(actor, "groups.manage", holder) || actor.personId === null)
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
      const holder = { ownerId: group.ownerId, members: [] };
      if (!allowed(actor, "groups.manage", holder) || actor.personId === null)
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
