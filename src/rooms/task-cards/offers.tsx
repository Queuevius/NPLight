// Room 9: Task cards. A group's tasks, shown on the group's page as on the old site: three
// lists (Available, Under Progress, Completed) of cards; each card opens the task in a pop-up
// with its details, status, who it is given to, pictures and comments.
import type { Context } from "hono";
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId, oldSiteId } from "../../core/ids/offers.ts";
import { actorOf, allowed, type Actor } from "../../core/permissions/offers.ts";
import { Hidden, Icon, Modal } from "../../theme/offers.tsx";
import { MAPS } from "../../core/adapters/offers.ts";
import { MapScripts, postAddress, postById } from "../posts/offers.tsx";
import { nameOf, screen } from "../accounts/offers.tsx";
import { groupNames, groupOwnerId, memberIdsOf, runsGroup } from "../groups/offers.tsx";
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

function Person(props: { name: string }) {
  return (
    <span class="task-person">
      <span class="task-face">
        <Icon name="user" />
      </span>
      {props.name}
    </span>
  );
}

function Card(props: { t: Task; names: Map<string, string>; pictures: string[] }) {
  const t = props.t;
  return (
    <a class="task-card" href={`#task-${t.id}`}>
      <h5 class="task-title" title={t.title}>
        {t.title}
      </h5>
      {props.pictures.length === 0 ? null : (
        <div class="task-image-preview">
          <img src={`/task-cards/picture/${props.pictures[0] ?? ""}`} alt={`${t.title} Image`} />
          {props.pictures.length > 1 ? (
            <span class="image-count">+{props.pictures.length - 1}</span>
          ) : null}
        </div>
      )}
      <div class="task-meta">
        <span class={priorityClass(t.priority)}>{t.priority}</span>
        <span class="hours-badge">{hoursText(t.hours)} hrs</span>
      </div>
      {t.check_back_date === null ? null : (
        <div class="meta">
          <Icon name="calendar" /> Est. Finish: {longDate(t.check_back_date, true)}
        </div>
      )}
      <p class="task-description" title={t.description}>
        {shortText(t.description, 100)}
      </p>
      <div class="task-footer">
        <Person name={props.names.get(t.person_id) ?? "?"} />
        {t.assignee_id === null ? null : (
          <div class="meta">
            <Person name={""} />
            Assigned: {props.names.get(t.assignee_id) ?? "?"}
          </div>
        )}
        {t.skills.length === 0 ? null : (
          <div class="skills-preview">
            {t.skills.slice(0, 2).map((s) => (
              <span class="skill-pill">{s}</span>
            ))}
            {t.skills.length > 2 ? <span class="more-skills">+{t.skills.length - 2}</span> : null}
          </div>
        )}
      </div>
    </a>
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
              <select name="assignee" aria-label="Assign">
                <option value="">Unassign</option>
                {props.members.map((m) => (
                  <option value={m} selected={t.assignee_id === m}>
                    {name(m)}
                  </option>
                ))}
              </select>
              <button class="button button-plain small" type="submit">
                Assign
              </button>
            </form>
          ) : null}
        </section>
        {props.pictures.length === 0 ? null : (
          <section>
            <h3 class="detail-heading">Attachments</h3>
            <div class="pictures">
              {props.pictures.map((p, i) => (
                <img src={`/task-cards/picture/${p}`} alt={`${t.title} Image ${i + 1}`} />
              ))}
            </div>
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
  const rows = await db.sql<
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
    limit ${most}
  `;
  const names = await groupNames(
    db,
    rows.flatMap((r) => (r.group_id === null ? [] : [r.group_id])),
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

// The boxes for a new task, as the old Create New Task pop-up has them.
function NewTaskForm(props: { groupId: string }) {
  return (
    <form
      class="task-form"
      method="post"
      action={`/task-cards/new/${props.groupId}`}
      enctype="multipart/form-data"
    >
      <div class="field">
        <label for="task-title">Task Title</label>
        <input id="task-title" name="title" placeholder="Enter a clear, descriptive title" />
      </div>
      <div class="field">
        <label for="task-description">Task Description</label>
        <textarea
          id="task-description"
          name="description"
          rows={4}
          placeholder="Describe what needs to be done, provide context, and any specific requirements"
        ></textarea>
      </div>
      <div class="task-two">
        <div class="field">
          <label for="task-priority">Priority Level</label>
          <select id="task-priority" name="priority">
            {PRIORITIES.map((p) => (
              <option value={p} selected={p === "Casual"}>
                {p}
              </option>
            ))}
          </select>
          <small class="meta">How urgent is this task?</small>
        </div>
        <div class="field">
          <label for="task-hours">Estimated Hours</label>
          <input
            id="task-hours"
            name="hours"
            type="number"
            step="0.1"
            min="0.1"
            max="999.99"
            value="1.0"
            placeholder="e.g., 1.5"
          />
          <small class="meta">Approximate time needed to complete</small>
        </div>
      </div>
      <div class="field">
        <label for="task-skills">Required Skills</label>
        <input
          id="task-skills"
          name="skills"
          placeholder="JavaScript, Ruby, UI/UX (comma separated)"
        />
        <small class="meta">Skills needed to complete this task</small>
      </div>
      <div class="field">
        <label for="task-images">Task Images</label>
        <input id="task-images" name="images" type="file" multiple accept="image/jpeg, image/png" />
        <small class="meta">Upload relevant screenshots or images (optional)</small>
      </div>
      <div class="field">
        <label for="task-date">Check Back Date (Est. Finish)</label>
        <input id="task-date" name="check_back_date" type="date" />
        <small class="meta">Optional: Estimated date to check back or when it might be done.</small>
      </div>
      <LocationField />
      <div class="task-form-end">
        <a class="button button-grey" href="#close">
          Cancel
        </a>
        <button class="button button-main" type="submit">
          Create Task
        </button>
      </div>
      <MapScripts />
    </form>
  );
}

// The Location part of the old task form (tasks/_form): Map or Text, then the place.
function LocationField(props: { t?: Task }) {
  const t = props.t;
  return (
    <div class="field task-loc" data-mode="text">
      <label>Location</label>
      <div class="task-loc-pick">
        <label class="button button-plain small">
          <input
            type="radio"
            name="location_mode"
            value="map"
            onchange="this.closest('.task-loc').dataset.mode='map'"
          />{" "}
          Map
        </label>
        <label class="button button-plain small">
          <input
            type="radio"
            name="location_mode"
            value="text"
            checked
            onchange="this.closest('.task-loc').dataset.mode='text'"
          />{" "}
          Text
        </label>
      </div>
      <div class="task-loc-map">
        <Hidden name="lat" value={t === undefined || t.lat === null ? "" : String(t.lat)} />
        <Hidden name="long" value={t === undefined || t.long === null ? "" : String(t.long)} />
        <div
          class="map-box map-box-task"
          data-map="pick"
          data-lookup={MAPS.lookup}
          data-tiles={MAPS.tiles}
          data-credit={MAPS.credit}
        ></div>
      </div>
      <div class="task-two task-loc-text">
        <input name="city" value={t?.city ?? ""} placeholder="City or Online" aria-label="City" />
        <input
          name="region"
          value={t?.region ?? ""}
          placeholder="State / Province / Region"
          aria-label="Region"
        />
        <input name="country" value={t?.country ?? ""} placeholder="Country" aria-label="Country" />
        <input
          name="postal_code"
          value={t?.postal_code ?? ""}
          placeholder="Postal / Area Code"
          aria-label="Postal code"
        />
      </div>
    </div>
  );
}

// The old Edit page's boxes (tasks/_form): every part of the task, the place in words.
function EditForm(props: { t: Task; problem?: string }) {
  const t = props.t;
  const text = (name: string, label: string, value: string, placeholder: string) => (
    <div class="field">
      <label for={`task-${name}`}>{label}</label>
      <input id={`task-${name}`} name={name} value={value} placeholder={placeholder} />
    </div>
  );
  return (
    <form
      class="task-form"
      method="post"
      action={`/task-cards/${t.id}/edit`}
      enctype="multipart/form-data"
    >
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      {text("title", "Title", t.title, "Title")}
      <div class="field">
        <label for="task-images">Upload Images</label>
        <input id="task-images" name="images" type="file" multiple accept="image/jpeg, image/png" />
      </div>
      {text(
        "skills",
        "Skills (comma separated)",
        t.skills.join(", "),
        "Enter skills like: JavaScript, Ruby, UI/UX",
      )}
      <div class="field">
        <label for="task-status">Task Status</label>
        <select id="task-status" name="status">
          {STATUSES.map((s) => (
            <option value={s} selected={s === t.status}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <div class="field">
        <label for="task-priority">Priority</label>
        <select id="task-priority" name="priority">
          {PRIORITIES.map((p) => (
            <option value={p} selected={p === t.priority}>
              {p}
            </option>
          ))}
        </select>
      </div>
      <div class="field">
        <label for="task-hours">Estimated Hours</label>
        <input
          id="task-hours"
          name="hours"
          type="number"
          step="0.1"
          min="0.1"
          max="999.99"
          value={hoursText(t.hours)}
          placeholder="Enter hours (e.g., 1.5)"
        />
      </div>
      <div class="field">
        <label for="task-description">Description</label>
        <textarea id="task-description" name="description" rows={5} placeholder="Task Description">
          {t.description}
        </textarea>
      </div>
      <div class="field">
        <label for="task-date">Check Back Date (Est. Finish)</label>
        <input
          id="task-date"
          name="check_back_date"
          type="date"
          value={t.check_back_date === null ? "" : t.check_back_date.toISOString().slice(0, 10)}
        />
        <small class="meta">Optional: Estimated date to check back or when it might be done.</small>
      </div>
      <LocationField t={t} />
      <div class="task-form-end">
        <button class="button button-main" type="submit">
          Update Task
        </button>
      </div>
      <MapScripts />
    </form>
  );
}

// The Tasks part of a group's page: a heading with Add New, then the three lists of cards and a
// pop-up for each task. It starts open when the group has tasks.
export async function tasksSection(_c: Context, kit: Kit, actor: Actor, group: GroupInfo) {
  const tasks = await kit.db.sql<Task[]>`
    select * from task_cards_tasks where group_id = ${group.id} order by created_at desc, id
  `;
  const runs = await runsGroup(kit.db, actor, group.id);
  const views: View[] = [];
  for (const t of tasks) views.push(await viewOf(kit.db, t, actor.personId, runs));
  const canAdd = actor.personId !== null && allowed(actor, "task-cards.create");
  const list = (status: string, title: string, open: boolean) => {
    const these = views.filter((v) => v.t.status === status);
    return (
      <details class="task-list" open={open}>
        <summary>
          <h3>{title}</h3>
          <span class="task-count">{these.length}</span>
        </summary>
        <div class="task-grid">
          {these.map((v) => (
            <Card t={v.t} names={v.names} pictures={v.pictures} />
          ))}
        </div>
      </details>
    );
  };
  return (
    <details class="card section group-section" id="tasks" open={tasks.length > 0}>
      <summary class="task-head">
        <h1 class="section-title">Tasks:</h1>
        {canAdd ? (
          <a class="button button-plain" href="#new-task">
            Add New
          </a>
        ) : null}
      </summary>
      <div class="section-body">
        {list("Available Tasks", "Available Tasks", true)}
        {list("Under Progress", "Under Progress", true)}
        {list("Completed Tasks", "Completed Tasks", false)}
      </div>
      {views.map((v) => (
        <Modal id={`task-${v.t.id}`} title={v.t.title}>
          {actor.personId === v.t.person_id || runs ? (
            <a class="button button-plain small task-edit" href={`/task-cards/${v.t.id}/edit`}>
              <Icon name="pen" /> Edit
            </a>
          ) : null}
          <Details {...v} />
          <div class="task-form-end">
            <a class="as-link" href="#close">
              Close
            </a>
            <a class="button button-dark" href={`/task-cards/${v.t.id}`}>
              View Details
            </a>
          </div>
        </Modal>
      ))}
      {canAdd ? (
        <Modal id="new-task" title="Create New Task">
          <NewTaskForm groupId={group.id} />
        </Modal>
      ) : null}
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
function TaskButtons(props: { t: Task; me: string | null; runs: boolean }) {
  const t = props.t;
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
      {!done && t.assignee_id === null ? button("take", "I'll do this", "button-main") : null}
      {!done && (mine || props.runs) ? button("finish", "Mark done", "button-main") : null}
      {!done && mine ? button("let-go", "Let it go") : null}
      {done && (mine || props.runs) ? button("reopen", "Open it again") : null}
      {props.runs ? (
        <a class="button button-plain small" href={`${base}/edit`}>
          Edit
        </a>
      ) : null}
      <a class="button button-plain small" href={base}>
        Its page and comments
      </a>
    </div>
  );
}

// One task on a post: a line with its state, which opens to show the rest.
function TaskLine(props: { v: View; runs: boolean }) {
  const t = props.v.t;
  const state = stateOf(t, props.v.names);
  const place = placeWords(t);
  const pinned = t.lat !== null && t.long !== null;
  return (
    <details class={`tk tk-${state.kind}`} id={`task-${t.id}`}>
      <summary>
        <span class="tk-dot" aria-hidden="true"></span>
        <span class="tk-title">{t.title}</span>
        <span class="tk-state">{state.words}</span>
        {t.priority === "Casual" ? null : (
          <span class={priorityClass(t.priority)}>{t.priority}</span>
        )}
      </summary>
      <div class="tk-body">
        {t.description === "" ? null : t.description.split(/\n\s*\n/).map((part) => <p>{part}</p>)}
        {place === "" && !pinned ? null : (
          <p class="tk-where">
            <Icon name="bi-pin-map" /> {place === "" ? "Pinned on the map" : place}
            {pinned ? (
              <>
                {" "}
                <a href={`/task-cards/${t.id}`}>See it on the map</a>
              </>
            ) : null}
          </p>
        )}
        <p class="meta">
          About {hoursText(t.hours)} hours
          {t.check_back_date === null ? "" : `, checkback ${longDate(t.check_back_date, true)}`}.
          Added by {props.v.names.get(t.person_id) ?? "?"}
          {props.v.comments.length === 0
            ? ""
            : `, ${props.v.comments.length} comment${props.v.comments.length === 1 ? "" : "s"}`}
          .
        </p>
        {t.skills.length === 0 ? null : (
          <div class="skills-preview">
            {t.skills.map((s) => (
              <span class="skill-pill">{s}</span>
            ))}
          </div>
        )}
        <TaskButtons t={t} me={props.v.me} runs={props.runs} />
      </div>
    </details>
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
  const views: View[] = [];
  for (const t of tasks) views.push(await viewOf(kit.db, t, actor.personId));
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
          these.map((v) => <TaskLine v={v} runs={runs(v.t)} />)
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
        `${t.priority === "Casual" ? "" : `; ${t.priority}`}${place === "" ? "" : `; ${place}`})` +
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
    const owner =
      t.post_id !== null
        ? ((await postById(db, t.post_id))?.ownerId ?? null)
        : t.group_id === null
          ? null
          : await groupOwnerId(db, t.group_id);
    if (owner !== null)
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

// Yvonne's task blocks in an answer (LNP45c): each is saved as the person (when they may) and
// turned into one plain line saying what happened. A task she added gets a Take me there line.
const TASK_BLOCK = /\[\[task(?:-edit:\s*([0-9a-z]{26}))?\]\]([\s\S]*?)\[\[\/task(?:-edit)?\]\]/g;
export async function taskMarks(
  kit: Kit,
  asked: Actor,
  postNumber: string,
  answer: string,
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
    else if (m[1] === undefined) {
      const post = postNumber === "" ? null : await postById(kit.db, postNumber);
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
      if (t === null || t.post_id === null) note = "(I couldn't find that task.)";
      else {
        const runs = await runsPostTask(kit.db, actor, t);
        const state = (said["state"] ?? "").toLowerCase();
        const changes = Object.keys(said).some((k) => k !== "state");
        let ok = true;
        if (changes) {
          if (!runs) ok = false;
          else {
            const form = taskForm(said, t);
            const f = await readFields(kit, form);
            if (typeof f === "string") ok = false;
            else {
              const at = postPlace(form);
              await kit.db.sql`
                update task_cards_tasks set title = ${f.title}, description = ${f.description},
                  skills = ${f.skills}, priority = ${f.priority}, hours = ${f.hours},
                  check_back_date = ${f.checkBack}, city = ${at.city}, lat = ${at.lat},
                  long = ${at.long}
                where id = ${t.id}`;
            }
          }
        }
        if (ok && ["open", "taken", "done"].includes(state)) {
          const now = (await taskById(kit.db, t.id)) ?? t;
          ok = await setState(
            kit.db,
            now,
            state as "open" | "taken" | "done",
            actor.personId,
            runs,
          );
        }
        note = ok
          ? `I updated the task "${t.title}".`
          : `(I couldn't change the task "${t.title}": only its writer, the post's writer or whoever is on it can.)`;
      }
    }
    out = out.replace(m[0], note);
  }
  if (added !== null && !out.includes("[[go:"))
    out += `\n[[go: /task-cards/${added} | Here's the task. You can change it or take it on here.]]`;
  return out;
}

// A form like the task boxes send, from Yvonne's lines, on top of a task's present values.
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
    pin: pinned && !has("place") ? "yes" : "",
    lat: pinned ? String(t?.lat) : "",
    long: pinned ? String(t?.long) : "",
  };
}

// How Yvonne writes and changes a post's tasks.
const TASK_HOW = [
  "\nTo add a task to this post, once they said yes to what you showed them, write a block:",
  "[[task]] on its own line, then lines like 'title: Call the library', 'what: more about it',",
  "and only if they gave them 'place: words', 'hours: 2', 'pressing: Casual, Pressing or Urgent',",
  "'skills: a, b', 'checkback: 2027-01-31', then [[/task]]. The checkback date is the date",
  "set for a task to let organizers know when to check back with people if they don't hear",
  "anything: if it passes and the task isn't done, the post's or group's writer gets a",
  "notification linking to the task. To change one, the same with",
  "[[task-edit: ID]] and only the lines that change, plus 'state: open', 'state: taken' (they",
  "take it on) or 'state: done' if asked. Only the task's writer or the post's writer can change",
  "it; anyone signed in can add one or take one on.",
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
      const post = await postById(kit.db, c.req.param("postId"));
      if (post === null || !TASK_POST_TYPES.includes(post.type)) return c.notFound();
      const actor = await actorOf(kit.db, c);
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

    // Taking a post task on, letting it go, marking it done, opening it again (LNP45c).
    const turn = (to: string, how: (t: Task, actor: Actor, me: string) => Promise<boolean>) =>
      router.post(`/:id/${to}`, async (c) => {
        const t = await taskById(kit.db, c.req.param("id"));
        if (t === null || t.post_id === null) return c.notFound();
        const actor = await actorOf(kit.db, c);
        if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
        const ok = await how(t, actor, actor.personId);
        const no = "Only the task's writer, the post's writer or whoever is on it can do that.";
        return c.redirect(await homeOf(t, ok ? undefined : no, t.id), 303);
      });
    turn("take", async (t, _a, me) => setState(kit.db, t, "taken", me, false));
    turn("let-go", async (t, _a, me) => setState(kit.db, t, "open", me, false));
    turn("finish", async (t, a, me) =>
      setState(kit.db, t, "done", me, await runsPostTask(kit.db, a, t)),
    );
    turn("reopen", async (t, a, me) =>
      setState(kit.db, t, "open", me, await runsPostTask(kit.db, a, t)),
    );

    router.post("/new/:groupId", async (c) => {
      const groupId = c.req.param("groupId");
      if ((await groupNames(kit.db, [groupId])).size === 0) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "task-cards.create"))
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody({ all: true });
      const f = await readFields(kit, form);
      if (typeof f === "string") return c.redirect(toGroup(groupId, f), 303);
      const id = newId();
      const at = placeFields(form);
      await kit.db.sql`
        insert into task_cards_tasks
          (id, group_id, person_id, title, description, skills, priority, hours, check_back_date,
            city, region, country, postal_code, lat, long)
        values (${id}, ${groupId}, ${actor.personId}, ${f.title}, ${f.description}, ${f.skills},
          ${f.priority}, ${f.hours}, ${f.checkBack}, ${at.city}, ${at.region}, ${at.country},
          ${at.postal}, ${at.lat}, ${at.long})
      `;
      await addPictures(id, form);
      return c.redirect(toGroup(groupId, "Task was successfully created."), 303);
    });

    // The old New task page (tasks/new, at /tasks/new?group= the group's old number or this
    // copy's ID): New task and the same boxes as the group page's Create New Task pop-up.
    router.get("/new", async (c) => {
      const raw = (c.req.query("group") ?? "").trim().slice(0, 40);
      const groupId = /^\d+$/.test(raw) ? oldSiteId("group", raw) : raw;
      if ((await groupNames(kit.db, [groupId])).size === 0) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "task-cards.create"))
        return c.redirect("/accounts/sign-in", 303);
      const body = (
        <div class="card task-new-page">
          <h1 class="center">New task</h1>
          <NewTaskForm groupId={groupId} />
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
          {t.group_id === null ? (
            <PostTaskForm action={`/task-cards/${t.id}/edit`} t={t} />
          ) : (
            <EditForm t={t} />
          )}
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
          t.group_id === null ? (
            <PostTaskForm action={`/task-cards/${t.id}/edit`} t={t} problem={f} />
          ) : (
            <EditForm t={t} problem={f} />
          ),
        );
      const status = (STATUSES as readonly string[]).includes(text(form, "status"))
        ? text(form, "status")
        : t.status;
      const at = t.group_id === null ? postPlace(form) : placeFields(form);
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
    router.post("/:id/assign", async (c) => {
      const t = await taskById(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (t.group_id === null || !(await mayRun(kit.db, actor, t, "task-cards.assign")))
        return c.redirect(await homeOf(t, undefined, t.id), 303);
      const who = text(await c.req.parseBody(), "assignee");
      const members = t.group_id === null ? [] : await memberIdsOf(kit.db, t.group_id);
      if (who !== "" && !members.includes(who))
        return c.redirect(await homeOf(t, undefined, t.id), 303);
      await kit.db.sql`
        update task_cards_tasks set assignee_id = ${who === "" ? null : who} where id = ${t.id}
      `;
      return c.redirect(await homeOf(t, "Task was successfully updated.", t.id), 303);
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
      const rows = await kit.db.sql<{ file_key: string }[]>`
        select file_key from task_cards_pictures where id = ${id}
      `;
      const row = rows[0];
      if (row === undefined) return c.notFound();
      const file = await kit.files.get(row.file_key);
      if (file === null) return c.notFound();
      return c.body(new Uint8Array(file.bytes), 200, {
        "content-type": file.type,
        "cache-control": "private, max-age=86400",
      });
    });
  },
};
