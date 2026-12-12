// Room 22: Email wording. The wording of the emails the site sends. The admin Email Templates
// page lists these; other rooms call the functions here rather than reading this table.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { newId } from "../../core/ids/offers.ts";
import { Page } from "../../theme/offers.tsx";

// One email template, as the old admin Email Templates page showed it.
export type EmailTemplate = {
  id: string;
  name: string;
  subject: string;
  body: string;
  at: Date;
};

// Every email template, newest first.
export async function emailTemplates(db: Database): Promise<EmailTemplate[]> {
  const rows = await db.sql<
    { id: string; name: string; subject: string; body: string; at: Date }[]
  >`select id, name, subject, body, at from email_wording_templates order by at desc, id`;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    subject: r.subject,
    body: r.body,
    at: r.at,
  }));
}

// One email template by its id.
export async function emailTemplate(db: Database, id: string): Promise<EmailTemplate | null> {
  const rows = await db.sql<
    { id: string; name: string; subject: string; body: string; at: Date }[]
  >`select id, name, subject, body, at from email_wording_templates where id = ${id}`;
  const r = rows[0];
  if (r === undefined) return null;
  return { id: r.id, name: r.name, subject: r.subject, body: r.body, at: r.at };
}

// Makes a new email template and gives back its id.
export async function addEmailTemplate(
  db: Database,
  values: { name: string; subject: string; body: string },
): Promise<string> {
  const id = newId();
  await db.sql`
    insert into email_wording_templates (id, name, subject, body)
    values (${id}, ${values.name}, ${values.subject}, ${values.body})
  `;
  return id;
}

// Changes an email template. Gives back false when there is no such row.
export async function saveEmailTemplate(
  db: Database,
  id: string,
  values: { name: string; subject: string; body: string },
): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    update email_wording_templates
    set name = ${values.name}, subject = ${values.subject}, body = ${values.body}
    where id = ${id}
    returning id
  `;
  return rows.length > 0;
}

// Removes an email template. Gives back false when there is no such row.
export async function removeEmailTemplate(db: Database, id: string): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    delete from email_wording_templates where id = ${id} returning id
  `;
  return rows.length > 0;
}

export const room: Room = {
  key: "email-wording",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Email wording" lang="en" look={kit.look}>
            <h1>Email wording</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
