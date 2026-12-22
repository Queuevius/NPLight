# The old site and NP Light, both ways

The old Needpedia (o.needpedia.org, Rails, on the old server) and NP Light (needpedia.org) are
two Needpedia instances. Tony (LNP52) on the old site's future: "It's intended to be the server
for people who hate AI, it's made by humans and just has a little bit, an AI assistant and some
translation services." On who edits what: "Ideally they'll be edited by users who are on that
instance. NP instance just have to share content and users for the most part."

Tony (LNP51): "Social media post URLs don't need to line up with O.needpedia instance's, but the
wiki posts do."

## What runs where

- On the old server, each minute (root's schedule): np-old-bridge sends the old site's new and
  changed public posts and comments to NP Light (POST /bridge/old-site). NP Light shows them as
  the old site's posts, with the old numbers (needpedia.org/posts/686).
- On the old server, each minute (/etc/cron.d/np-old-bridge-back): np-old-bridge-back asks NP
  Light (GET /bridge/own-wiki, header x-bridge-key) for NP Light's own wiki posts (Subjects,
  Problems, Ideas, Layers) changed since its last ask, and keeps each as an old-site post with
  editing turned off, its address on NP Light in federated_url. Social posts don't go.
- On the old site, posts_controller's set_post also finds a post by that address, so
  o.needpedia.org/posts/l2 opens NP Light's post l2 there.
- On NP Light, a post from another instance has a "See on Needpedia Original" button (another
  instance: its address) for everyone, where Edit was, and editing it here is refused, so no
  edit is lost when that instance's next change arrives. Tony (LNP52): "Should say "See on
  Needpedia Original", for all this NP instance knows that post on Needpedia original could
  belong to anyone." and "I want most people to see they can view the post on its host server."
  A layer made here on such a post is still edited here.
- On the old site, a post kept from NP Light has its own old-site number too (l2 is 687 there):
  links inside the old site use that number, and /posts/l2 opens the same post.
- Comments (LNP53), both ways. np-old-bridge-back also asks NP Light (GET /bridge/own-comments)
  for comments made on NP Light on the posts the old site keeps (its own posts and NP Light's
  wiki posts) and keeps each as an old-site comment, under the right comment when it is a
  reply; an edit there changes it, a delete there marks it deleted (status 1). The table
  np_bridge_comments on the old site links each one to its NP Light ID. np-old-bridge sends the
  old site's comments on NP Light's posts too, with the post's NP Light address (post_url), and
  the NP Light ID of the comment answered (parent_lnp).
- Each side leaves out what came from the other (np-old-bridge skips federated posts and the
  comments in np_bridge_comments; NP Light's own-wiki lists only posts whose home is NP Light,
  and own-comments only comments made there: posts_comments.from_far is null), so nothing
  loops. np-old-bridge-back also skips any comment whose NP Light ID is one the bridge gave an
  old-site comment (the same hash as oldSiteId), so even a comment missed by the mark is never
  kept twice.
- Comments in a group's space, held by a group's mod aid, or on posts no longer shown never
  go; one that becomes so is marked deleted there. Neither side's notices or emails fire for
  comments the programs keep (they write to the database directly).
- People: a writer with an old-site account (the same uuid) shows under it on both sites. A
  writer only on NP Light gets a stand-in on the old site that can't sign in
  (lnp-ID@users.needpedia.org.invalid).

## Fixed in LNP52

- np-old-bridge never ran from its schedule (since 14 Dec 2026): the schedule's short PATH has
  no /sbin, so runuser was not found. It now names /sbin/runuser.
- Tony's edits made on NP Light to old-site posts 685 and 686 were sent home once with
  `np-old-bridge-back --send-home 685 686` (the old words stay in the old site's history).

## Fixed and added in LNP53

- Comments cross both ways (above). Tony's comments made on NP Light on old-site posts before
  LNP53 went to the old site on the first run.
- A comment deleted on the old site (status 1, not only marked inappropriate) is now gone from
  NP Light too; before, it stayed. The first run after LNP53 sent every old-site comment again
  (its mark was reset) so the ones deleted earlier went too.

## Added in LNP53b

- Changes cross within seconds both ways: np-old-bridge-live (above) holds a line open to NP
  Light (GET /bridge/wait), which answers the moment a post or comment changes there, and
  watches the old site's database every 2 seconds. The once-a-minute runs stay on as backup.

## Added in LNP54

- People here hear of comments made on the old site: the writer of the NP Light post, the writer
  of the NP Light comment it answers, and everyone here tracking the post. A comment older than
  a day tells nobody, so a first copy of everything stays quiet.
- A captain (master admin) can turn the old site off and on, on the Servers page (/network).
  While off, every /bridge address answers 503 and the programs on the old server keep their
  place, so what was missed crosses when it is on again.

## Added in LNP54b

- People on the old site hear of comments made on NP Light: the writer of an old-site post, and
  for a reply, everyone on the old site in that thread, with the same notices the old site gives
  for its own comments (its notifications table). No emails, and nothing for a comment older than
  a day. A writer of an NP Light post is told on NP Light only.

## Not done yet

- A comment the old site keeps from NP Light and then hides (an admin marks it inappropriate)
  stays on NP Light: a comment is changed only on the instance it was made on.
- The set_post line lives in the old server's current release: the next deploy of the old
  site's code (Queuevius/Needpedia) needs it too.
- Post numbers agreed across instances, and leaving a network: see post-numbers.md.

## np-old-bridge (/usr/local/bin/np-old-bridge)

```python
#!/usr/bin/env python3
# The bridge program on the old Needpedia server (o.needpedia.org). Each minute it reads the
# old site's public posts and comments that are new or changed since its last report (it only
# reads; it changes nothing on the old site) and sends them to NP Light, which shows them as
# the old site's posts and shares them with the fediverse. Private posts send only their
# number and "private" (no words); group posts, messages, emails and passwords are never read.
# Posts that came from NP Light (federated) are not sent back (LNP52); comments on them are,
# with the post's NP Light address, unless they came from NP Light (LNP53).
# Installed by lnp23bridge.sh. Key: /etc/np-old-bridge.key. Marks: /var/lib/np-old-bridge/.
import fcntl, json, os, subprocess, sys, urllib.request

URL = "https://needpedia.org/bridge/old-site"
DIR = "/var/lib/np-old-bridge"
BATCH = 200
os.makedirs(DIR, exist_ok=True)
lock = open(os.path.join(DIR, "lock"), "w")
try:
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
except OSError:
    sys.exit(0)
KEY = open("/etc/np-old-bridge.key").read().strip()

STAMP = "'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"'"
PERSON = """json_build_object('id', u.id, 'uuid', u.uuid, 'name',
  coalesce(nullif(trim(coalesce(u.first_name,'') || ' ' || coalesce(u.last_name,'')), ''),
           'Needpedia person ' || u.id))"""
POSTS = f"""
select coalesce(json_agg(t order by t.changed), '[]'), max(t.changed) from (
  select p.id, p.post_type,
    case when hidden then null else p.title end as title,
    case when hidden then null else r.body end as html,
    p.subject_id, p.problem_id, p.post_id, hidden as private,
    to_char(p.deleted_at, {STAMP}) as deleted_at,
    to_char(p.created_at, {STAMP}) as created_at,
    to_char(greatest(p.updated_at, coalesce(p.deleted_at, p.updated_at)), {STAMP}) as updated_at,
    to_char(greatest(p.updated_at, coalesce(p.deleted_at, p.updated_at)), 'YYYY-MM-DD HH24:MI:SS.US') as changed,
    {PERSON} as "user"
  from (select *, coalesce(private, false) as hidden from posts where group_id is null and not coalesce(federated, false)) p
  join users u on u.id = p.user_id
  left join action_text_rich_texts r on r.record_type = 'Post' and r.record_id = p.id and r.name = 'content'
  where greatest(p.updated_at, coalesce(p.deleted_at, p.updated_at)) > '%MARK%'::timestamp
  order by greatest(p.updated_at, coalesce(p.deleted_at, p.updated_at)) limit {BATCH}
) t"""
# Comments on NP Light's posts kept here go too, with that post's NP Light address (LNP53);
# comments that came from NP Light (np_bridge_comments) never go back. A comment deleted here
# (status 1) or marked inappropriate goes as gone.
COMMENTS = f"""
select coalesce(json_agg(t order by t.changed), '[]'), max(t.changed) from (
  select c.id, c.commentable_id as post_id, c.parent_id, c.body,
    case when coalesce(p.federated, false) then p.federated_url end as post_url,
    b.lnp_id as parent_lnp,
    to_char(c.created_at, {STAMP}) as created_at,
    (coalesce(c.inappropriate, false) or coalesce(c.status, 0) = 1) as gone,
    to_char(c.updated_at, 'YYYY-MM-DD HH24:MI:SS.US') as changed,
    {PERSON} as "user"
  from comments c join users u on u.id = c.user_id join posts p on p.id = c.commentable_id
  left join np_bridge_comments b on b.comment_id = c.parent_id
  where c.commentable_type = 'Post' and c.group_id is null and p.group_id is null
    and not coalesce(p.private, false) and c.updated_at > '%MARK%'::timestamp
    and not exists (select 1 from np_bridge_comments m where m.comment_id = c.id)
  order by c.updated_at limit {BATCH}
) t"""


def mark(name):
    try:
        return open(os.path.join(DIR, name)).read().strip() or "1970-01-01 00:00:00"
    except OSError:
        return "1970-01-01 00:00:00"


def ask(sql, since):
    out = subprocess.run(
        ["/sbin/runuser", "-u", "postgres", "--", "psql", "needpedia_production", "-AtX", "-F", "\t",
         "-c", sql.replace("%MARK%", since.replace("'", ""))],
        capture_output=True, text=True, check=True).stdout.strip()
    rows, _, upto = out.partition("\t")
    return json.loads(rows or "[]"), upto.strip()


def send(posts, comments):
    body = json.dumps({"key": KEY, "posts": posts, "comments": comments}).encode()
    r = urllib.request.Request(URL, data=body, method="POST",
                               headers={"content-type": "application/json",
                                        "user-agent": "np-old-bridge"})
    return json.load(urllib.request.urlopen(r, timeout=60))


# The table linking NP Light's comments kept here to their IDs there (LNP53), made once.
subprocess.run(["/sbin/runuser", "-u", "postgres", "--", "psql", "needpedia_production", "-qAtX",
                "-c", "create table if not exists np_bridge_comments (lnp_id text primary key, "
                "comment_id bigint not null unique)"], capture_output=True, check=True)
total = {"new": 0, "changed": 0, "comments": 0, "shared": 0}
for _ in range(5):
    posts, p_upto = ask(POSTS, mark("posts-mark"))
    comments, c_upto = ask(COMMENTS, mark("comments-mark"))
    if not posts and not comments:
        break
    for c in comments:
        c["gone"] = bool(c.get("gone"))
    res = send(posts, comments)
    if not res.get("ok"):
        print("NP Light said no:", res)
        sys.exit(1)
    for k in total:
        total[k] += int(res.get(k, 0))
    if p_upto:
        open(os.path.join(DIR, "posts-mark"), "w").write(p_upto)
    if c_upto:
        open(os.path.join(DIR, "comments-mark"), "w").write(c_upto)
    if len(posts) < BATCH and len(comments) < BATCH:
        break
print("bridge: %(new)d new, %(changed)d changed posts, %(comments)d comments, shared with %(shared)d servers" % total)
```

## np-old-bridge-back (/usr/local/bin/np-old-bridge-back)

```python
#!/usr/bin/env python3
# The old site's return trip (LNP52), the second program on the old Needpedia server. Each
# minute it asks NP Light (needpedia.org), with the bridge's key, for NP Light's own wiki posts
# (Subjects, Problems, Ideas, Layers) changed since its last ask, and keeps each on the old site
# as a post with editing turned off (it is edited on NP Light), linked to its NP Light address,
# so o.needpedia.org/posts/l2 opens it. The writer is their own old account when they have one
# (the same uuid), otherwise a stand-in account that cannot sign in. A post no longer shown on
# NP Light is hidden here. Social posts never come. Then (LNP53) comments made on NP Light on
# those posts and on the old site's own posts: each kept here as a comment (np_bridge_comments
# links it to its NP Light ID), changed when it changes there, deleted when it is deleted there.
# Comments that came from here are never kept twice.
# A new comment tells people here as the old site's own do (LNP54b): the post's writer when the
# post was made here, and for a reply, the people here in that thread. Nothing older than a day.
#   np-old-bridge-back                     the each-minute run
#   np-old-bridge-back --send-home 685 686 once: NP Light's words for those old-site posts become
#                                          their newest version here (the old ones stay in history)
# Installed by lnp52-old-site.sh. Key: /etc/np-old-bridge.key. Marks: /var/lib/np-old-bridge/.
import fcntl, hashlib, json, os, re, secrets, subprocess, sys, urllib.parse, urllib.request

NP = "https://needpedia.org"
OLD = "https://o.needpedia.org"
DIR = "/var/lib/np-old-bridge"
RUNUSER = "/sbin/runuser"
ORDER = {"subject": 0, "problem": 1, "idea": 2, "layer": 3}
os.makedirs(DIR, exist_ok=True)
lock = open(os.path.join(DIR, "back-lock"), "w")
try:
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
except OSError:
    sys.exit(0)
KEY = open("/etc/np-old-bridge.key").read().strip()


def get(path):
    r = urllib.request.Request(NP + path, headers={"x-bridge-key": KEY,
                                                   "user-agent": "np-old-bridge-back"})
    return json.load(urllib.request.urlopen(r, timeout=60))


def run_sql(text):
    out = subprocess.run([RUNUSER, "-u", "postgres", "--", "psql", "needpedia_production",
                          "-AtX", "-v", "ON_ERROR_STOP=1"],
                         input=text, capture_output=True, text=True)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip()[:300])
    return out.stdout.strip()


def lit(v):
    # A text value for SQL, dollar-quoted with a tag the text can't hold.
    if v is None:
        return "null"
    v = str(v)
    tag = "q" + secrets.token_hex(6)
    while ("$" + tag + "$") in v:
        tag = "q" + secrets.token_hex(6)
    return "$" + tag + "$" + v + "$" + tag + "$"


UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def person_sql(owner):
    # Sets v_user: the writer's own old account (same uuid), else a stand-in found by email.
    uuid = str(owner.get("uuid") or "")
    email = "lnp-" + re.sub(r"[^0-9a-z]", "", str(owner.get("id", "")).lower()) + \
        "@users.needpedia.org.invalid"
    s = ""
    if UUID.match(uuid):
        s += "select id into v_user from users where uuid = %s::uuid;\n" % lit(uuid)
    s += """if v_user is null then select id into v_user from users where email = %s; end if;
if v_user is null then
  insert into users (email, first_name, last_name, encrypted_password, created_at, updated_at)
  values (%s, %s, '', '', now(), now()) returning id into v_user;
end if;
""" % (lit(email), lit(email), lit(str(owner.get("name") or "Needpedia person")[:60]))
    return s


def parent_sql(p):
    n = p.get("parentNumber")
    if not n:
        return "v_parent := null;\n"
    if p.get("parentHome") == OLD and str(n).isdigit():
        return "v_parent := %d;\n" % int(n)
    return "select id into v_parent from posts where federated_url = %s;\n" % lit(NP + "/posts/" + n)


def keep(p):
    t = p["type"]
    if t not in ORDER:
        return
    url = NP + "/posts/" + p["number"]
    shown = "true" if p.get("shown") else "false"
    name = str(p.get("owner", {}).get("name") or "")
    run_sql("""do $do$
declare v_user bigint; v_parent bigint; v_ptype text; v_id bigint;
begin
%s%s
select post_type into v_ptype from posts where id = v_parent;
select id into v_id from posts where federated_url = %s;
if v_id is null then
  if not %s then return; end if;
  insert into posts (post_type, user_id, title, created_at, updated_at, editing_disabled,
    federated, federated_url, federated_author)
  values (%s, v_user, %s, %s::timestamptz, now(), true, true, %s, %s) returning id into v_id;
  insert into action_text_rich_texts (name, body, record_type, record_id, created_at, updated_at)
  values ('content', %s, 'Post', v_id, now(), now());
elsif %s then
  update posts set post_type = %s, user_id = v_user, title = %s, updated_at = now(),
    deleted_at = null, editing_disabled = true, federated_author = %s where id = v_id;
  update action_text_rich_texts set body = %s, updated_at = now()
  where record_type = 'Post' and record_id = v_id and name = 'content';
else
  update posts set deleted_at = coalesce(deleted_at, now()), updated_at = now() where id = v_id;
  return;
end if;
update posts set
  subject_id = case when %s = 'problem' or (%s = 'idea' and coalesce(v_ptype, '') <> 'problem')
    then v_parent end,
  problem_id = case when %s = 'idea' and v_ptype = 'problem' then v_parent end,
  post_id = case when %s = 'layer' then v_parent end
where id = v_id;
end $do$;""" % (person_sql(p.get("owner", {})), parent_sql(p), lit(url), shown, lit(t),
                lit(p["title"]), lit(p["createdAt"]), lit(url), lit(name), lit(p["html"]),
                shown, lit(t), lit(p["title"]), lit(name), lit(p["html"]),
                lit(t), lit(t), lit(t), lit(t)))


def send_home(number):
    w = get("/bridge/post-words?number=" + urllib.parse.quote(number))
    if not w.get("ok") or not number.isdigit():
        print("not sent home:", number, w.get("problem", ""))
        return
    editor = w.get("editor") or {}
    uuid = str(editor.get("uuid") or "")
    who = "select id into v_user from users where uuid = %s::uuid;" % lit(uuid) \
        if UUID.match(uuid) else ""
    run_sql("""do $do$
declare v_user bigint;
begin
%s
update action_text_rich_texts set body = %s, updated_at = now()
where record_type = 'Post' and record_id = %d and name = 'content';
update posts set title = %s, updated_at = now() where id = %d;
update post_versions set active = false where post_id = %d and active;
insert into post_versions (post_id, content, modification_date, user_id, active, created_at,
  updated_at) values (%d, %s, now(), v_user, true, now(), now());
end $do$;""" % (who, lit(w["html"]), int(number), lit(w["title"]), int(number), int(number),
                int(number), lit(w["html"])))
    print("sent home: post", number, "(" + w["title"] + ")")


ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz"


def bridge_id(kind, n):
    # The ID NP Light gives an old-site record (its oldSiteId): the same hash, the same letters.
    h = hashlib.sha256(("needpedia-old:%s:%s" % (kind, n)).encode()).digest()
    return "".join(ALPHABET[b & 31] for b in h[:26])


def our_comments():
    # NP Light IDs of the comments made here, so one sent here earlier is never kept twice.
    ids = run_sql("select id from comments").split()
    return {bridge_id("comment", i): int(i) for i in ids if i.isdigit()}


def keep_comment(k, ours):
    if k["id"] in ours:
        return False
    number = str(k.get("postNumber") or "")
    if k.get("postHome") == OLD:
        if not number.isdigit():
            return False
        post = "v_post := %d;" % int(number)
    else:
        post = "select id into v_post from posts where federated_url = %s;" % lit(NP + "/posts/" + number)
    pid = k.get("parentId")
    if pid and pid in ours:
        parent = "v_parent := %d;" % ours[pid]
    elif pid:
        parent = "select comment_id into v_parent from np_bridge_comments where lnp_id = %s;" % lit(pid)
    else:
        parent = "v_parent := null;"
    shown = "true" if k.get("shown") else "false"
    run_sql("""do $do$
declare v_user bigint; v_post bigint; v_parent bigint; v_id bigint;
  v_made timestamptz := %s::timestamptz;
begin
%s
if v_post is null or not exists (select 1 from posts where id = v_post) then return; end if;
%s
select comment_id into v_id from np_bridge_comments where lnp_id = %s;
if v_id is null then
  if not %s then return; end if;
%s
  insert into comments (user_id, commentable_id, commentable_type, body, parent_id, status,
    inappropriate, created_at, updated_at)
  values (v_user, v_post, 'Post', %s, v_parent, 0, false, %s::timestamptz, now())
  returning id into v_id;
  insert into np_bridge_comments (lnp_id, comment_id) values (%s, v_id);
  if v_made > now() - interval '1 day' then
    insert into notifications (recipient_id, actor_id, action, notifiable_type, notifiable_id,
      post_id, created_at, updated_at)
    select distinct who, v_user, case when v_parent is null then 'comment_created'
      else 'comment_replied' end, 'User', v_user, v_post::int, now(), now()
    from (select p.user_id as who from posts p
        where p.id = v_post and not coalesce(p.federated, false)
      union select c.user_id from comments c
        where v_parent is not null and (c.id = v_parent or c.parent_id = v_parent)
          and coalesce(c.status, 0) = 0
          and not exists (select 1 from np_bridge_comments m where m.comment_id = c.id)) t
    where who <> v_user;
  end if;
elsif %s then
  update comments set body = %s, status = 0, updated_at = now() where id = v_id;
else
  update comments set status = 1, updated_at = now() where id = v_id;
end if;
end $do$;""" % (lit(k["createdAt"]), post, parent, lit(k["id"]), shown,
                person_sql(k.get("person", {})), lit(k.get("text", "")),
                lit(k["createdAt"]), lit(k["id"]), shown,
                lit(k.get("text", ""))))
    return True


def comments_back():
    run_sql("create table if not exists np_bridge_comments (lnp_id text primary key, "
            "comment_id bigint not null unique)")
    mark_file = os.path.join(DIR, "back-comments-mark")
    try:
        since = open(mark_file).read().strip()
    except OSError:
        since = ""
    kept = failed = 0
    ours = None
    for _ in range(5):
        res = get("/bridge/own-comments?since=" + urllib.parse.quote(since))
        got = res.get("comments", [])
        if not got:
            break
        if ours is None:
            ours = our_comments()
        for k in got:
            try:
                if keep_comment(k, ours):
                    kept += 1
            except Exception as e:
                failed += 1
                print("comment", k.get("id"), "not kept:", e)
        since = max(k["updatedAt"] for k in got)
        open(mark_file, "w").write(since)
        if len(got) < 500:
            break
    return kept, failed


if sys.argv[1:2] == ["--send-home"]:
    for n in sys.argv[2:]:
        send_home(n)
    sys.exit(0)

mark_file = os.path.join(DIR, "back-mark")
try:
    since = open(mark_file).read().strip()
except OSError:
    since = ""
kept = failed = 0
for _ in range(5):
    res = get("/bridge/own-wiki?since=" + urllib.parse.quote(since))
    posts = res.get("posts", [])
    if not posts:
        break
    for p in sorted(posts, key=lambda x: ORDER.get(x.get("type"), 4)):
        try:
            keep(p)
            kept += 1
        except Exception as e:
            failed += 1
            print("post", p.get("number"), "not kept:", e)
    since = max(p["updatedAt"] for p in posts)
    open(mark_file, "w").write(since)
    if len(posts) < 500:
        break
c_kept, c_failed = comments_back()
print("bridge back: %d posts kept, %d not; %d comments kept, %d not" % (kept, failed, c_kept,
                                                                        c_failed))
```

## np-old-bridge-live (/usr/local/bin/np-old-bridge-live)

Runs all the time (LNP53b) as the service np-old-bridge-live, so changes cross within seconds
instead of within a minute. The once-a-minute runs stay on as the backup.

```python
#!/usr/bin/env python3
# The old server's always-running program (LNP53b). Two jobs, each in its own thread:
# - It holds a line open to NP Light (GET /bridge/wait, header x-bridge-key). NP Light answers
#   the moment a post or comment changes there; this then runs np-old-bridge-back, so the
#   change is on the old site within seconds. With no change, the line is answered after 45
#   seconds and opened again.
# - It keeps one database connection (psql) open and asks every 2 seconds for a short summary
#   of the old site's posts and comments (latest change times and counts). When the summary
#   changes, it runs np-old-bridge, so the change is on NP Light within seconds.
# The once-a-minute runs (/etc/cron.d) stay on: when one of them is already running, the run
# here is skipped by its lock, and the next minute's run picks up what was missed.
# Memory: about 15 MB for this program and its psql. Installed by lnp53b-old-site.sh with the
# service file /etc/systemd/system/np-old-bridge-live.service.
import json, subprocess, threading, time, urllib.parse, urllib.request

NP = "https://needpedia.org"
KEY = open("/etc/np-old-bridge.key").read().strip()
SUMMARY = ("select concat_ws(' ', (select max(updated_at) from posts), "
           "(select max(updated_at) from comments), (select count(*) from comments), "
           "(select max(updated_at) from action_text_rich_texts where record_type = 'Post'));")


def run(program):
    try:
        subprocess.run(["/usr/local/bin/" + program], capture_output=True, timeout=600)
    except Exception as e:
        print(program, "failed:", e, flush=True)


def watch_np_light():
    count = ""
    while True:
        try:
            r = urllib.request.Request(NP + "/bridge/wait?count=" + urllib.parse.quote(count),
                                       headers={"x-bridge-key": KEY,
                                                "user-agent": "np-old-bridge-live"})
            with urllib.request.urlopen(r, timeout=75) as answer:
                res = json.load(answer)
            count = str(res.get("count", ""))
            if res.get("changed"):
                run("np-old-bridge-back")
        except Exception as e:
            print("NP Light line:", e, flush=True)
            time.sleep(15)


def watch_old_site():
    while True:
        db = subprocess.Popen(["/sbin/runuser", "-u", "postgres", "--", "psql",
                               "needpedia_production", "-qAtX"],
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        last = None
        try:
            while True:
                db.stdin.write(SUMMARY + "\n\\echo __end__\n")
                db.stdin.flush()
                lines = []
                while True:
                    line = db.stdout.readline()
                    if line == "":
                        raise RuntimeError("psql stopped")
                    if line.strip() == "__end__":
                        break
                    lines.append(line.strip())
                now = " ".join(lines)
                if last is not None and now != last:
                    run("np-old-bridge")
                last = now
                time.sleep(2)
        except Exception as e:
            print("old site watch:", e, flush=True)
            db.kill()
            time.sleep(15)


threading.Thread(target=watch_np_light, daemon=True).start()
watch_old_site()
```

The service file (/etc/systemd/system/np-old-bridge-live.service):

```ini
[Unit]
Description=Needpedia old-site bridge, within seconds (LNP53b)
After=network-online.target postgresql.service

[Service]
ExecStart=/usr/local/bin/np-old-bridge-live
Restart=always
RestartSec=15
MemoryMax=120M

[Install]
WantedBy=multi-user.target
```

## The old site's set_post (app/controllers/posts_controller.rb)

```ruby
  def set_post
    @post = Post.includes(:related_contents, :objectives).find_by_id(params[:id])
    # LNP52: an NP Light post kept here opens at its NP Light number (o.needpedia.org/posts/l2).
    @post ||= Post.find_by(federated_url: "https://needpedia.org/posts/#{params[:id]}") if params[:id].to_s.match?(/\A[a-z]+\d+\z/)
  end
```
