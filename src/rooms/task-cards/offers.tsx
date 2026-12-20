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
import { MapScripts } from "../posts/offers.tsx";
import { nameOf, screen } from "../accounts/offers.tsx";
import { groupNames, memberIdsOf, runsGroup } from "../groups/offers.tsx";
import { ago } from "../sections/offers.tsx";

export type GroupInfo = { id: string; name: string; ownerId: string };

const STATUSES = ["Available Tasks", "Under Progress", "Completed Tasks"] as const;
const PRIORITIES = ["Casual", "Pressing", "Urgent"] as const;
const MAX_PICTURE_BYTES = 3 * 1024 * 1024;
const MAX_PICTURES = 10;

type Task = {
  id: string;
  group_id: string;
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
function Details(props: View & { withMap?: boolean }) {
  const t = props.t;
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
        {canStatus ? (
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
        <section>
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
  const members = await memberIdsOf(db, t.group_id);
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
): Promise<{ id: string; title: string; group: string; priority: string; hours: string }[]> {
  const rows = await db.sql<
    { id: string; title: string; group_id: string; priority: string; hours: string }[]
  >`
    select id, title, group_id, priority, hours::text as hours from task_cards_tasks
    where status = 'Available Tasks' and assignee_id is null
    order by case priority when 'Urgent' then 0 when 'Pressing' then 1 else 2 end, created_at desc
    limit ${most}
  `;
  const names = await groupNames(
    db,
    rows.map((r) => r.group_id),
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    group: names.get(r.group_id) ?? "",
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

export const room: Room = {
  key: "task-cards",
  mount(router, kit) {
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
      const v = await viewOf(kit.db, t, actor.personId, await runsGroup(kit.db, actor, t.group_id));
      const body = (
        <div class="task-page">
          <div class="task-page-top">
            <a class="button button-plain small" href={`/groups/${t.group_id}`}>
              Back to Group
            </a>
            {actor.personId === t.person_id ? (
              <a class="button button-plain small" href={`/task-cards/${t.id}/edit`}>
                <Icon name="pen" /> Edit
              </a>
            ) : null}
          </div>
          <h1>{t.title}</h1>
          <div class="card">
            <Details {...v} withMap />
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
          <EditForm t={t} />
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
      if (typeof f === "string") return screen(c, kit, "Edit", <EditForm t={t} problem={f} />);
      const status = (STATUSES as readonly string[]).includes(text(form, "status"))
        ? text(form, "status")
        : t.status;
      const at = placeFields(form);
      await kit.db.sql`
        update task_cards_tasks set title = ${f.title}, description = ${f.description},
          skills = ${f.skills}, priority = ${f.priority}, hours = ${f.hours},
          check_back_date = ${f.checkBack}, status = ${status}, city = ${at.city},
          region = ${at.region}, country = ${at.country}, postal_code = ${at.postal},
          lat = ${at.lat}, long = ${at.long}
        where id = ${t.id}
      `;
      await addPictures(t.id, form);
      return c.redirect(toGroup(t.group_id, "Task was successfully updated.", t.id), 303);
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
      return c.redirect(toGroup(t.group_id, "Task was successfully destroyed."), 303);
    });

    // Moves a task between Available, Under Progress and Completed. The old site let anyone
    // signed in do this; here the group's members and the task's writer may.
    router.post("/:id/status", async (c) => {
      const t = await taskById(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      const members = await memberIdsOf(kit.db, t.group_id);
      const status = text(await c.req.parseBody(), "status");
      if (
        (STATUSES as readonly string[]).includes(status) &&
        (members.includes(actor.personId) || actor.personId === t.person_id)
      ) {
        await kit.db.sql`update task_cards_tasks set status = ${status} where id = ${t.id}`;
        return c.redirect(toGroup(t.group_id, "Task was successfully updated.", t.id), 303);
      }
      return c.redirect(
        toGroup(t.group_id, "Only the group's members can move its tasks.", t.id),
        303,
      );
    });

    // Gives the task to one of the group's members, or to nobody. Only its writer may.
    router.post("/:id/assign", async (c) => {
      const t = await taskById(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (!(await mayRun(kit.db, actor, t, "task-cards.assign")))
        return c.redirect(toGroup(t.group_id, undefined, t.id), 303);
      const who = text(await c.req.parseBody(), "assignee");
      const members = await memberIdsOf(kit.db, t.group_id);
      if (who !== "" && !members.includes(who))
        return c.redirect(toGroup(t.group_id, undefined, t.id), 303);
      await kit.db.sql`
        update task_cards_tasks set assignee_id = ${who === "" ? null : who} where id = ${t.id}
      `;
      return c.redirect(toGroup(t.group_id, "Task was successfully updated.", t.id), 303);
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
      return c.redirect(toGroup(t.group_id, undefined, t.id), 303);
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
      return c.redirect(toGroup(t.group_id, undefined, t.id), 303);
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
