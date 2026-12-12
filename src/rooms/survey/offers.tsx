// Room 18: Feedback survey. The old site's User Survey (feedbacks/new): every question with its
// answers to pick from and a comment box, then Save. Signed-in people only, as on the old site.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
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

// The admin Answers list reads this room's answers: each answer with who gave it, the question
// it answered and what they said. The old admin page listed Answer rows (user, body); here the
// closest record is a survey answer, so the question's words stand in for the old body.
export type AdminAnswer = {
  id: string;
  personId: string;
  question: string;
  body: string;
  at: Date;
};

export async function adminAnswers(db: Database): Promise<AdminAnswer[]> {
  const rows = await db.sql<
    { id: string; person_id: string; question: string; comment: string; at: Date }[]
  >`
    select a.id, f.person_id, q.body as question, a.comment,
           a.created_at as at
    from survey_answers a
    join survey_feedbacks f on f.id = a.feedback_id
    join survey_questions q on q.id = a.question_id
    order by a.created_at, a.id
  `;
  return rows.map((r) => ({
    id: r.id,
    personId: r.person_id,
    question: r.question,
    body: r.comment,
    at: r.at,
  }));
}

// One answer, for the admin Answers show page: the same fields as the list, looked up by id.
export async function adminAnswer(db: Database, id: string): Promise<AdminAnswer | null> {
  const rows = await db.sql<
    { id: string; person_id: string; question: string; comment: string; at: Date }[]
  >`
    select a.id, f.person_id, q.body as question, a.comment,
           a.created_at as at
    from survey_answers a
    join survey_feedbacks f on f.id = a.feedback_id
    join survey_questions q on q.id = a.question_id
    where a.id = ${id}
  `;
  const r = rows[0];
  if (r === undefined) return null;
  return { id: r.id, personId: r.person_id, question: r.question, body: r.comment, at: r.at };
}

// Bulk Delete and Delete All Answers on the old admin page remove the chosen answers.
export async function deleteAnswers(db: Database, ids: string[]): Promise<number> {
  let gone = 0;
  for (const id of ids) {
    const rows = await db.sql<{ id: string }[]>`
      delete from survey_answers where id = ${id} returning id
    `;
    gone += rows.length;
  }
  return gone;
}

export async function deleteAllAnswers(db: Database): Promise<number> {
  const rows = await db.sql<{ id: string }[]>`delete from survey_answers returning id`;
  return rows.length;
}

// One feedback with everything it holds, for the admin Feedback list: who sent it, when, and
// each answer's question, chosen answer and comment, as the old admin page showed them.
export type AdminFeedback = {
  id: string;
  personId: string;
  at: Date;
  answers: { question: string; answer: string; comment: string }[];
};

export async function feedbacksForAdmin(db: Database): Promise<AdminFeedback[]> {
  const rows = await db.sql<{ id: string; person_id: string; created_at: Date }[]>`
    select id, person_id, created_at from survey_feedbacks order by created_at desc, id
  `;
  const answers = await db.sql<
    { feedback_id: string; question: string; answer: string | null; comment: string }[]
  >`
    select a.feedback_id, q.body as question, o.body as answer, a.comment
    from survey_answers a
    join survey_questions q on q.id = a.question_id
    left join survey_options o on o.id = a.option_id
    order by a.created_at, a.id
  `;
  return rows.map((r) => ({
    id: r.id,
    personId: r.person_id,
    at: r.created_at,
    answers: answers
      .filter((a) => a.feedback_id === r.id)
      .map((a) => ({ question: a.question, answer: a.answer ?? "", comment: a.comment })),
  }));
}

// Removes one feedback and everything it holds, as the old admin Destroy did.
export async function dropFeedback(db: Database, id: string): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    delete from survey_feedbacks where id = ${id} returning id
  `;
  return rows.length > 0;
}

// One survey question with what the master admin Questions list shows: its body and when it
// was written, as the old dashboards/question page showed.
export type AdminQuestion = {
  id: string;
  body: string;
  at: Date;
};

// Every survey question, newest first, for the master admin Questions list.
export async function questionsForAdmin(db: Database): Promise<AdminQuestion[]> {
  const rows = await db.sql<{ id: string; body: string; created_at: Date }[]>`
    select id, body, created_at from survey_questions order by created_at desc, id
  `;
  return rows.map((r) => ({ id: r.id, body: r.body, at: r.created_at }));
}

// Removes one survey question and everything under it, as the old master admin Destroy did.
export async function dropQuestion(db: Database, id: string): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    delete from survey_questions where id = ${id} returning id
  `;
  return rows.length > 0;
}

// Every questionnaire, newest first, for the master admin Questionnaires list. At most 100000.
export async function questionnaires(db: Database): Promise<AdminQuestionnaire[]> {
  const rows = await db.sql<
    { id: string; name: string; description: string; created_at: Date; updated_at: Date }[]
  >`
    select id, name, description, created_at, updated_at
    from survey_questionnaires order by created_at desc, id limit 100000
  `;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    at: r.created_at,
    updatedAt: r.updated_at,
  }));
}
