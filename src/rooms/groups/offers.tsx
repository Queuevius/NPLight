// Room 8: Groups. Group accounts with a name, a description, an owner and members.
// A group is open (anyone joins at once) or by request (the owner says yes or no).
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Field, Select, TextArea } from "../../theme/offers.tsx";
import { nameOf, screen } from "../accounts/offers.tsx";

type Group = { id: string; name: string; about: string; ownerId: string; joinMode: string };
type Member = { personId: string; status: string };

async function groupById(db: Database, id: string): Promise<Group | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<
    { id: string; name: string; about: string; owner_id: string; join_mode: string }[]
  >`
    select id, name, about, owner_id, join_mode from groups_groups where id = ${id}
  `;
  const r = rows[0];
  return r === undefined
    ? null
    : { id: r.id, name: r.name, about: r.about, ownerId: r.owner_id, joinMode: r.join_mode };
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

function GroupForm(props: { name: string; about: string; joinMode: string; problem?: string }) {
  return (
    <>
      <h1>Start a group</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action="/groups/new">
        <Field label="Group name" name="name" value={props.name} />
        <TextArea label="What the group is about" name="about" value={props.about} />
        <Select label="Joining" name="join" choices={JOIN_CHOICES} value={props.joinMode} />
        <Button label="Start the group" />
      </form>
    </>
  );
}

export const room: Room = {
  key: "groups",
  mount(router, kit) {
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
                      <a href={`/posts/by/${owner}`}>{owner}</a>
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
                    <td></td>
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
        </div>
      );
      return screen(c, kit, "Group List", body, { bare: true });
    });

    router.get("/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "groups.create")) return c.redirect("/accounts/sign-in", 303);
      return screen(c, kit, "Start a group", <GroupForm name="" about="" joinMode="open" />);
    });

    router.post("/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "groups.create") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const name = text(form, "name");
      const about = text(form, "about");
      const joinMode = text(form, "join") === "request" ? "request" : "open";
      const again = (problem: string) =>
        screen(
          c,
          kit,
          "Start a group",
          <GroupForm name={name} about={about} joinMode={joinMode} problem={problem} />,
        );
      const n = await kit.doorIn.takeIn(name, "site");
      if (!n.ok || n.text.length > 100) return again("Please give the group a short name.");
      const a = await kit.doorIn.takeIn(about === "" ? n.text : about, "site");
      if (!a.ok) return again("Something in the description is not allowed.");
      const id = newId();
      await kit.db.sql`
        insert into groups_groups (id, name, about, owner_id, join_mode)
        values (${id}, ${n.text}, ${a.text}, ${actor.personId}, ${joinMode})
      `;
      await kit.db.sql`
        insert into groups_members (group_id, person_id, status)
        values (${id}, ${actor.personId}, 'member')
      `;
      const by = { personId: actor.personId, throughAssistant: false };
      await kit.events.emit("groups.created", by, null, { groupId: id, name: n.text });
      return c.redirect(`/groups/${id}`, 303);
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

    router.get("/:id", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const members = await membersOf(kit.db, group.id);
      const me = members.find((m) => m.personId === actor.personId);
      const isOwner = actor.personId === group.ownerId;
      const names = new Map<string, string>();
      for (const m of members) names.set(m.personId, (await nameOf(kit.db, m.personId)) ?? "?");
      const joined = members.filter((m) => m.status === "member");
      const asking = members.filter((m) => m.status === "requested");
      const base = `/groups/${group.id}`;
      let action = null;
      if (actor.personId === null) {
        action = <p>Sign in to join.</p>;
      } else if (me?.status === "member" && !isOwner) {
        action = (
          <form method="post" action={`${base}/leave`}>
            <Button label="Leave the group" kind="plain" />
          </form>
        );
      } else if (me?.status === "requested") {
        action = <p>You asked to join. The owner will answer.</p>;
      } else if (me === undefined) {
        action = (
          <form method="post" action={`${base}/join`}>
            <Button label={group.joinMode === "open" ? "Join" : "Ask to join"} />
          </form>
        );
      }
      const body = (
        <>
          <p class="kind">Group</p>
          <h1>{group.name}</h1>
          {group.about.split(/\n\s*\n/).map((part) => (
            <p>{part}</p>
          ))}
          {action}
          <section class="panel">
            <h2>Members ({joined.length})</h2>
            <ul>
              {joined.map((m) => (
                <li>
                  <a href={`/posts/by/${names.get(m.personId) ?? ""}`}>{names.get(m.personId)}</a>
                  {m.personId === group.ownerId ? " (owner)" : ""}
                </li>
              ))}
            </ul>
          </section>
          {isOwner && asking.length > 0 ? (
            <section class="panel">
              <h2>Asking to join</h2>
              {asking.map((m) => (
                <div class="row">
                  <span>{names.get(m.personId)}</span>
                  <form method="post" action={`${base}/answer/${m.personId}/yes`}>
                    <Button label="Let in" />
                  </form>
                  <form method="post" action={`${base}/answer/${m.personId}/no`}>
                    <Button label="Say no" kind="plain" />
                  </form>
                </div>
              ))}
            </section>
          ) : null}
        </>
      );
      return screen(c, kit, group.name, body);
    });

    router.post("/:id/join", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "groups.ask-to-join"))
        return c.redirect("/accounts/sign-in", 303);
      const status = group.joinMode === "open" ? "member" : "requested";
      await kit.db.sql`
        insert into groups_members (group_id, person_id, status)
        values (${group.id}, ${actor.personId}, ${status}) on conflict do nothing
      `;
      return c.redirect(await backTo(c, `/groups/${group.id}`), 303);
    });

    router.post("/:id/leave", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || actor.personId === group.ownerId)
        return c.redirect(`/groups/${group.id}`, 303);
      await kit.db.sql`
        delete from groups_members where group_id = ${group.id} and person_id = ${actor.personId}
      `;
      return c.redirect(await backTo(c, `/groups/${group.id}`), 303);
    });

    router.post("/:id/answer/:personId/:yes", async (c) => {
      const group = await groupById(kit.db, c.req.param("id"));
      if (group === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const holder = { ownerId: group.ownerId, members: [] };
      if (!allowed(actor, "groups.manage", holder)) return c.redirect(`/groups/${group.id}`, 303);
      const personId = c.req.param("personId");
      if (c.req.param("yes") === "yes") {
        await kit.db.sql`
          update groups_members set status = 'member'
          where group_id = ${group.id} and person_id = ${personId} and status = 'requested'
        `;
      } else {
        await kit.db.sql`
          delete from groups_members
          where group_id = ${group.id} and person_id = ${personId} and status = 'requested'
        `;
      }
      return c.redirect(`/groups/${group.id}`, 303);
    });
  },
};
