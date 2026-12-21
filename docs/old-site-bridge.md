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
- Each side leaves out what came from the other (np-old-bridge skips federated posts and their
  comments; NP Light's own-wiki lists only posts whose home is NP Light), so nothing loops.
- People: a writer with an old-site account (the same uuid) shows under it on both sites. A
  writer only on NP Light gets a stand-in on the old site that can't sign in
  (lnp-ID@users.needpedia.org.invalid).

## Fixed in LNP52

- np-old-bridge never ran from its schedule (since 14 Dec 2026): the schedule's short PATH has
  no /sbin, so runuser was not found. It now names /sbin/runuser.
- Tony's edits made on NP Light to old-site posts 685 and 686 were sent home once with
  `np-old-bridge-back --send-home 685 686` (the old words stay in the old site's history).

## Not done yet

- Comments made on NP Light on old-site posts, and comments on the old site on NP Light's
  posts, stay where they were made.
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
# Posts that came from NP Light (federated) and their comments are not sent back (LNP52).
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
COMMENTS = f"""
select coalesce(json_agg(t order by t.changed), '[]'), max(t.changed) from (
  select c.id, c.commentable_id as post_id, c.parent_id, c.body,
    to_char(c.created_at, {STAMP}) as created_at,
    coalesce(c.inappropriate, false) as gone,
    to_char(c.updated_at, 'YYYY-MM-DD HH24:MI:SS.US') as changed,
    {PERSON} as "user"
  from comments c join users u on u.id = c.user_id join posts p on p.id = c.commentable_id
  where c.commentable_type = 'Post' and c.group_id is null and p.group_id is null
    and not coalesce(p.private, false) and not coalesce(p.federated, false) and c.updated_at > '%MARK%'::timestamp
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
# NP Light is hidden here. Social posts never come.
#   np-old-bridge-back                     the each-minute run
#   np-old-bridge-back --send-home 685 686 once: NP Light's words for those old-site posts become
#                                          their newest version here (the old ones stay in history)
# Installed by lnp52-old-site.sh. Key: /etc/np-old-bridge.key. Marks: /var/lib/np-old-bridge/.
import fcntl, json, os, re, secrets, subprocess, sys, urllib.parse, urllib.request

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
print("bridge back: %d posts kept, %d not" % (kept, failed))
```

## The old site's set_post (app/controllers/posts_controller.rb)

```ruby
  def set_post
    @post = Post.includes(:related_contents, :objectives).find_by_id(params[:id])
    # LNP52: an NP Light post kept here opens at its NP Light number (o.needpedia.org/posts/l2).
    @post ||= Post.find_by(federated_url: "https://needpedia.org/posts/#{params[:id]}") if params[:id].to_s.match?(/\A[a-z]+\d+\z/)
  end
```
