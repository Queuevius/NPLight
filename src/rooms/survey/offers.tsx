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
