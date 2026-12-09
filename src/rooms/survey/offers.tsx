// Room 18: Feedback survey. The old site's User Survey (feedbacks/new): every question with its
// answers to pick from and a comment box, then Save. Signed-in people only, as on the old site.
import type { Room } from "../../core/room-kit/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { screen } from "../accounts/offers.tsx";

type Question = { id: string; body: string; options: { id: string; body: string }[] };

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

// Only an address on this site, never somewhere else.
function local(address: string): string {
  return address.startsWith("/") && !address.startsWith("//") ? address : "";
}

// One feedback (a saved survey), as the master admin list shows it: who saved it and when.
export type AdminFeedback = {
  id: string;
  personId: string;
  at: Date;
  answers: number;
};

// Every feedback, oldest first, as the old admin list showed them.
export async function feedbacks(db: Database): Promise<AdminFeedback[]> {
  const rows = await db.sql<{ id: string; person_id: string; created_at: Date; n: number }[]>`
    select f.id, f.person_id, f.created_at,
      (select count(*) from survey_answers a where a.feedback_id = f.id) as n
    from survey_feedbacks f
    order by f.created_at, f.id
  `;
  return rows.map((r) => ({
    id: r.id,
    personId: r.person_id,
    at: r.created_at,
    answers: Number(r.n),
  }));
}

// One feedback by its id, or null.
export async function feedbackById(db: Database, id: string): Promise<AdminFeedback | null> {
  const rows = await db.sql<{ id: string; person_id: string; created_at: Date; n: number }[]>`
    select f.id, f.person_id, f.created_at,
      (select count(*) from survey_answers a where a.feedback_id = f.id) as n
    from survey_feedbacks f
    where f.id = ${id}
  `;
  const r = rows[0];
  if (r === undefined) return null;
  return { id: r.id, personId: r.person_id, at: r.created_at, answers: Number(r.n) };
}

// Removes one feedback and its answers, as the old admin Destroy did.
export async function removeFeedback(db: Database, id: string): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    delete from survey_feedbacks where id = ${id} returning id
  `;
  return rows.length > 0;
}

// One questionnaire, as the old site's master admin Questionnaires pages keep it: a named set
// of survey questions.
export type AdminQuestionnaire = {
  id: string;
  name: string;
  description: string;
  at: Date;
  updatedAt: Date;
};

// One questionnaire by its id, or null.
export async function questionnaireById(
  db: Database,
  id: string,
): Promise<AdminQuestionnaire | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<
    { id: string; name: string; description: string; created_at: Date; updated_at: Date }[]
  >`
    select id, name, description, created_at, updated_at
    from survey_questionnaires where id = ${id}
  `;
  const r = rows[0];
  if (r === undefined) return null;
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    at: r.created_at,
    updatedAt: r.updated_at,
  };
}

// Removes one questionnaire. True when a record was there to remove.
export async function removeQuestionnaire(db: Database, id: string): Promise<boolean> {
  if (!isId(id)) return false;
  const rows = await db.sql<{ id: string }[]>`
    delete from survey_questionnaires where id = ${id} returning id
  `;
  return rows.length > 0;
}

export const room: Room = {
  key: "survey",
  mount(router, kit) {
    // Delete account: this room's share of what the person made goes.
    kit.events.on("accounts.deleted", async (event) => {
      const p = event.data["person"];
      if (typeof p !== "string") return;
      await kit.db.sql`
        delete from survey_answers
        where feedback_id in (select id from survey_feedbacks where person_id = ${p})
      `;
      await kit.db.sql`delete from survey_feedbacks where person_id = ${p}`;
    });

    const questions = async (): Promise<Question[]> => {
      const qs = await kit.db.sql<{ id: string; body: string }[]>`
        select id, body from survey_questions order by created_at, id
      `;
      const opts = await kit.db.sql<{ id: string; question_id: string; body: string }[]>`
        select id, question_id, body from survey_options order by created_at, id
      `;
      return qs.map((q) => ({
        id: q.id,
        body: q.body,
        options: opts.filter((o) => o.question_id === q.id),
      }));
    };

    router.get("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "survey.answer"))
        return c.redirect("/accounts/sign-in", 303);
      const list = await questions();
      // Where Save goes back to: the page the person came from, as on the old site.
      const from = c.req.header("referer") ?? "";
      let back = "";
      try {
        const u = new URL(from);
        if (u.host === new URL(c.req.url).host) back = local(u.pathname + u.search);
      } catch {
        back = "";
      }
      const body = (
        <>
          <h1 class="survey-title">User Survey</h1>
          <form class="survey" method="post" action="/survey">
            {list.map((q, i) => (
              <div class="survey-question">
                <h3>{q.body}</h3>
                <input type="hidden" name={`q${i}`} value={q.id} />
                {q.options.length === 0 ? null : (
                  <h5>
                    {q.options.map((o) => (
                      <>
                        <input type="radio" id={`option-${o.id}`} name={`pick${i}`} value={o.id} />
                        <label for={`option-${o.id}`}>{o.body}</label>
                      </>
                    ))}
                  </h5>
                )}
                <textarea
                  name={`comment${i}`}
                  placeholder="Comment"
                  cols={3}
                  rows={3}
                  aria-label="Comment"
                ></textarea>
              </div>
            ))}
            <input type="hidden" name="back" value={back} />
            <div class="survey-save">
              <button class="button button-main big full" type="submit">
                Save
              </button>
            </div>
          </form>
        </>
      );
      return screen(c, kit, "User Survey", body, { bare: true });
    });

    router.post("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "survey.answer"))
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const list = await questions();
      const id = newId();
      await kit.db
        .sql`insert into survey_feedbacks (id, person_id) values (${id}, ${actor.personId})`;
      for (const [i, q] of list.entries()) {
        if (text(form, `q${i}`) !== q.id) continue;
        const pick = text(form, `pick${i}`);
        const option = isId(pick) && q.options.some((o) => o.id === pick) ? pick : null;
        const said = text(form, `comment${i}`).slice(0, 5000);
        const checked = said === "" ? null : await kit.doorIn.takeIn(said, "site");
        const comment = checked !== null && checked.ok ? checked.text : "";
        await kit.db.sql`
          insert into survey_answers (id, feedback_id, question_id, option_id, comment)
          values (${newId()}, ${id}, ${q.id}, ${option}, ${comment})
        `;
      }
      const by = { personId: actor.personId, throughAssistant: false };
      await kit.events.emit("survey.answered", by, null, { feedbackId: id });
      const back = local(text(form, "back")) || "/posts";
      const note = "Thanks for your feedback.";
      const join = back.includes("?") ? "&" : "?";
      return c.redirect(`${back}${join}note=${encodeURIComponent(note)}`, 303);
    });
  },
};
