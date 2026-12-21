# The night program (social media posting from your own computer)

A program for the computer of whoever runs an NP Light copy. When that person has been away
from the computer for 20 minutes or more, it posts the posts waiting for Facebook and LinkedIn
in its own Chrome window, at a human pace, then tells NP Light what happened. A post ticked for
Facebook also goes to a Facebook group (set in places.json). Pictures (up to 4) go too.

Why on your own computer: Facebook and LinkedIn give no posting keys to small pages, so the
program signs in once as you, in its own Chrome profile, and clicks the same buttons you would.

What the server side gives it is in docs/post-form.md (Also post to): GET /posts/night/waiting,
GET /posts/night/picture/ID and POST /posts/night/done, each with the header x-night-key.

## Set it up (Linux)

1. Install what it needs: Python 3, Google Chrome, xprintidle, and Playwright
   (`pip install playwright`).
2. Save the program below as np-night.py. From this repo:
   `python3 -c "import re;t=open('docs/night-program.md').read();open('np-night.py','w').write(re.search(r'```python\n(.*?)```',t,re.S).group(1))"`
3. Change SITE near the top to your copy's address, and GROUP to your Facebook group (or "").
4. Put the night key (the "nightkey KEY" line of the server's social-keys file) in
   ~/.config/np-night/key.
5. `python3 np-night.py --setup`: sign in to Facebook and LinkedIn in the window, close it.
6. `python3 np-night.py --dry` types a waiting post in and stops; `--now` posts what waits.
7. To run it in the background, start `python3 np-night.py --loop` when you log in.

`--report` prints the last 24 hours. When a site changes its buttons, the page outline at the
failure is kept in ~/.local/share/np-night/snapshots/ for fixing the steps.

## The program

```python
#!/usr/bin/env python3
# The night program (LNP48). When Tony has been away from his computer for a while, it posts
# the NP Light posts waiting for Facebook and LinkedIn, in its own Chrome window, at a human
# pace, then tells NP Light what happened. Tony (LNP47): "Technically it's not bot activity
# like they're mostly monitoring for so if we just make the autobots post it at a human pace
# we should look identical to the rest of my site usage."
#
# Ways to run it:
#   np-night.py --setup   opens its Chrome to sign in to Facebook and LinkedIn; after the
#                         window is closed it finds the Needpedia pages and remembers them
#   np-night.py --loop    runs in the background (started when Tony logs in): every 10
#                         minutes, if he has been away 20+ minutes, it posts what waits
#   np-night.py --now     posts what waits right away (for testing; Tony watches)
#   np-night.py --dry     like --now but stops before the last click and tells NP Light nothing
#   np-night.py --report  prints the last 24 hours, the same text the morning briefing reads
#
# Files: ~/.config/np-night/ (key, places.json, chrome = its own Chrome profile)
#        ~/.local/share/np-night/ (log.txt, last-night.txt, tries.json, snapshots/)
# Instagram waits until it is set up (it needs a picture on every post).
#
# LNP49: a post's pictures (up to 4) are fetched from NP Light with the key and attached. A post
# ticked for Facebook also goes to the Needpedia Facebook group, after the Page. Tony: "whatever
# works, I don't really know what's worth doing running a group like Needpedia on facebook."
# To stop the group posts, put "facebook_group": "" in places.json.

import datetime
import fcntl
import json
import random
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

SITE = "https://needpedia.org"
CONF = Path.home() / ".config" / "np-night"
DATA = Path.home() / ".local" / "share" / "np-night"
KEY = CONF / "key"
PLACES = CONF / "places.json"
PROFILE = CONF / "chrome"
LOG = DATA / "log.txt"
REPORT = DATA / "last-night.txt"
TRIES = DATA / "tries.json"
SNAPS = DATA / "snapshots"
PICS = DATA / "pictures"  # the pictures of the post being posted, replaced each time
GROUP = "https://www.facebook.com/groups/261219191188706"

AWAY_MINUTES = 20  # away this long before it starts
CHECK_MINUTES = 10  # how often the background run looks
MOST_PER_RUN = 8  # posts in one go, so it never floods a page
MOST_TRIES = 3  # tries (6+ hours apart) before a post is marked failed
RETRY_HOURS = 6
READY = ("facebook", "linkedin")
NAMES = {"facebook": "Facebook", "linkedin": "LinkedIn", "instagram": "Instagram"}


def now() -> str:
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M")


def log(line: str) -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    with LOG.open("a") as f:
        f.write(f"{now()}  {line}\n")
    write_report()


def recent_lines(hours: int = 24) -> list:
    if not LOG.exists():
        return []
    since = datetime.datetime.now() - datetime.timedelta(hours=hours)
    out = []
    for line in LOG.read_text().splitlines():
        try:
            when = datetime.datetime.strptime(line[:16], "%Y-%m-%d %H:%M")
        except ValueError:
            continue
        if when >= since:
            out.append(line)
    return out


def write_report(waiting=None) -> None:
    lines = recent_lines()
    posted = sum(1 for l in lines if " posted " in l)
    trouble = [l for l in lines if " could not " in l or " failed " in l]
    text = [f"Night program (social media posting), last 24 hours: {posted} posted."]
    if trouble:
        text.append(f"Problems: {len(trouble)} (see the lines below).")
    if waiting is not None:
        counts = {}
        for w in waiting:
            counts[w["platform"]] = counts.get(w["platform"], 0) + 1
        if counts:
            parts = [f"{NAMES.get(p, p)} {n}" for p, n in sorted(counts.items())]
            text.append("Still waiting: " + ", ".join(parts) + ".")
    text += lines if lines else ["Nothing happened."]
    DATA.mkdir(parents=True, exist_ok=True)
    REPORT.write_text("\n".join(text) + "\n")


def idle_ms() -> int:
    try:
        return int(subprocess.run(["xprintidle"], capture_output=True, text=True).stdout)
    except (ValueError, OSError):
        return 0


def away() -> bool:
    return idle_ms() >= AWAY_MINUTES * 60 * 1000


def api(path: str, body=None):
    key = KEY.read_text().strip()
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(
        SITE + path,
        data=data,
        method="GET" if body is None else "POST",
        headers={"x-night-key": key, "content-type": "application/json",
                 "user-agent": "np-night-program python"},
    )
    with urllib.request.urlopen(req, timeout=60) as res:
        return json.loads(res.read())


def load(path: Path, empty):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return empty


def save(path: Path, value) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=1))


def browser(p, hidden: bool = False):
    # hidden: no window at all (used to look things up, never to post).
    PROFILE.mkdir(parents=True, exist_ok=True)
    return p.chromium.launch_persistent_context(
        str(PROFILE),
        channel="chrome",
        headless=hidden,
        viewport=None,
        ignore_default_args=["--enable-automation", "--no-sandbox"],
        args=["--disable-blink-features=AutomationControlled", "--start-maximized"],
    )


def pause(low: float, high: float) -> None:
    time.sleep(random.uniform(low, high))


def click_one(scope, patterns, role="button", wait=15000):
    # Clicks the first visible thing of that role whose name matches one of the patterns.
    end = time.time() + wait / 1000
    while time.time() < end:
        for pat in patterns:
            loc = scope.get_by_role(role, name=re.compile(pat, re.I))
            for i in range(min(loc.count(), 5)):
                one = loc.nth(i)
                try:
                    if one.is_visible():
                        pause(0.4, 1.2)
                        one.click()
                        return True
                except Exception:
                    continue
        time.sleep(0.5)
    return False


def type_human(page, box, text: str) -> None:
    box.click()
    pause(0.5, 1.5)
    for chunk in re.split(r"(\n)", text):
        if chunk == "\n":
            page.keyboard.press("Shift+Enter")
        elif chunk:
            page.keyboard.type(chunk, delay=random.randint(35, 110))
    pause(3, 6)  # lets the link preview load


def snapshot(page, name: str) -> str:
    # Keeps the page's outline (no picture) so the next session can fix the steps.
    SNAPS.mkdir(parents=True, exist_ok=True)
    file = SNAPS / f"{datetime.datetime.now():%Y%m%d-%H%M}-{name}.txt"
    try:
        file.write_text(page.url + "\n\n" + page.locator("body").aria_snapshot())
    except Exception as e:
        file.write_text(f"{page.url}\n\nno outline: {e}")
    return str(file)


def pictures_of(w) -> list:
    # Fetches the post's pictures into the pictures folder (only this program's own files).
    PICS.mkdir(parents=True, exist_ok=True)
    for old in PICS.glob("picture-*"):
        old.unlink()
    key = KEY.read_text().strip()
    files = []
    for i, path in enumerate(w.get("pictures", [])[:4]):
        req = urllib.request.Request(
            SITE + path, headers={"x-night-key": key, "user-agent": "np-night-program python"})
        with urllib.request.urlopen(req, timeout=60) as res:
            ext = ".png" if "png" in res.headers.get("content-type", "") else ".jpg"
            one = PICS / f"picture-{i + 1}{ext}"
            one.write_bytes(res.read())
            files.append(str(one))
    return files


def attach(page, scope, files: list, buttons: list) -> None:
    # Adds the pictures: presses the site's own picture button and picks the files; if no
    # file picker opens, puts them straight into the page's file box.
    if not files:
        return
    try:
        with page.expect_file_chooser(timeout=10000) as chooser:
            if not click_one(scope, buttons, wait=8000):
                raise RuntimeError("no picture button")
        chooser.value.set_files(files)
    except Exception:
        # The file box may sit in the page or in a frame inside it.
        boxes = [f.locator("input[type=file]") for f in page.frames]
        boxes = [b for b in boxes if b.count() > 0]
        if not boxes:
            raise RuntimeError("no way to add the pictures")
        boxes[-1].last.set_input_files(files)
    pause(5, 9)  # lets the pictures upload


def dialog_of(page):
    d = page.get_by_role("dialog")
    return d.last if d.count() > 0 else page


def facebook_box(page, place: str):
    # The Page itself first: Facebook builds the writing box last, so wait and scroll a bit.
    page.goto(place, wait_until="domcontentloaded")
    pause(4, 7)
    if click_one(page, [r"^Switch now$", r"^Switch into"], wait=3000):
        click_one(page, [r"^Switch$"], wait=5000)
        pause(4, 7)
        page.goto(place, wait_until="domcontentloaded")
        pause(4, 7)
    for _ in range(3):
        page.mouse.wheel(0, 500)
        pause(1, 2)
        if click_one(page, [r"What's on your mind", r"^Create post$", r"Write something"],
                     wait=4000):
            pause(1, 3)
            return dialog_of(page)
    # Then Facebook's own Create post page for the Page (Meta Business Suite).
    m = re.search(r"asset_id=(\d+)", page.content())
    if m is None:
        raise RuntimeError("no place to write a post, and no Page ID found")
    page.goto(f"https://business.facebook.com/latest/composer/?asset_id={m.group(1)}",
              wait_until="domcontentloaded")
    pause(6, 9)
    return page


def post_facebook(page, place: str, text: str, files: list, dry: bool) -> str:
    d = facebook_box(page, place)
    # Facebook nests one Create post panel in another; the outer one holds the writing box.
    if d is not page:
        d = page.get_by_role("dialog", name=re.compile("Create post", re.I)).first
    named = d.get_by_role("textbox", name=re.compile(r"on your mind|Write|text", re.I))
    box = named.first if named.count() > 0 else d.get_by_role("textbox").first
    box.wait_for(timeout=20000)
    type_human(page, box, text)
    attach(page, d, files, [r"^Photo/video$", r"^Photo", r"Add photos", r"^Add media"])
    if dry:
        return ""
    if click_one(d, [r"^Next$"], wait=2000):
        pause(1, 3)
    if not click_one(page, [r"^Post$", r"^Publish$", r"^Share now$"]):
        raise RuntimeError("no Post or Publish button")
    page.wait_for_timeout(10000)
    return place


def post_facebook_group(page, place: str, text: str, files: list, dry: bool) -> str:
    page.goto(place, wait_until="domcontentloaded")
    pause(4, 7)
    for _ in range(3):
        if click_one(page, [r"^Write something", r"What's on your mind", r"^Create post$"],
                     wait=4000):
            break
        page.mouse.wheel(0, 400)
        pause(1, 2)
    else:
        raise RuntimeError("no place to write in the group")
    pause(1, 3)
    named = page.get_by_role("dialog", name=re.compile("post", re.I))
    d = named.first if named.count() > 0 else dialog_of(page)
    box = d.get_by_role("textbox").first
    box.wait_for(timeout=20000)
    type_human(page, box, text)
    attach(page, d, files, [r"^Photo/video$", r"^Photo", r"Add photos"])
    if dry:
        return ""
    if not click_one(d, [r"^Post$"]):
        raise RuntimeError("no Post button in the group")
    page.wait_for_timeout(10000)
    return place


def post_linkedin(page, place: str, text: str, files: list, dry: bool) -> str:
    page.goto(place, wait_until="domcontentloaded")
    pause(3, 6)
    if not click_one(page, [r"^Start a post", r"^Create a post", r"^Create$"]):
        raise RuntimeError("no Start a post button")
    click_one(page, [r"^Start a post"], role="menuitem", wait=2000)
    pause(1, 3)
    d = dialog_of(page)
    box = d.get_by_role("textbox").first
    box.wait_for(timeout=15000)
    type_human(page, box, text)
    if files:
        # If the pictures will not go on, the text still goes (Tony, LNP49: "text ones getting
        # there is acceptable"); the outline is kept so the picture steps can be fixed.
        try:
            attach(page, d, files,
                   [r"^Add media", r"^Add a photo", r"media", r"photo", r"image"])
            # LinkedIn shows the pictures in an editor first; Next or Done goes back to the post.
            click_one(page, [r"^Next$", r"^Done$"], wait=8000)
            pause(2, 4)
            d = dialog_of(page)
        except Exception as e:
            keep = snapshot(page, "linkedin-pictures")
            log(f"LinkedIn pictures did not go on ({str(e)[:60]}), text only; outline kept in {keep}")
            d = dialog_of(page)
    if dry:
        return ""
    if not click_one(d, [r"^Post$"]):
        raise RuntimeError("no Post button")
    page.wait_for_timeout(8000)
    m = re.search(r"/company/([^/]+)/", place)
    return f"https://www.linkedin.com/company/{m.group(1)}/posts/" if m else place


POSTERS = {"facebook": post_facebook, "linkedin": post_linkedin}


def run(dry: bool, watched: bool) -> None:
    from playwright.sync_api import sync_playwright

    places = load(PLACES, {})
    places.setdefault("facebook_group", GROUP)
    waiting = api("/posts/night/waiting").get("waiting", [])
    write_report(waiting)
    tries = load(TRIES, {})
    soon = time.time() - RETRY_HOURS * 3600
    todo = [
        w for w in waiting
        if w["platform"] in READY and places.get(w["platform"])
        and (watched or tries.get(w["id"], [0, 0])[1] < soon)
    ]
    if not todo:
        print("Nothing to post now.")
        return
    done = 0
    with sync_playwright() as p:
        ctx = browser(p)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        try:
            for w in todo[:MOST_PER_RUN]:
                if not watched and not away():
                    log("stopped: Tony came back to the computer")
                    break
                name = NAMES[w["platform"]]
                text = w["pieces"][0] if w["pieces"] else w["title"]
                where = f"post {w['post']} ({w['title'][:60]})"
                try:
                    files = pictures_of(w)
                    link = POSTERS[w["platform"]](page, places[w["platform"]], text, files, dry)
                except Exception as e:
                    keep = snapshot(page, w["platform"])
                    count = tries.get(w["id"], [0, 0])[0] + 1
                    tries[w["id"]] = [count, time.time()]
                    save(TRIES, tries)
                    why = f"{name} steps did not work ({str(e)[:80]}); outline kept in {keep}"
                    if count >= MOST_TRIES and not dry:
                        api("/posts/night/done", {"id": w["id"], "ok": False, "note": why[:190]})
                        log(f"failed {name} {where}: gave up after {MOST_TRIES} nights. {why}")
                    else:
                        log(f"could not post {name} {where}, will try again: {why}")
                    continue
                if not dry:
                    api("/posts/night/done", {"id": w["id"], "ok": True, "note": "", "link": link})
                    log(f"posted {name} {where}")
                    done += 1
                else:
                    print(f"DRY RUN: {name} {where} typed in, not posted")
                # The group gets each Facebook post too, once; trouble there is only logged.
                if w["platform"] == "facebook" and places.get("facebook_group"):
                    pause(20, 60) if watched else pause(120, 300)
                    try:
                        post_facebook_group(page, places["facebook_group"], text, files, dry)
                        if dry:
                            print(f"DRY RUN: Facebook group {where} typed in, not posted")
                        else:
                            log(f"posted Facebook group {where}")
                    except Exception as e:
                        keep = snapshot(page, "facebook-group")
                        log(f"could not post Facebook group {where} ({str(e)[:80]}); "
                            f"outline kept in {keep}")
                if dry:
                    continue
                # A human pace between posts, stopping early if Tony comes back.
                if w is not todo[:MOST_PER_RUN][-1]:
                    end = time.time() + (random.uniform(20, 60) if watched else random.uniform(180, 480))
                    while time.time() < end and (watched or away()):
                        time.sleep(10)
        finally:
            ctx.close()
    write_report(api("/posts/night/waiting").get("waiting", []))
    print(f"Posted {done}.")


def setup() -> None:
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        ctx = browser(p)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto("https://www.facebook.com/")
        ctx.new_page().goto("https://www.linkedin.com/login")
        print("Sign in to Facebook and LinkedIn in the Chrome window that opened,")
        print("then close that window. This terminal waits.")
        while True:
            try:
                if not ctx.pages:
                    break
                ctx.pages[0].wait_for_timeout(1000)
            except Exception:
                break
        try:
            ctx.close()
        except Exception:
            pass
    find_pages()


def find_pages() -> None:
    from playwright.sync_api import sync_playwright

    places = load(PLACES, {})
    print("Looking up the Needpedia pages (no window opens, about 20 seconds)...")
    with sync_playwright() as p:
        ctx = browser(p, hidden=True)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto("https://www.facebook.com/pages/?category=your_pages")
        page.wait_for_timeout(6000)
        for a in page.locator("a").all():
            try:
                href = a.get_attribute("href") or ""
                label = (a.inner_text(timeout=500) or "").lower()
            except Exception:
                continue
            if "needpedia" in label and "facebook.com" in href and "/pages/" not in href:
                places["facebook"] = href.split("?")[0]
                break
        page.goto("https://www.linkedin.com/feed/")
        page.wait_for_timeout(6000)
        for a in page.locator("a").all():
            try:
                href = a.get_attribute("href") or ""
                label = (a.inner_text(timeout=500) or "").lower()
            except Exception:
                continue
            m = re.search(r"/company/([^/?]+)/admin", href)
            if m and ("needpedia" in label or "needpedia" in href.lower()):
                places["linkedin"] = (
                    f"https://www.linkedin.com/company/{m.group(1)}/admin/page-posts/published/"
                )
                break
        ctx.close()
    save(PLACES, places)
    for k in READY:
        print(f"{NAMES[k]} page: {places.get(k, 'NOT FOUND')}")


def main() -> None:
    args = set(sys.argv[1:])
    if "--report" in args:
        write_report()
        print(REPORT.read_text())
        return
    if "--setup" in args:
        setup()
        return
    if "--find" in args:
        find_pages()
        return
    if "--now" in args or "--dry" in args:
        locked(lambda: run(dry="--dry" in args, watched=True))
        return
    if "--loop" in args:
        DATA.mkdir(parents=True, exist_ok=True)
        one = open(DATA / "loop-lock", "w")
        try:
            fcntl.flock(one, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            print("The background night program is already running.")
            return
        while True:
            try:
                if away():
                    locked(lambda: run(dry=False, watched=False))
            except Exception as e:
                log(f"could not run: {str(e)[:150]}")
            time.sleep(CHECK_MINUTES * 60)
    print("Use --setup, --loop, --now, --dry or --report.")


def locked(job) -> None:
    # One posting run at a time (the background one or a test).
    DATA.mkdir(parents=True, exist_ok=True)
    lock = open(DATA / "lock", "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        print("A posting run is already going.")
        return
    try:
        job()
    finally:
        lock.close()


if __name__ == "__main__":
    main()
```
