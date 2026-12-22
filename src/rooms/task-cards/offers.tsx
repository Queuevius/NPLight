// Room 9: Task cards. A group's tasks, shown on the group's page as on the old site: three
// lists (Available, Under Progress, Completed) of cards; each card opens the task in a pop-up
// with its details, status, who it is given to, pictures and comments.
import type { Context } from "hono";
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId, oldSiteId } from "../../core/ids/offers.ts";
import { actorOf, allowed, type Actor } from "../../core/permissions/offers.ts";
import { Hidden, Icon, STAMP } from "../../theme/offers.tsx";
import { MAPS } from "../../core/adapters/offers.ts";
import { MapScripts, openPost, postAddress, postById } from "../posts/offers.tsx";
import { nameOf, personNamed, screen } from "../accounts/offers.tsx";
import {
  adminIdsOf,
  groupNames,
  groupOwnerId,
  maySeeGroup,
  memberIdsOf,
  runsGroup,
} from "../groups/offers.tsx";
import { SectionTitle, ago } from "../sections/offers.tsx";
import { notifyPerson } from "../notifications/offers.tsx";

export type GroupInfo = { id: string; name: string; ownerId: string };

const STATUSES = ["Available Tasks", "Under Progress", "Completed Tasks"] as const;
const PRIORITIES = ["Casual", "Pressing", "Urgent"] as const;
const MAX_PICTURE_BYTES = 3 * 1024 * 1024;
const MAX_PICTURES = 10;

type Task = {
  id: string;
  // A task belongs to a group or (LNP45c) to an Idea or Subject post.
  group_id: string | null;
  post_id: string | null;
  person_id: string;
  title: string;
  description: string;
  skills: string[];
  city: string;
  region: string;
  country: string;
  postal_code: string;
  lat: number | null;
  long: number | null;
  status: string;
  priority: string;
  hours: string;
  assignee_id: string | null;
  check_back_date: Date | null;
  created_at: Date;
};

type Comment = { id: string; person_id: string; body: string; at: Date; edited_at: Date | null };

async function taskById(db: Database, id: string): Promise<Task | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<Task[]>`select * from task_cards_tasks where id = ${id}`;
  return rows[0] ?? null;
}

async function picturesOf(db: Database, taskId: string): Promise<string[]> {
  const rows = await db.sql<{ id: string }[]>`
    select id from task_cards_pictures where task_id = ${taskId} order by at, id
  `;
  return rows.map((r) => r.id);
}

async function commentsOf(db: Database, taskId: string): Promise<Comment[]> {
  return db.sql<Comment[]>`
    select id, person_id, body, at, edited_at from task_cards_comments
    where task_id = ${taskId} order by at, id
  `;
}

// The kind of picture file, read from its first bytes, or null when it is not JPEG or PNG.
function pictureType(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return "image/png";
  return null;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// A date as the old site wrote it: "December 05, 2026", or "Dec 05, 2026" when short.
function longDate(d: Date, short = false): string {
  const m = MONTHS[d.getUTCMonth()] ?? "";
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${short ? m.slice(0, 3) : m} ${day}, ${d.getUTCFullYear()}`;
}

function hoursText(hours: string): string {
  return Number(hours).toFixed(1);
}

function shortText(words: string, limit: number): string {
  return words.length <= limit ? words : `${words.slice(0, limit - 3)}...`;
}

function priorityClass(priority: string): string {
  return `priority-pill priority-${priority.toLowerCase()}`;
}

function placeOf(t: Task): string {
  return (
    [t.city, t.region, t.country, t.postal_code].filter((x) => x !== "").join(", ") || "Online"
  );
}

type View = {
  t: Task;
  names: Map<string, string>;
  pictures: string[];
  comments: Comment[];
  me: string | null;
  members: string[];
  // True for the group's owner and admins, who run its tasks as their writer does.
  runs: boolean;
};

// What a task shows inside its pop-up and on its own page (with its map, when it has a place).
function Details(props: View & { withMap?: boolean; postRuns?: boolean }) {
  const t = props.t;
  const onPost = props.postRuns !== undefined;
  const name = (id: string) => props.names.get(id) ?? "?";
  const base = `/task-cards/${t.id}`;
  const canStatus = props.me !== null;
  const isWriter = props.me === t.person_id || props.runs;
  return (
    <div class="task-details">
      <div class="task-left">
        <section>
          <h3 class="detail-heading">Description</h3>
          {t.description.split(/\n\s*\n/).map((part) => (
            <p>{part}</p>
          ))}
        </section>
        <section>
          <h3 class="detail-heading">Details</h3>
          <div class="detail-item">
            <span class="detail-label">Hours</span>
            <span class="hours-badge">{hoursText(t.hours)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Priority</span>
            <span class={priorityClass(t.priority)}>{t.priority}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Status</span>
            <span class="status-pill">{t.status}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Check Back Date</span>
            <span>{t.check_back_date === null ? "" : longDate(t.check_back_date)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Created</span>
            <span>{longDate(t.created_at)}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">Created by</span>
            <span>{name(t.person_id)}</span>
          </div>
          {t.check_back_date === null ? null : (
            <div class="detail-item">
              <span class="detail-label">Est. Finish Date</span>
              <span>{longDate(t.check_back_date)}</span>
            </div>
          )}
        </section>
        <section>
          <h3 class="detail-heading">Location</h3>
          {props.withMap === true && t.lat !== null && t.long !== null ? (
            <>
              <div
                class="map-box map-box-task"
                data-map="view"
                data-tiles={MAPS.tiles}
                data-credit={MAPS.credit}
                data-lat={String(t.lat)}
                data-long={String(t.long)}
                data-zoom="11"
                data-pins={JSON.stringify([
                  {
                    lat: t.lat,
                    long: t.long,
                    title: t.title,
                    words: placeOf(t),
                    href: "",
                    open: false,
                  },
                ])}
              ></div>
              <MapScripts />
            </>
          ) : (
            <p>
              {t.lat !== null && t.long !== null
                ? `${t.lat.toFixed(5)}, ${t.long.toFixed(5)}`
                : placeOf(t)}
            </p>
          )}
        </section>
      </div>
      <div class="task-right">
        {t.skills.length === 0 ? null : (
          <section>
            <h3 class="detail-heading">Skills Required</h3>
            <div class="skills-preview">
              {t.skills.map((s) => (
                <span class="skill-pill">{s}</span>
              ))}
            </div>
          </section>
        )}
        {onPost ? (
          <section>
            <h3 class="detail-heading">Who's on it</h3>
            <p>
              {t.assignee_id === null
                ? t.status === "Completed Tasks"
                  ? "Done."
                  : "Nobody yet."
                : `${name(t.assignee_id)}${t.status === "Completed Tasks" ? " did it." : " is on it."}`}
            </p>
            <TaskButtons t={t} me={props.me} runs={props.postRuns === true} />
          </section>
        ) : null}
        {canStatus && !onPost ? (
          <section>
            <h3 class="detail-heading">Status</h3>
            <form class="task-row" method="post" action={`${base}/status`}>
              <select name="status" aria-label="Status">
                <option value="Available Tasks" selected={t.status === "Available Tasks"}>
                  Available
                </option>
                <option value="Under Progress" selected={t.status === "Under Progress"}>
                  Under Progress
                </option>
                <option value="Completed Tasks" selected={t.status === "Completed Tasks"}>
                  Completed
                </option>
              </select>
              <button class="button button-main" type="submit">
                Update
              </button>
            </form>
          </section>
        ) : null}
        <section hidden={onPost}>
          <h3 class="detail-heading">Assigned To</h3>
          {t.assignee_id === null ? (
            <span>Not assigned.</span>
          ) : (
            <span>
              Currently assigned to: <strong>{name(t.assignee_id)}</strong>
            </span>
          )}
          {isWriter ? (
            <form class="task-row" method="post" action={`${base}/assign`}>
              <input
                name="assignee_name"
                list={`tk-page-people-${t.id}`}
                value={t.assignee_id === null ? "" : name(t.assignee_id)}
                placeholder="Type a member's name (empty: nobody)"
                aria-label="Assign"
                maxlength={200}
              />
              <datalist id={`tk-page-people-${t.id}`}>
                {props.members.map((m) => (
                  <option value={name(m)}></option>
                ))}
              </datalist>
              <button class="button button-plain small" type="submit">
                Assign
              </button>
            </form>
          ) : null}
        </section>
        {props.pictures.length === 0 ? null : (
          <section id="pictures">
            <h3 class="detail-heading">Attachments</h3>
            <div class="pictures">
              {props.pictures.map((p, i) => (
                <a class="tk-pic" href={`#pic-${p}`} title="See it big">
                  <img src={`/task-cards/picture/${p}`} alt={`${t.title} Image ${i + 1}`} />
                </a>
              ))}
            </div>
            {props.pictures.map((p, i) => (
              <a class="tk-zoom" id={`pic-${p}`} href="#pictures" title="Close">
                <img src={`/task-cards/picture/${p}`} alt={`${t.title} Image ${i + 1}, big`} />
                <span class="tk-zoom-close">Close</span>
              </a>
            ))}
          </section>
        )}
        <section>
          <h3 class="detail-heading">Comments</h3>
          {props.comments.length === 0 ? (
            <p class="meta">No comments yet. Be the first to comment!</p>
          ) : (
            props.comments.map((c) => (
              <div class="card task-comment">
                {c.body.split(/\n\s*\n/).map((part) => (
                  <p>{part}</p>
                ))}
                <small class="meta">
                  Posted by {name(c.person_id)} - {ago(c.at)}
                  {c.edited_at === null ? "" : ` (edited ${ago(c.edited_at)})`}
                </small>
                {props.me === c.person_id ? (
                  <form
                    method="post"
                    action={`${base}/comment/${c.id}/delete`}
                    onsubmit="return confirm('Are you sure?')"
                  >
                    <button class="as-link text-danger" type="submit">
                      Delete
                    </button>
                  </form>
                ) : null}
              </div>
            ))
          )}
          {props.me === null ? (
            <p>
              <a href="/accounts/sign-in">Log in</a> to post a comment.
            </p>
          ) : (
            <form method="post" action={`${base}/comment`}>
              <div class="field quiet">
                <label for={`comment-${t.id}`}>Add a comment</label>
                <textarea
                  id={`comment-${t.id}`}
                  name="body"
                  rows={3}
                  required
                  placeholder="Add a comment, question, or update..."
                ></textarea>
              </div>
              <button class="button button-main small" type="submit">
                Post Comment
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}

async function namesFor(db: Database, ids: Iterable<string>): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const id of ids) if (!out.has(id)) out.set(id, (await nameOf(db, id)) ?? "?");
  return out;
}

async function viewOf(db: Database, t: Task, me: string | null, runs = false): Promise<View> {
  const comments = await commentsOf(db, t.id);
  const members = t.group_id === null ? [] : await memberIdsOf(db, t.group_id);
  const ids = [t.person_id, ...members, ...comments.map((c) => c.person_id)];
  if (t.assignee_id !== null) ids.push(t.assignee_id);
  const names = await namesFor(db, ids);
  return { t, names, pictures: await picturesOf(db, t.id), comments, me, members, runs };
}

// Many tasks' views at once (LNP46), for the Tasks sections: one look-up each for comments,
// pictures, members and names, instead of several per task.
async function viewsOf(
  db: Database,
  tasks: Task[],
  me: string | null,
  runs = false,
  members: string[] = [],
): Promise<View[]> {
  if (tasks.length === 0) return [];
  const ids = tasks.map((t) => t.id);
  const comments = await db.sql<(Comment & { task_id: string })[]>`
    select id, task_id, person_id, body, at, edited_at from task_cards_comments
    where task_id in ${db.sql(ids)} order by at, id
  `;
  const pictures = await db.sql<{ id: string; task_id: string }[]>`
    select id, task_id from task_cards_pictures where task_id in ${db.sql(ids)} order by at, id
  `;
  const people = new Set<string>(members);
  for (const t of tasks) {
    people.add(t.person_id);
    if (t.assignee_id !== null) people.add(t.assignee_id);
  }
  for (const c of comments) people.add(c.person_id);
  const names = await namesFor(db, people);
  return tasks.map((t) => ({
    t,
    names,
    pictures: pictures.filter((p) => p.task_id === t.id).map((p) => p.id),
    comments: comments.filter((c) => c.task_id === t.id),
    me,
    members,
    runs,
  }));
}

// A group's tasks in short, newest first, for its Overview, the Group List and its AI helper.
export async function groupTasks(
  db: Database,
  groupId: string,
): Promise<
  {
    id: string;
    personId: string;
    title: string;
    status: string;
    priority: string;
    hours: string;
    skills: string[];
    assigneeId: string | null;
    at: Date;
    checkBack: Date | null;
    place: string;
  }[]
> {
  const rows = await db.sql<Task[]>`
    select * from task_cards_tasks where group_id = ${groupId} order by created_at desc, id limit 200
  `;
  return rows.map((t) => ({
    id: t.id,
    personId: t.person_id,
    title: t.title,
    status: t.status,
    priority: t.priority,
    hours: t.hours,
    skills: t.skills,
    assigneeId: t.assignee_id,
    at: t.created_at,
    checkBack: t.check_back_date,
    place: placeWords(t),
  }));
}

// How many tasks each group has not finished yet, by group ID.
export async function openTaskCounts(db: Database, ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (ids.length === 0) return out;
  const rows = await db.sql<{ group_id: string; n: number }[]>`
    select group_id, count(*)::int as n from task_cards_tasks
    where group_id in ${db.sql(ids)} and status <> 'Completed Tasks' group by group_id
  `;
  for (const r of rows) out.set(r.group_id, r.n);
  return out;
}

// Tasks anyone could pick up now, newest first, across every group (LNP43: Yvonne tells people
// about them; Tony: "Yvonne being able to help with this is a very high value target").
export async function openTasks(
  db: Database,
  most: number,
  // Whose eyes to look with: tasks on posts and in groups they may not see are left out.
  actor: Actor,
  // Which kinds to look up (LNP45d, to save tokens): Available unless they asked for others.
  kinds: string[] = ["Available Tasks"],
): Promise<
  {
    id: string;
    title: string;
    group: string;
    post: string;
    priority: string;
    hours: string;
    status: string;
  }[]
> {
  const found = await db.sql<
    {
      id: string;
      title: string;
      group_id: string | null;
      post_id: string | null;
      priority: string;
      hours: string;
      status: string;
    }[]
  >`
    select id, title, group_id, post_id, priority, hours::text as hours, status
    from task_cards_tasks
    where status in ${db.sql(kinds)}
      and (status <> 'Available Tasks' or assignee_id is null)
    order by case priority when 'Urgent' then 0 when 'Pressing' then 1 else 2 end, created_at desc
    limit 500
  `;
  const rows: (typeof found)[number][] = [];
  for (const r of found) {
    if (rows.length >= most) break;
    const seen =
      r.group_id !== null
        ? await maySeeGroup(db, actor, r.group_id)
        : (await openPost(db, actor, r.post_id ?? "", true)) !== null;
    if (seen) rows.push(r);
  }
  const names = await groupNames(
    db,
    rows.flatMap((r) => (r.group_id === null ? [] : [r.group_id])),
    actor,
  );
  const posts = new Map<string, string>();
  for (const r of rows)
    if (r.post_id !== null && !posts.has(r.post_id))
      posts.set(r.post_id, (await postById(db, r.post_id))?.title ?? "");
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    group: r.group_id === null ? "" : (names.get(r.group_id) ?? ""),
    post: r.post_id === null ? "" : (posts.get(r.post_id) ?? ""),
    status: r.status,
    priority: r.priority,
    hours: r.hours,
  }));
}

// The Tasks part of a group's page: a heading with Add New, then the three lists of cards and a
// pop-up for each task. It starts open when the group has tasks.
// A group's Tasks section (LNP46): the same look as the tasks on posts (Tony: "The old task
// cards looked like shit too so feel free to redesign 'em"): one line each that opens, in three
// folds with counts, Add a task at the end. Members take tasks on; the task's writer and those
// who run the group can also give one to a member.
export async function tasksSection(_c: Context, kit: Kit, actor: Actor, group: GroupInfo) {
  const tasks = await kit.db.sql<Task[]>`
    select * from task_cards_tasks where group_id = ${group.id}
    order by (status = 'Completed Tasks'), created_at desc, id
  `;
  const runsIt = await runsGroup(kit.db, actor, group.id);
  const members = await memberIdsOf(kit.db, group.id);
  const views = await viewsOf(kit.db, tasks, actor.personId, runsIt, members);
  const runs = (t: Task) => runsIt || (actor.personId !== null && actor.personId === t.person_id);
  const canAdd = actor.personId !== null && allowed(actor, "task-cards.create");
  const list = (status: string, title: string, open: boolean) => {
    const these = views.filter((v) => v.t.status === status);
    return (
      <details class="task-list tk-kind" open={open && these.length > 0}>
        <summary>
          <h3>{title}</h3>
          <span class="task-count">{these.length}</span>
        </summary>
        {these.length === 0 ? (
          <p class="meta">None.</p>
        ) : (
          <div class="tkc-grid">
            {these.map((v) => (
              <TaskCard v={v} runs={runs(v.t)} inGroup={true} />
            ))}
          </div>
        )}
      </details>
    );
  };
  return (
    <details class="card section group-section tk-section" id="tasks" open={tasks.length > 0}>
      <summary>
        <SectionTitle title="Tasks:" />
      </summary>
      <div class="section-body">
        {tasks.length === 0 ? (
          <p class="meta">No tasks yet. Tasks are small things people can do for this group.</p>
        ) : (
          <>
            <TaskBar />
            {list("Available Tasks", "Available", true)}
            {list("Under Progress", "Under Progress", true)}
            {list("Completed Tasks", "Completed", false)}
          </>
        )}
        {canAdd ? (
          <details class="tk-add" id="new-task">
            <summary class="button button-plain small">Add a task</summary>
            <PostTaskForm action={`/task-cards/new/${group.id}`} />
          </details>
        ) : actor.personId === null ? (
          <p class="meta">
            <a href="/accounts/sign-in">Sign in</a> to add a task.
          </p>
        ) : null}
      </div>
    </details>
  );
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v.trim() : "";
}

type Fields = {
  title: string;
  description: string;
  skills: string[];
  priority: string;
  hours: number;
  checkBack: string | null;
};

// Reads and checks the boxes shared by the new and edit forms. Returns the words to show when
// something is wrong.
async function readFields(kit: Kit, form: Record<string, unknown>): Promise<Fields | string> {
  const title = await kit.doorIn.takeIn(text(form, "title"), "site");
  if (!title.ok || title.text.length > 200) return "Please give the task a short title.";
  const rawDescription = text(form, "description");
  let description = "";
  if (rawDescription !== "") {
    const d = await kit.doorIn.takeIn(rawDescription, "site");
    if (!d.ok) return "Something in the description is not allowed.";
    description = d.text;
  }
  const skills = text(form, "skills")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "" && s.length <= 60)
    .slice(0, 30);
  const priority = (PRIORITIES as readonly string[]).includes(text(form, "priority"))
    ? text(form, "priority")
    : "Casual";
  const hours = Number(text(form, "hours") || "1");
  if (!Number.isFinite(hours) || hours <= 0 || hours > 999.99)
    return "Hours must be between 0.1 and 999.99.";
  const date = text(form, "check_back_date");
  const checkBack = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  return { title: title.text, description, skills, priority, hours, checkBack };
}

// The task's writer may change, destroy or assign it; so may the group's owner and admins.
async function mayRun(
  db: Database,
  actor: Actor,
  t: Task,
  action = "task-cards.edit-own",
): Promise<boolean> {
  if (allowed(actor, action, { ownerId: t.person_id, members: [] })) return true;
  if (t.group_id === null) return action === "task-cards.edit-own" && runsPostTask(db, actor, t);
  return !actor.throughAssistant && (await runsGroup(db, actor, t.group_id));
}

// The place from the Location part of a task form: the words in the boxes, and the spot picked
// on the map (both numbers, or neither).
function placeFields(form: Record<string, unknown>) {
  const place = (key: string) => text(form, key).slice(0, 100);
  const coord = (key: string, most: number) => {
    const n = Number(text(form, key));
    return text(form, key) !== "" && Number.isFinite(n) && Math.abs(n) <= most ? n : null;
  };
  const lat = coord("lat", 90);
  const long = coord("long", 540);
  const both = lat !== null && long !== null;
  return {
    city: place("city"),
    region: place("region"),
    country: place("country"),
    postal: place("postal_code"),
    lat: both ? lat : null,
    long: both ? long : null,
  };
}

// ---- Tasks on Idea and Subject posts (LNP45c) ----
// Tony: "Idea and Subject posts really should have a section to list tasks and Yvonne should be
// able to see, edit and write them." A fresh look (Tony: "The old task cards looked like shit too
// so feel free to redesign 'em"): each task is one line that opens; the basics up front, the rest
// under Advanced features ("there's a lotta stuff that's for advanced features most people won't
// want or need. And will get intimicated by"). The place is words, a pin on the map, or both
// ("We wanna incorporate the mapping feature and give them the option to use text").

// The post types that have a Tasks section.
export const TASK_POST_TYPES = ["idea", "subject"];

// What a post task's state says in plain words.
function stateOf(t: Task, names: Map<string, string>): { words: string; kind: string } {
  if (t.status === "Completed Tasks") return { words: "Done", kind: "done" };
  if (t.assignee_id !== null)
    return { words: `${names.get(t.assignee_id) ?? "Someone"} is on it`, kind: "taken" };
  return { words: "Open: needs someone", kind: "open" };
}

// The place of a post task in words, empty when it has none.
function placeWords(t: Task): string {
  return [t.city, t.region, t.country, t.postal_code].filter((x) => x !== "").join(", ");
}

// Who may change or remove a post task: its writer, and the post's writer.
async function runsPostTask(db: Database, actor: Actor, t: Task): Promise<boolean> {
  if (actor.personId === null) return false;
  if (allowed(actor, "task-cards.edit-own", { ownerId: t.person_id, members: [] })) return true;
  if (t.post_id === null) return false;
  return (await postById(db, t.post_id))?.ownerId === actor.personId;
}

// The buttons on a post task for this person: take it on, let go, mark done, open again.
// On a group's task (LNP46), only its members take it on, and those who run it can also give it
// to a member.
function TaskButtons(props: {
  t: Task;
  me: string | null;
  runs: boolean;
  group?: { members: string[]; names: Map<string, string> } | undefined;
}) {
  const t = props.t;
  const g = props.group;
  const canTake = g === undefined || (props.me !== null && g.members.includes(props.me));
  const base = `/task-cards/${t.id}`;
  const mine = props.me !== null && t.assignee_id === props.me;
  const done = t.status === "Completed Tasks";
  const button = (to: string, label: string, kind = "button-plain") => (
    <form method="post" action={`${base}/${to}`}>
      <button class={`button ${kind} small`} type="submit">
        {label}
      </button>
    </form>
  );
  if (props.me === null)
    return (
      <p class="meta">
        <a href="/accounts/sign-in">Sign in</a> to take this task on.
      </p>
    );
  return (
    <div class="tk-buttons">
      {!done && t.assignee_id === null && canTake
        ? button("take", "I'll do this", "button-main")
        : null}
      {!done && t.assignee_id === null && !canTake ? (
        <span class="meta">Join the group to take this on.</span>
      ) : null}
      {!done && (mine || props.runs) ? button("finish", "Mark done", "button-main") : null}
      {!done && mine ? button("let-go", "Let it go") : null}
      {done && (mine || props.runs) ? button("reopen", "Open it again") : null}
      {props.runs ? (
        <a class="button button-plain small" href={`${base}/edit`}>
          Edit
        </a>
      ) : null}
      <a class="button button-plain small" href={base}>
        Open
      </a>
      {props.runs && !done ? (
        <form class="tk-give" method="post" action={`${base}/assign`}>
          <input
            name="assignee_name"
            list={g === undefined ? undefined : `tk-people-${t.id}`}
            value={t.assignee_id === null ? "" : (g?.names.get(t.assignee_id) ?? "")}
            placeholder="Type a name"
            aria-label="Give it to"
            maxlength={200}
          />
          {g === undefined ? null : (
            <datalist id={`tk-people-${t.id}`}>
              {g.members.map((m) => (
                <option value={g.names.get(m) ?? ""}></option>
              ))}
            </datalist>
          )}
          <button class="button button-plain small" type="submit">
            Give it to them
          </button>
        </form>
      ) : null}
    </div>
  );
}

// The bar over a Tasks section (LNP46d): sort, show only one priority or cards with pictures,
// and the card size. It works in the browser (task-cards.js), so it shows only once that runs.
function TaskBar() {
  return (
    <form class="tkc-bar" hidden>
      <label>
        Sort
        <select name="sort">
          <option value="newest">Newest</option>
          <option value="oldest">Oldest</option>
          <option value="checkback">Checkback soonest</option>
          <option value="urgent">Most urgent</option>
          <option value="fewest">Fewest hours</option>
          <option value="most">Most hours</option>
          <option value="talked">Most comments</option>
        </select>
      </label>
      <label>
        Show
        <select name="only">
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => (
            <option value={p}>{p} only</option>
          ))}
        </select>
      </label>
      <label class="tk-check">
        <input type="checkbox" name="pictures" /> With pictures
      </label>
      <label>
        Size
        <select name="size">
          <option value="big">Big cards</option>
          <option value="small">Small cards</option>
          <option value="list">List</option>
        </select>
      </label>
      <script src={`/browser/task-cards.js?v=${STAMP}`} defer></script>
    </form>
  );
}

// One task as a game card (LNP46c). Tony: "make the task cards actually look like cards (game
// cards like magic or pokemon, but using the info/stats from the task info in the card,
// displayed on the card's front. -Along with a picture the user added, if any. A placeholder
// image will be necessary for the task cards users don't add pictures to too." The frame's
// color is its priority; hours sit in the top corner; the picture (or the placeholder art) in
// the middle; then what it is, where, the skills, and a row of stats; its buttons below.
function TaskCard(props: { v: View; runs: boolean; inGroup?: boolean }) {
  const t = props.v.t;
  const state = stateOf(t, props.v.names);
  const place = placeWords(t);
  const pinned = t.lat !== null && t.long !== null;
  const picture = props.v.pictures[0];
  const page = `/task-cards/${t.id}`;
  const comments = props.v.comments.length;
  return (
    <article
      class={`tkc tkc-${state.kind} tkc-${t.priority.toLowerCase()}`}
      id={`task-${t.id}`}
      aria-label={`Task: ${t.title}`}
      data-at={String(t.created_at.getTime())}
      data-checkback={t.check_back_date === null ? "0" : String(t.check_back_date.getTime())}
      data-hours={hoursText(t.hours)}
      data-priority={t.priority}
      data-urgency={String(Math.max(0, (PRIORITIES as readonly string[]).indexOf(t.priority)))}
      data-comments={String(comments)}
      data-pic={picture === undefined ? "no" : "yes"}
    >
      <header class="tkc-top">
        <h4 class="tkc-name">
          <a href={page}>{t.title}</a>
        </h4>
        <span class="tkc-cost" title={`About ${hoursText(t.hours)} hours`}>
          {hoursText(t.hours)}
          <small>h</small>
        </span>
      </header>
      <a class="tkc-art" href={picture === undefined ? page : `${page}#pic-${picture}`}>
        {picture === undefined ? (
          <span class="tkc-art-blank" role="img" aria-label="No picture yet"></span>
        ) : (
          <img src={`/task-cards/picture/${picture}`} alt={t.title} loading="lazy" />
        )}
        {props.v.pictures.length > 1 ? (
          <span class="tkc-more">+{props.v.pictures.length - 1}</span>
        ) : null}
      </a>
      <div class="tkc-type">
        <span class="tkc-level" title={`${t.priority} priority`}>
          <span class="tkc-bars" aria-hidden="true">
            {PRIORITIES.map((_p, i) => (
              <i class={i <= (PRIORITIES as readonly string[]).indexOf(t.priority) ? "on" : ""}></i>
            ))}
          </span>
          {t.priority}
        </span>
        <span class="tkc-state">{state.words}</span>
      </div>
      <div class="tkc-text">
        {t.description === "" ? (
          <p class="meta">No description yet.</p>
        ) : (
          <p>{shortText(t.description, 110)}</p>
        )}
        {place === "" && !pinned ? null : (
          <p class="tkc-where">
            <Icon name="bi-pin-map" /> {place === "" ? "Pinned on the map" : place}
          </p>
        )}
        {t.skills.length === 0 ? null : (
          <div class="skills-preview">
            {t.skills.slice(0, 3).map((x) => (
              <span class="skill-pill">{x}</span>
            ))}
            {t.skills.length > 3 ? <span class="skill-pill">+{t.skills.length - 3}</span> : null}
          </div>
        )}
      </div>
      <dl class="tkc-stats">
        <div>
          <dt>Checkback</dt>
          <dd>{t.check_back_date === null ? "None" : longDate(t.check_back_date, true)}</dd>
        </div>
        <div>
          <dt>Comments</dt>
          <dd>{comments}</dd>
        </div>
        <div>
          <dt>By</dt>
          <dd>{props.v.names.get(t.person_id) ?? "?"}</dd>
        </div>
      </dl>
      <TaskButtons
        t={t}
        me={props.v.me}
        runs={props.runs}
        group={
          props.inGroup === true ? { members: props.v.members, names: props.v.names } : undefined
        }
      />
    </article>
  );
}

// The boxes for a post task, new or being changed: the basics, then Advanced features folded.
function PostTaskForm(props: { action: string; t?: Task; problem?: string }) {
  const t = props.t;
  const pinned = t !== undefined && t.lat !== null && t.long !== null;
  const advanced =
    t !== undefined &&
    (t.skills.length > 0 ||
      t.priority !== "Casual" ||
      Number(t.hours) !== 1 ||
      placeWords(t) !== "" ||
      pinned);
  return (
    <form class="tk-form" method="post" action={props.action} enctype="multipart/form-data">
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <div class="field">
        <label for="tk-title">What's the task?</label>
        <input
          id="tk-title"
          name="title"
          required
          maxlength={200}
          value={t?.title ?? ""}
          placeholder="Like: Ask the library about a meeting room"
        />
      </div>
      <div class="field">
        <label for="tk-what">More about it (optional)</label>
        <textarea id="tk-what" name="description" rows={3} placeholder="What needs doing, and why">
          {t?.description ?? ""}
        </textarea>
      </div>
      <div class="field">
        <label for="tk-date">Checkback Date</label>
        <input
          id="tk-date"
          name="check_back_date"
          type="date"
          value={
            t === undefined || t.check_back_date === null
              ? ""
              : t.check_back_date.toISOString().slice(0, 10)
          }
        />
        <small class="meta">
          When to check back with whoever took it on, if nobody has heard anything by then. The
          post's writer gets a notification if it passes and the task isn't done.
        </small>
      </div>
      <div class="field">
        <label for="tk-pictures">Pictures (optional)</label>
        <input id="tk-pictures" name="images" type="file" multiple accept="image/jpeg, image/png" />
      </div>
      <details class="tk-advanced" open={advanced}>
        <summary>Advanced features</summary>
        <div class="field">
          <label for="tk-place">Where (optional)</label>
          <input
            id="tk-place"
            name="place"
            maxlength={100}
            value={t === undefined ? "" : placeWords(t)}
            placeholder="A city, an address, or Online"
          />
        </div>
        <div class="tk-pin" data-mode={pinned ? "map" : "text"}>
          <label class="tk-check">
            <input
              type="checkbox"
              name="pin"
              value="yes"
              checked={pinned}
              onchange="this.closest('.tk-pin').dataset.mode=this.checked?'map':'text'"
            />{" "}
            Also pin it on the map (press the map where it is)
          </label>
          <div class="tk-map">
            <Hidden name="lat" value={pinned ? String(t?.lat) : ""} />
            <Hidden name="long" value={pinned ? String(t?.long) : ""} />
            <div
              class="map-box map-box-task"
              data-map="pick"
              data-lookup={MAPS.lookup}
              data-tiles={MAPS.tiles}
              data-credit={MAPS.credit}
            ></div>
          </div>
        </div>
        <div class="task-two">
          <div class="field">
            <label for="tk-hours">About how many hours</label>
            <input
              id="tk-hours"
              name="hours"
              type="number"
              step="0.1"
              min="0.1"
              max="999.99"
              value={t === undefined ? "1.0" : hoursText(t.hours)}
            />
          </div>
          <div class="field">
            <label for="tk-priority">How pressing</label>
            <select id="tk-priority" name="priority">
              {PRIORITIES.map((p) => (
                <option value={p} selected={p === (t?.priority ?? "Casual")}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div class="field">
          <label for="tk-skills">Skills that help (separated by commas)</label>
          <input
            id="tk-skills"
            name="skills"
            value={t?.skills.join(", ") ?? ""}
            placeholder="Writing, Phone calls, Spanish"
          />
        </div>
      </details>
      <button class="button button-main" type="submit">
        {t === undefined ? "Add task" : "Save task"}
      </button>
      <MapScripts />
    </form>
  );
}

// The Tasks section of an Idea or Subject post: open ones first, then done ones, and a folded
// box to add one. It starts open when the post has tasks.
export async function postTasksSection(
  kit: Kit,
  actor: Actor,
  post: { id: string; ownerId: string },
) {
  const tasks = await kit.db.sql<Task[]>`
    select * from task_cards_tasks where post_id = ${post.id}
    order by (status = 'Completed Tasks'), created_at, id
  `;
  const views = await viewsOf(kit.db, tasks, actor.personId);
  const runs = (t: Task) =>
    actor.personId !== null && (actor.personId === t.person_id || actor.personId === post.ownerId);
  const list = (status: string, title: string, open: boolean) => {
    const these = views.filter((v) => v.t.status === status);
    return (
      <details class="task-list tk-kind" open={open && these.length > 0}>
        <summary>
          <h3>{title}</h3>
          <span class="task-count">{these.length}</span>
        </summary>
        {these.length === 0 ? (
          <p class="meta">None.</p>
        ) : (
          <div class="tkc-grid">
            {these.map((v) => (
              <TaskCard v={v} runs={runs(v.t)} />
            ))}
          </div>
        )}
      </details>
    );
  };
  const canAdd = actor.personId !== null && allowed(actor, "task-cards.create");
  return (
    <details class="section tk-section" id="tasks" open={tasks.length > 0}>
      <summary>
        <SectionTitle title="Tasks:" />
      </summary>
      <div class="section-body">
        {tasks.length === 0 ? (
          <p class="meta">
            No tasks yet. Tasks are small things people can do to move this forward.
          </p>
        ) : (
          <>
            <TaskBar />
            {list("Available Tasks", "Available", true)}
            {list("Under Progress", "Under Progress", true)}
            {list("Completed Tasks", "Completed", false)}
          </>
        )}
        {canAdd ? (
          <details class="tk-add">
            <summary class="button button-plain small">Add a task</summary>
            <PostTaskForm action={`/task-cards/post/${post.id}/new`} />
          </details>
        ) : actor.personId === null ? (
          <p class="meta">
            <a href="/accounts/sign-in">Sign in</a> to add a task.
          </p>
        ) : null}
      </div>
    </details>
  );
}

// A post's tasks for Yvonne, with their ids, so she can talk about them, change them and take
// people to them.
export async function postTasksBrief(db: Database, postId: string): Promise<string> {
  const rows = await db.sql<Task[]>`
    select * from task_cards_tasks where post_id = ${postId} order by created_at, id limit 40
  `;
  const names = await namesFor(
    db,
    rows.flatMap((t) => (t.assignee_id === null ? [] : [t.assignee_id])),
  );
  const list = rows
    .map((t) => {
      const place = placeWords(t);
      return (
        `\n- ${t.id}: ${t.title} (${stateOf(t, names).words}; about ${hoursText(t.hours)} hours` +
        `${t.priority === "Casual" ? "" : `; ${t.priority}`}${place === "" ? "" : `; ${place}`}` +
        `${t.check_back_date === null ? "" : `; checkback ${t.check_back_date.toISOString().slice(0, 10)}`}` +
        `${t.lat === null || t.long === null ? "" : `; pin ${t.lat}, ${t.long}`})` +
        `${t.description === "" ? "" : `: ${shortText(t.description, 200)}`}`
      );
    })
    .join("");
  return (
    `\n\nThis post's tasks (its Tasks section; each one's own page is /task-cards/ID):` +
    (list === "" ? " none yet." : list) +
    TASK_HOW
  );
}

// Checkback dates (LNP45d). Tony: "Anyone who made a post or group should get notifications
// when these dates are expired without the task getting done, that link to the task card." Once
// for each date: changing the date starts it again.
export async function tellCheckbacks(db: Database): Promise<number> {
  const due = await db.sql<Task[]>`
    select * from task_cards_tasks
    where check_back_date < current_date and status <> 'Completed Tasks'
      and checkback_told is distinct from check_back_date
    limit 200
  `;
  for (const t of due) {
    // LNP46c: a group's task goes to everyone who runs the group (its owner and admins).
    const told =
      t.post_id !== null
        ? [(await postById(db, t.post_id))?.ownerId ?? null]
        : t.group_id === null
          ? []
          : [await groupOwnerId(db, t.group_id), ...(await adminIdsOf(db, t.group_id))];
    for (const owner of new Set(told.filter((x): x is string => x !== null)))
      await notifyPerson(
        db,
        owner,
        `The checkback date for the task "${t.title}" has passed and it isn't done yet. ` +
          "Time to check in with whoever took it on.",
        `/task-cards/${t.id}`,
        "task-checkback",
      );
    await db.sql`
      update task_cards_tasks set checkback_told = check_back_date where id = ${t.id}`;
  }
  return due.length;
}

// Saves a new post task; its ID.
async function addPostTask(
  kit: Kit,
  postId: string,
  personId: string,
  f: Fields,
  at: ReturnType<typeof postPlace>,
): Promise<string> {
  const id = newId();
  await kit.db.sql`
    insert into task_cards_tasks
      (id, post_id, person_id, title, description, skills, priority, hours, check_back_date,
        city, region, country, postal_code, lat, long)
    values (${id}, ${postId}, ${personId}, ${f.title}, ${f.description}, ${f.skills},
      ${f.priority}, ${f.hours}, ${f.checkBack}, ${at.city}, ${at.region}, ${at.country},
      ${at.postal}, ${at.lat}, ${at.long})
  `;
  return id;
}

// Gives a task to someone (LNP46d), by their ID or their name as typed; empty gives it to
// nobody. On a group, only to its members. Says what went wrong, or null when done. Giving it to
// someone moves an Available task to Under Progress.
async function giveTask(
  db: Database,
  t: Task,
  who: string,
  byName: string,
): Promise<string | null> {
  let id = who;
  if (id === "" && byName.trim() !== "") {
    const found = await personNamed(db, byName.trim());
    if (found === null) return `Nobody here is named "${byName.trim().slice(0, 60)}".`;
    id = found.personId;
  }
  if (id !== "" && t.group_id !== null && !(await memberIdsOf(db, t.group_id)).includes(id))
    return "Only the group's members can be given its tasks.";
  if (id !== "" && t.group_id === null && (await nameOf(db, id)) === null)
    return "That person wasn't found.";
  await db.sql`
    update task_cards_tasks set assignee_id = ${id === "" ? null : id},
      status = case when ${id !== ""} and status = 'Available Tasks' then 'Under Progress'
                    else status end
    where id = ${t.id}`;
  return null;
}

// Moves a post task: taken (by this person, when nobody has it), open (let go by whoever has
// it, or opened again by those who run it), done (by whoever has it, or those who run it).
// False when this person may not.
async function setState(
  db: Database,
  t: Task,
  to: "open" | "taken" | "done",
  me: string,
  runs: boolean,
): Promise<boolean> {
  const mine = t.assignee_id === me;
  if (to === "taken") {
    if (t.assignee_id !== null || t.status === "Completed Tasks") return false;
    await db.sql`
      update task_cards_tasks set assignee_id = ${me}, status = 'Under Progress' where id = ${t.id}`;
    return true;
  }
  if (to === "done") {
    if (!mine && !runs) return false;
    await db.sql`update task_cards_tasks set status = 'Completed Tasks' where id = ${t.id}`;
    return true;
  }
  if (!mine && !runs) return false;
  await db.sql`
    update task_cards_tasks set assignee_id = null, status = 'Available Tasks' where id = ${t.id}`;
  return true;
}

// Saves a new group task (LNP46d, for Yvonne); its ID.
async function addGroupTask(
  kit: Kit,
  groupId: string,
  personId: string,
  f: Fields,
  at: ReturnType<typeof postPlace>,
): Promise<string> {
  const id = newId();
  await kit.db.sql`
    insert into task_cards_tasks
      (id, group_id, person_id, title, description, skills, priority, hours, check_back_date,
        city, region, country, postal_code, lat, long)
    values (${id}, ${groupId}, ${personId}, ${f.title}, ${f.description}, ${f.skills},
      ${f.priority}, ${f.hours}, ${f.checkBack}, ${at.city}, ${at.region}, ${at.country},
      ${at.postal}, ${at.lat}, ${at.long})
  `;
  return id;
}

// One [[task-edit: ID]] block from Yvonne (LNP45c; LNP46d adds group tasks, Under Progress,
// giving it to someone by name, and a map pin): changes what the person asking may change.
// Tony: "make sure Yvonne can make task cards, and if possible also edit, mark 'under progress',
// mark 'complete', mark 'available' (again, if someone cancels or ghosts us). see and assign
// checkback dates, and handle the other elements of the cards including location".
async function editByAssistant(
  kit: Kit,
  asked: Actor,
  actor: Actor,
  t: Task,
  said: Record<string, string>,
): Promise<string> {
  const me = actor.personId ?? "";
  // The person's own say on the task, through her: its writer, the post's writer, or someone
  // who runs the group (as on the page).
  const runs =
    t.group_id === null
      ? await runsPostTask(kit.db, actor, t)
      : t.person_id === me || (await runsGroup(kit.db, asked, t.group_id));
  const member = t.group_id === null || (await memberIdsOf(kit.db, t.group_id)).includes(me);
  const raw = (said["state"] ?? "").toLowerCase().trim();
  const state =
    raw === "available" || raw === "open" || raw === "cancel"
      ? "open"
      : raw === "taken" || raw === "volunteer"
        ? "taken"
        : raw === "done" || raw === "complete" || raw === "completed"
          ? "done"
          : raw === "under progress" || raw === "in progress"
            ? "progress"
            : "";
  const fields = Object.keys(said).filter((k) => k !== "state" && k !== "assign");
  const no = (why: string) => `(I couldn't change the task "${t.title}": ${why})`;
  if (fields.length > 0) {
    if (!runs) return no("only its writer and those who run its post or group can change it.");
    const form = taskForm(said, t);
    const f = await readFields(kit, form);
    if (typeof f === "string") return no(f);
    const at = postPlace(form);
    await kit.db.sql`
      update task_cards_tasks set title = ${f.title}, description = ${f.description},
        skills = ${f.skills}, priority = ${f.priority}, hours = ${f.hours},
        check_back_date = ${f.checkBack}, city = ${at.city}, region = '', country = '',
        postal_code = '', lat = ${at.lat}, long = ${at.long}
      where id = ${t.id}`;
  }
  if (said["assign"] !== undefined) {
    const who = said["assign"].trim();
    const self = who.toLowerCase() === "me";
    if (self && !member) return no("only the group's members can take its tasks on.");
    if (!self && !runs) return no("only its writer and those who run it can give it to someone.");
    const why = await giveTask(kit.db, t, self ? me : "", self ? "" : who);
    if (why !== null) return no(why);
  }
  if (state !== "") {
    const now = (await taskById(kit.db, t.id)) ?? t;
    if (state === "progress") {
      if (!runs && now.assignee_id !== me) return no("only whoever is on it or its runners can.");
      await kit.db.sql`update task_cards_tasks set status = 'Under Progress' where id = ${t.id}`;
    } else {
      if (state === "taken" && !member) return no("only the group's members can take it on.");
      if (!(await setState(kit.db, now, state, me, runs)))
        return no("only its writer, those who run it or whoever is on it can.");
    }
  }
  return `I updated the task "${t.title}".`;
}

// Yvonne's task blocks in an answer (LNP45c): each is saved as the person (when they may) and
// turned into one plain line saying what happened. A task she added gets a Take me there line.
const TASK_BLOCK = /\[\[task(?:-edit:\s*([0-9a-z]{26}))?\]\]([\s\S]*?)\[\[\/task(?:-edit)?\]\]/g;
export async function taskMarks(
  kit: Kit,
  asked: Actor,
  postNumber: string,
  answer: string,
  groupId = "",
): Promise<string> {
  if (!answer.includes("[[task")) return answer;
  const actor: Actor = { ...asked, throughAssistant: true };
  let out = answer;
  let added: string | null = null;
  for (const m of [...answer.matchAll(TASK_BLOCK)]) {
    const said: Record<string, string> = {};
    for (const line of (m[2] ?? "").split("\n")) {
      const at = line.indexOf(":");
      if (at > 0) said[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim();
    }
    let note: string;
    if (actor.personId === null) note = "(I can save tasks only for people who are signed in.)";
    else if (m[1] === undefined && postNumber === "" && groupId !== "") {
      // LNP46d: a new task on the group page she's beside.
      const f = await readFields(kit, taskForm(said, null));
      if (typeof f === "string") note = `(I couldn't add that task: ${f})`;
      else if (!(await maySeeGroup(kit.db, actor, groupId)) || !allowed(actor, "task-cards.create"))
        note = "(I couldn't add that task here.)";
      else {
        added = await addGroupTask(
          kit,
          groupId,
          actor.personId,
          f,
          postPlace(taskForm(said, null)),
        );
        note = `I added the task "${f.title}".`;
      }
    } else if (m[1] === undefined) {
      const post = postNumber === "" ? null : await openPost(kit.db, actor, postNumber, true);
      const f =
        post === null || !TASK_POST_TYPES.includes(post.type)
          ? "Tasks go on Idea and Subject posts."
          : await readFields(kit, taskForm(said, null));
      if (typeof f === "string" || post === null) note = `(I couldn't add that task: ${String(f)})`;
      else {
        added = await addPostTask(kit, post.id, actor.personId, f, postPlace(taskForm(said, null)));
        note = `I added the task "${f.title}".`;
      }
    } else {
      const t = await taskById(kit.db, m[1]);
      if (t === null) note = "(I couldn't find that task.)";
      else note = await editByAssistant(kit, asked, actor, t, said);
    }
    out = out.replace(m[0], note);
  }
  if (added !== null && !out.includes("[[go:"))
    out += `\n[[go: /task-cards/${added} | Here's the task. You can change it or take it on here.]]`;
  return out;
}

// A form like the task boxes send, from Yvonne's lines, on top of a task's present values.
// A map pin from Yvonne (LNP46d): 'pin: 45.52, -122.68' sets it, 'pin: none' takes it off,
// nothing keeps what the task had.
function pinOf(
  said: string | undefined,
  had: { lat: number | null | undefined; long: number | null | undefined } | null,
): { pin: string; lat: string; long: string } {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(said ?? "");
  if (m !== null) return { pin: "yes", lat: m[1] ?? "", long: m[2] ?? "" };
  if (said !== undefined || had === null) return { pin: "", lat: "", long: "" };
  return { pin: "yes", lat: String(had.lat), long: String(had.long) };
}

function taskForm(said: Record<string, string>, t: Task | null): Record<string, unknown> {
  const has = (k: string) => said[k] !== undefined;
  const pinned = t !== null && t.lat !== null && t.long !== null;
  return {
    title: said["title"] ?? t?.title ?? "",
    description: said["what"] ?? t?.description ?? "",
    place: said["place"] ?? (t === null ? "" : placeWords(t)),
    hours: said["hours"] ?? (t === null ? "1" : hoursText(t.hours)),
    priority: said["pressing"] ?? t?.priority ?? "Casual",
    skills: said["skills"] ?? t?.skills.join(", ") ?? "",
    check_back_date:
      said["checkback"] ??
      said["done by"] ??
      (t === null || t.check_back_date === null
        ? ""
        : t.check_back_date.toISOString().slice(0, 10)),
    ...pinOf(said["pin"], pinned && !has("place") ? { lat: t?.lat, long: t?.long } : null),
  };
}

// How Yvonne writes and changes a post's tasks.
export const TASK_HOW = [
  "\nTasks: to add one here, once they said yes to what you showed them, write a block:",
  "[[task]] on its own line, then lines like 'title: Call the library', 'what: more about it',",
  "and only if they gave them 'place: words', 'pin: LAT, LONG' (a map pin, for tasks tied to a",
  "spot, only with numbers they gave or you are sure of), 'hours: 2', 'pressing: Casual,",
  "Pressing or Urgent', 'skills: a, b', 'checkback: 2027-01-31', then [[/task]]. The checkback",
  "date is when organizers should check back with whoever took it on if they hear nothing: if",
  "it passes and the task isn't done, the post's writer or the group's runners get a",
  "notification. To change a task (here or any task whose ID you see), the same with",
  "[[task-edit: ID]] and only the lines that change, plus when asked 'state: available' (open",
  "again, nobody on it: someone cancelled or went quiet), 'state: under progress', 'state:",
  "complete', 'assign: me' (they volunteer and take it on) or 'assign: NAME' (give it to that",
  "person, their name as it shows here; empty gives it to nobody). Only the task's writer and",
  "those who run its post or group change it or give it to others; anyone signed in adds one",
  "or takes one on (on a group, its members). When someone wants to volunteer, offer the open",
  "tasks that fit them and take them on with assign: me once they say yes.",
].join(" ");

// The place from a post task's form: the words in Where, and the map pin only when Also pin
// it on the map is ticked.
function postPlace(form: Record<string, unknown>) {
  const pinned = text(form, "pin") === "yes";
  const at = placeFields(form);
  return {
    city: text(form, "place").slice(0, 100),
    region: "",
    country: "",
    postal: "",
    lat: pinned ? at.lat : null,
    long: pinned ? at.long : null,
  };
}

export const room: Room = {
  key: "task-cards",
  mount(router, kit) {
    const maySeeTask = async (
      actor: Actor,
      t: { group_id: string | null; post_id: string | null },
    ): Promise<boolean> =>
      t.group_id !== null
        ? maySeeGroup(kit.db, actor, t.group_id)
        : (await openPost(kit.db, actor, t.post_id ?? "", false)) !== null;
    // A task on a private post or in a private group is seen only by who may see that (LNP54b,
    // LNP54c): every address of one task answers "not found" to everyone else.
    router.use("/:id/*", async (c, next) => {
      const t = await taskById(kit.db, c.req.param("id") ?? "");
      if (t !== null && !(await maySeeTask(await actorOf(kit.db, c), t))) return c.notFound();
      await next();
      return;
    });

    kit.every(60 * 60 * 1000, async () => {
      await tellCheckbacks(kit.db);
    });
    const addPictures = async (taskId: string, form: Record<string, unknown>) => {
      const raw = form["images"];
      const files = (Array.isArray(raw) ? raw : [raw]).filter(
        (f): f is File => f instanceof File && f.size > 0,
      );
      const have = (await picturesOf(kit.db, taskId)).length;
      for (const [i, f] of files.entries()) {
        if (have + i >= MAX_PICTURES || f.size > MAX_PICTURE_BYTES) continue;
        const bytes = new Uint8Array(await f.arrayBuffer());
        const type = pictureType(bytes);
        if (type === null) continue;
        const id = newId();
        const key = `task-cards/${taskId}/${id}`;
        await kit.files.put(key, { bytes, type });
        await kit.db.sql`
          insert into task_cards_pictures (id, task_id, file_key, file_type)
          values (${id}, ${taskId}, ${key}, ${type})
        `;
      }
    };
    const toGroup = (groupId: string, note?: string, taskId?: string) =>
      `/groups/${groupId}${note === undefined ? "" : `?note=${encodeURIComponent(note)}`}${
        taskId === undefined ? "#tasks" : `#task-${taskId}`
      }`;
    // Back to where a task lives: its group's page, or its post (LNP45c).
    const homeOf = async (t: Task, note?: string, taskId?: string) =>
      t.group_id !== null
        ? toGroup(t.group_id, note, taskId)
        : `${await postAddress(kit.db, t.post_id ?? "")}${
            note === undefined ? "" : `?note=${encodeURIComponent(note)}`
          }${taskId === undefined ? "#tasks" : `#task-${taskId}`}`;

    // A new task on an Idea or Subject post (LNP45c): anyone signed in may add one.
    router.post("/post/:postId/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("postId"), true);
      if (post === null || !TASK_POST_TYPES.includes(post.type)) return c.notFound();
      if (actor.personId === null || !allowed(actor, "task-cards.create"))
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody({ all: true });
      const back = await postAddress(kit.db, post.id);
      const f = await readFields(kit, form);
      if (typeof f === "string")
        return c.redirect(`${back}?note=${encodeURIComponent(f)}#tasks`, 303);
      const id = await addPostTask(kit, post.id, actor.personId, f, postPlace(form));
      await addPictures(id, form);
      return c.redirect(`${back}#task-${id}`, 303);
    });

    // Taking a task on, letting it go, marking it done, opening it again (LNP45c for posts;
    // LNP46 for groups, where only members take tasks on and its runners finish or reopen).
    const turn = (to: string, how: (t: Task, actor: Actor, me: string) => Promise<boolean>) =>
      router.post(`/:id/${to}`, async (c) => {
        const t = await taskById(kit.db, c.req.param("id"));
        if (t === null) return c.notFound();
        const actor = await actorOf(kit.db, c);
        if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
        const ok = await how(t, actor, actor.personId);
        const no =
          t.group_id === null
            ? "Only the task's writer, the post's writer or whoever is on it can do that."
            : "Only the group's members can take tasks on; its runners and whoever is on it move them.";
        return c.redirect(await homeOf(t, ok ? undefined : no, t.id), 303);
      });
    const runsTask = async (t: Task, a: Actor) =>
      t.group_id === null ? runsPostTask(kit.db, a, t) : mayRun(kit.db, a, t);
    const member = async (t: Task, me: string) =>
      t.group_id === null || (await memberIdsOf(kit.db, t.group_id)).includes(me);
    turn("take", async (t, _a, me) =>
      (await member(t, me)) ? setState(kit.db, t, "taken", me, false) : false,
    );
    turn("let-go", async (t, _a, me) => setState(kit.db, t, "open", me, false));
    turn("finish", async (t, a, me) => setState(kit.db, t, "done", me, await runsTask(t, a)));
    turn("reopen", async (t, a, me) => setState(kit.db, t, "open", me, await runsTask(t, a)));

    router.post("/new/:groupId", async (c) => {
      const groupId = c.req.param("groupId");
      if (!(await maySeeGroup(kit.db, await actorOf(kit.db, c), groupId))) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "task-cards.create"))
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody({ all: true });
      const f = await readFields(kit, form);
      if (typeof f === "string") return c.redirect(toGroup(groupId, f), 303);
      const id = newId();
      // The new form says the place in one box (place, pin); the old /tasks/new page in several.
      const at = "place" in form ? postPlace(form) : placeFields(form);
      await kit.db.sql`
        insert into task_cards_tasks
          (id, group_id, person_id, title, description, skills, priority, hours, check_back_date,
            city, region, country, postal_code, lat, long)
        values (${id}, ${groupId}, ${actor.personId}, ${f.title}, ${f.description}, ${f.skills},
          ${f.priority}, ${f.hours}, ${f.checkBack}, ${at.city}, ${at.region}, ${at.country},
          ${at.postal}, ${at.lat}, ${at.long})
      `;
      await addPictures(id, form);
      return c.redirect(toGroup(groupId, "Task was successfully created.", id), 303);
    });

    // The old New task page (tasks/new, at /tasks/new?group= the group's old number or this
    // copy's ID): New task and the same boxes as the group page's Add a task (LNP46).
    router.get("/new", async (c) => {
      const raw = (c.req.query("group") ?? "").trim().slice(0, 40);
      const groupId = /^\d+$/.test(raw) ? oldSiteId("group", raw) : raw;
      if (!(await maySeeGroup(kit.db, await actorOf(kit.db, c), groupId))) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "task-cards.create"))
        return c.redirect("/accounts/sign-in", 303);
      const body = (
        <div class="card task-new-page">
          <h1 class="center">New task</h1>
          <PostTaskForm action={`/task-cards/new/${groupId}`} />
        </div>
      );
      return screen(c, kit, "New task", body, { bare: true });
    });

    // A task's own page (View Details).
    router.get("/:id", async (c) => {
      const t = await taskById(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const runs = t.group_id === null ? false : await runsGroup(kit.db, actor, t.group_id);
      const v = await viewOf(kit.db, t, actor.personId, runs);
      const postRuns = t.group_id === null ? await runsPostTask(kit.db, actor, t) : undefined;
      const body = (
        <div class="task-page">
          <div class="task-page-top">
            <a class="button button-plain small" href={await homeOf(t)}>
              {t.group_id === null ? "Back to the post" : "Back to Group"}
            </a>
            {actor.personId === t.person_id && t.group_id !== null ? (
              <a class="button button-plain small" href={`/task-cards/${t.id}/edit`}>
                <Icon name="pen" /> Edit
              </a>
            ) : null}
          </div>
          <h1>{t.title}</h1>
          <div class="card">
            {postRuns === undefined ? (
              <Details {...v} withMap />
            ) : (
              <Details {...v} withMap postRuns={postRuns} />
            )}
          </div>
        </div>
      );
      return screen(c, kit, t.title, body, { bare: true });
    });

    router.get("/:id/edit", async (c) => {
      const t = await taskById(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (!(await mayRun(kit.db, actor, t))) return c.redirect(`/task-cards/${t.id}`, 303);
      const body = (
        <div class="card task-edit-page">
          <h1 class="center">Edit</h1>
          <PostTaskForm action={`/task-cards/${t.id}/edit`} t={t} />
          <form
            method="post"
            action={`/task-cards/${t.id}/delete`}
            onsubmit="return confirm('Are you sure?')"
          >
            <button class="as-link text-danger" type="submit">
              Destroy
            </button>
          </form>
        </div>
      );
      return screen(c, kit, "Edit", body);
    });

    router.post("/:id/edit", async (c) => {
      const t = await taskById(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (!(await mayRun(kit.db, actor, t))) return c.redirect(`/task-cards/${t.id}`, 303);
      const form = await c.req.parseBody({ all: true });
      const f = await readFields(kit, form);
      if (typeof f === "string")
        return screen(
          c,
          kit,
          "Edit",
          <PostTaskForm action={`/task-cards/${t.id}/edit`} t={t} problem={f} />,
        );
      const status = (STATUSES as readonly string[]).includes(text(form, "status"))
        ? text(form, "status")
        : t.status;
      const at = "place" in form || t.group_id === null ? postPlace(form) : placeFields(form);
      await kit.db.sql`
        update task_cards_tasks set title = ${f.title}, description = ${f.description},
          skills = ${f.skills}, priority = ${f.priority}, hours = ${f.hours},
          check_back_date = ${f.checkBack}, status = ${status}, city = ${at.city},
          region = ${at.region}, country = ${at.country}, postal_code = ${at.postal},
          lat = ${at.lat}, long = ${at.long}
        where id = ${t.id}
      `;
      await addPictures(t.id, form);
      return c.redirect(await homeOf(t, "Task was successfully updated.", t.id), 303);
    });

    router.post("/:id/delete", async (c) => {
      const t = await taskById(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (!(await mayRun(kit.db, actor, t))) return c.redirect(`/task-cards/${t.id}`, 303);
      for (const p of await kit.db.sql<{ file_key: string }[]>`
        select file_key from task_cards_pictures where task_id = ${t.id}
      `)
        await kit.files.remove(p.file_key);
      await kit.db.sql`delete from task_cards_tasks where id = ${t.id}`;
      return c.redirect(await homeOf(t, "Task was successfully destroyed."), 303);
    });

    // Moves a task between Available, Under Progress and Completed. The old site let anyone
    // signed in do this; here the group's members and the task's writer may.
    router.post("/:id/status", async (c) => {
      const t = await taskById(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      const members = t.group_id === null ? [] : await memberIdsOf(kit.db, t.group_id);
      const status = text(await c.req.parseBody(), "status");
      if (
        (STATUSES as readonly string[]).includes(status) &&
        (members.includes(actor.personId) ||
          actor.personId === t.person_id ||
          actor.personId === t.assignee_id ||
          (t.group_id === null && (await runsPostTask(kit.db, actor, t))))
      ) {
        await kit.db.sql`update task_cards_tasks set status = ${status} where id = ${t.id}`;
        return c.redirect(await homeOf(t, "Task was successfully updated.", t.id), 303);
      }
      return c.redirect(await homeOf(t, "Only the group's members can move its tasks.", t.id), 303);
    });

    // Gives the task to one of the group's members, or to nobody. Only its writer may.
    // Gives the task to someone, picked or typed by name (LNP46d): on a group, its writer and
    // the group's runners, to a member; on a post, the task's or post's writer, to anyone.
    router.post("/:id/assign", async (c) => {
      const t = await taskById(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const may =
        t.group_id === null
          ? await runsPostTask(kit.db, actor, t)
          : await mayRun(kit.db, actor, t, "task-cards.assign");
      if (!may) return c.redirect(await homeOf(t, undefined, t.id), 303);
      const form = await c.req.parseBody();
      const no = await giveTask(kit.db, t, text(form, "assignee"), text(form, "assignee_name"));
      return c.redirect(await homeOf(t, no ?? "Task was successfully updated.", t.id), 303);
    });

    router.post("/:id/comment", async (c) => {
      const t = await taskById(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "task-cards.comment"))
        return c.redirect("/accounts/sign-in", 303);
      const checked = await kit.doorIn.takeIn(text(await c.req.parseBody(), "body"), "site");
      if (checked.ok) {
        await kit.db.sql`
          insert into task_cards_comments (id, task_id, person_id, body)
          values (${newId()}, ${t.id}, ${actor.personId}, ${checked.text})
        `;
      }
      return c.redirect(await homeOf(t, undefined, t.id), 303);
    });

    router.post("/:id/comment/:commentId/delete", async (c) => {
      const t = await taskById(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      const commentId = c.req.param("commentId");
      if (actor.personId !== null && isId(commentId)) {
        await kit.db.sql`
          delete from task_cards_comments
          where id = ${commentId} and task_id = ${t.id} and person_id = ${actor.personId}
        `;
      }
      return c.redirect(await homeOf(t, undefined, t.id), 303);
    });

    router.get("/picture/:id", async (c) => {
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const rows = await kit.db.sql<
        { file_key: string; post_id: string | null; group_id: string | null }[]
      >`
        select x.file_key, t.post_id, t.group_id from task_cards_pictures x
        join task_cards_tasks t on t.id = x.task_id where x.id = ${id}
      `;
      const row = rows[0];
      if (row === undefined) return c.notFound();
      if (!(await maySeeTask(await actorOf(kit.db, c), row))) return c.notFound();
      const file = await kit.files.get(row.file_key);
      if (file === null) return c.notFound();
      return c.body(new Uint8Array(file.bytes), 200, {
        "content-type": file.type,
        "cache-control": "private, max-age=86400",
      });
    });
  },
};

// Tasks and comments on them written since a time, for the AI check (phone-alerts).
export async function tasksSince(db: Database, after: Date) {
  const rows = await db.sql<
    {
      id: string;
      task_id: string;
      post_id: string | null;
      group_id: string | null;
      person_id: string;
      title: string;
      body: string;
      at: Date;
    }[]
  >`
    select id, id as task_id, post_id, group_id, person_id, title, description as body,
      created_at as at
    from task_cards_tasks where created_at > ${after}
    union all
    select k.id, k.task_id, t.post_id, t.group_id, k.person_id, '', k.body, k.at
    from task_cards_comments k join task_cards_tasks t on t.id = k.task_id where k.at > ${after}
    order by at, id limit 100`;
  return rows.map((r) => ({
    id: `task-${r.id}`,
    personId: r.person_id,
    text: `${r.title}\n\n${r.body}`,
    link: `/task-cards/${r.task_id}`,
    ...(r.group_id !== null ? { groupId: r.group_id } : { postId: r.post_id ?? "" }),
    at: r.at,
  }));
}
