import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkEmail,
  isEmailAddress,
  isFileKey,
  standInAdapters,
  STAND_IN_WAIT,
  codeText,
  phoneNumber,
  textsFor,
  type EmailMessage,
  type PhoneAlert,
  type Provider,
  type StoredFile,
} from "./offers.ts";

function makeEmail(over: Partial<EmailMessage> = {}): EmailMessage {
  return { to: "a@b.c", subject: "hi", text: "hello", ...over };
}

function makeAlert(over: Partial<PhoneAlert> = {}): PhoneAlert {
  return { personId: "p1", title: "t", body: "b", ...over };
}

test("isEmailAddress accepts good and rejects bad", () => {
  assert.ok(isEmailAddress("a@b.c"));
  assert.ok(!isEmailAddress("a@b"));
  assert.ok(!isEmailAddress("ab.c"));
  assert.ok(!isEmailAddress("a b@c.d"));
  assert.ok(!isEmailAddress("a@b.c\n"));
  assert.ok(!isEmailAddress("a<@b.c>"));
  assert.ok(!isEmailAddress("a,@b.c"));
  assert.ok(!isEmailAddress("a@b.c" + "x".repeat(250)));
});

test("checkEmail throws for bad messages", () => {
  assert.doesNotThrow(() => checkEmail(makeEmail()));
  assert.throws(() => checkEmail(makeEmail({ to: "bad" })));
  assert.throws(() => checkEmail(makeEmail({ subject: "x".repeat(201) })));
  assert.throws(() => checkEmail(makeEmail({ subject: "a\nb" })));
  assert.throws(() => checkEmail(makeEmail({ subject: "" })));
  assert.throws(() => checkEmail(makeEmail({ text: "" })));
});

test("isFileKey accepts good and rejects bad", () => {
  assert.ok(isFileKey("a"));
  assert.ok(isFileKey("a-b_c/d"));
  assert.ok(!isFileKey(""));
  assert.ok(!isFileKey("A"));
  assert.ok(!isFileKey("a//b"));
  assert.ok(!isFileKey("a/../b"));
  assert.ok(!isFileKey("a/"));
  assert.ok(!isFileKey("a@"));
  assert.ok(!isFileKey("a" + "x".repeat(200)));
});

test("email stand-in checks and records", async () => {
  const s = standInAdapters();
  await s.email.send(makeEmail());
  assert.equal(s.record.emails.length, 1);
  assert.equal(s.record.emails[0]?.to, "a@b.c");
  assert.throws(() => s.email.send(makeEmail({ to: "bad" })), /bad email address/);
  assert.equal(s.record.emails.length, 1);
});

test("phone alerts stand-in checks and records", async () => {
  const s = standInAdapters();
  await s.phoneAlerts.send(makeAlert({ link: "x" }));
  assert.equal(s.record.alerts.length, 1);
  assert.equal(s.record.alerts[0]?.link, "x");
  assert.throws(() => s.phoneAlerts.send(makeAlert({ personId: "" })), /personId is empty/);
  assert.throws(() => s.phoneAlerts.send(makeAlert({ title: "" })), /title is empty/);
  assert.throws(() => s.phoneAlerts.send(makeAlert({ body: "" })), /body is empty/);
  assert.equal(s.record.alerts.length, 1);
});

test("outside sign-in startUrl and finish", async () => {
  const s = standInAdapters();
  const url = s.outsideSignIn.startUrl("google", "st ate");
  assert.ok(url.startsWith("/stand-in-sign-in?provider="));
  assert.ok(url.includes("provider=google"));
  assert.ok(url.includes("state=st%20ate"));

  const p: Provider = "google";
  const ok = await s.outsideSignIn.finish(p, "test-abc123");
  assert.notEqual(ok, null);
  assert.deepEqual(ok, {
    provider: "google",
    subject: "google-abc123",
    email: "abc123@example.test",
    name: "abc123",
  });
  const none = await s.outsideSignIn.finish(p, "wrong");
  assert.equal(none, null);
});

test("robot check only passes for exact token", async () => {
  const s = standInAdapters();
  assert.ok(await s.robotCheck.verify("pass", "1.2.3.4"));
  assert.ok(!(await s.robotCheck.verify("Pass", "1.2.3.4")));
  assert.ok(!(await s.robotCheck.verify("passx", "1.2.3.4")));
});

test("file store keeps copies", async () => {
  const s = standInAdapters();
  const file: StoredFile = { bytes: new Uint8Array([1, 2, 3]), type: "text/plain" };
  await s.files.put("a/b", file);
  file.bytes[0] = 9;
  const got = await s.files.get("a/b");
  assert.notEqual(got, null);
  assert.deepEqual([...got!.bytes], [1, 2, 3]);
  got!.bytes[1] = 8;
  const again = await s.files.get("a/b");
  assert.deepEqual([...again!.bytes], [1, 2, 3]);
  assert.equal(await s.files.get("missing"), null);
  await s.files.remove("a/b");
  assert.equal(await s.files.get("a/b"), null);
  assert.throws(() => s.files.put("BAD", file), /bad file key/);
});

test("ai stand-in records and replies", async () => {
  const s = standInAdapters();
  const r = await s.ai.reply({
    system: "sys",
    messages: [
      { role: "user", text: "first" },
      { role: "assistant", text: "second" },
      { role: "user", text: "third" },
    ],
  });
  assert.equal(r.text, "Stand-in reply to: third");
  assert.equal(r.cost, 0);
  assert.equal(s.record.ai.length, 1);
  assert.equal(s.record.ai[0]?.messages[2]?.text, "third");
});

test("ai stand-in says when it got pictures, and the deep model reads words only", async () => {
  const s = standInAdapters();
  const picture = { type: "image/png" as const, bytes: new Uint8Array([137, 80, 78, 71]) };
  const messages = [{ role: "user" as const, text: "what is this", pictures: [picture] }];
  const r = await s.ai.reply({ system: "sys", messages, level: "quick" });
  assert.equal(r.text, "Stand-in reply to: what is this (and 1 picture)");
  assert.equal(s.record.ai[0]?.messages[0]?.pictures?.length, 1);
  const d = await s.ai.reply({ system: "sys", messages, level: "deep" });
  assert.equal(d.text, "Stand-in reply to: what is this");
});

test("each standInAdapters call is fresh", () => {
  const a = standInAdapters();
  const b = standInAdapters();
  assert.notEqual(a.record, b.record);
  assert.notEqual(a.record.emails, b.record.emails);
  assert.notEqual(a.record.alerts, b.record.alerts);
  assert.notEqual(a.record.ai, b.record.ai);
});

test("phone numbers come out in the world-wide form", () => {
  assert.equal(phoneNumber("(503) 555-0142"), "+15035550142");
  assert.equal(phoneNumber("1 503 555 0142"), "+15035550142");
  assert.equal(phoneNumber("+44 20 7946 0958"), "+442079460958");
  assert.equal(phoneNumber("555-0142"), null);
  assert.equal(phoneNumber("+0123456789"), null);
  assert.equal(phoneNumber("call me"), null);
});

test("the code text ends with the line phones fill the code in from", () => {
  assert.equal(
    codeText("123456", "https://l.needpedia.org"),
    "Your Needpedia code is 123456\n\n@l.needpedia.org #123456",
  );
  assert.equal(textsFor("", false, "https://a.example").texts.ready, false);
});

test("the stand-in texting service checks the code it sent", async () => {
  const s = textsFor("", true, "http://localhost:4000");
  assert.ok(await s.texts.start("+15035550142"));
  const code = /#(\d{6})$/.exec(s.sent[0]?.text ?? "")?.[1] ?? "";
  assert.equal(await s.texts.check("+15035550142", "000000" === code ? "111111" : "000000"), false);
  assert.equal(await s.texts.check("+15035550142", code), true);
  assert.equal(await s.texts.check("+15035550142", code), false);
});

test("ai stand-in waits when asked, and a stop cuts it off", async () => {
  const s = standInAdapters();
  const stop = new AbortController();
  const asked = s.ai.reply({
    system: "sys",
    messages: [{ role: "user", text: `please wait ${STAND_IN_WAIT}` }],
    stop: stop.signal,
  });
  stop.abort();
  await assert.rejects(asked, /stopped/);
});
