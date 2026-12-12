# Automate your rebuild

NP Light was rebuilt from needpedia.org one page at a time, by a person working with an AI. This
guide and `tools/rebuild.ts` turn that work into something a program can repeat: it picks the
next page, writes a task for your AI coding helper, runs the helper, checks the result, and keeps
every page apart until you have looked it over.

The idea in one line: let an AI throw each page together, then you look it over and change what
you want.

## The three pieces

- `docs/rebuild/pages.md`: every page of needpedia.org, the old code that draws it, its old
  address, and whether it is done here, with the test (journey) that proves it.
- `tools/rebuild.ts`: picks the next page, writes the task, and can run your AI helper for you.
- This guide: how to run it, and the rules every task follows (they go into each task, so the
  AI sees them too).

## Before you start

1. Get this code and needpedia.org's code side by side:

   ```
   git clone https://github.com/Queuevius/NPLight
   git clone https://github.com/Queuevius/Needpedia
   cd NPLight
   pnpm install
   pnpm run build
   node tools/gate.ts
   ```

   The last line should say GATE PASSED (about five minutes; it starts small test copies of the
   site, so PostgreSQL must be installed). If the old code is somewhere else, add
   `--old FOLDER` to the commands below.

2. Building your own copy rather than adding to NP Light? Start your own list, with every page
   set back to "to do", and add `--list my-pages.md` to every command after:

   ```
   node tools/rebuild.ts fresh --to my-pages.md
   ```

## The commands

| Command                                    | What it does                                       |
| ------------------------------------------ | -------------------------------------------------- |
| `node tools/rebuild.ts status`             | How many pages are done in each area, and the next |
| `node tools/rebuild.ts next`               | Prints the task for the next page                  |
| `node tools/rebuild.ts next --page NAME`   | The task for one page (NAME as in the list)        |
| `node tools/rebuild.ts next --area admin`  | The next page in one area                          |
| `node tools/rebuild.ts run --helper "CMD"` | Runs your AI helper on pages for you (see below)   |
| `node tools/rebuild.ts review`             | What an AI built and the choices it made           |
| `node tools/rebuild.ts mark NAME "done"`   | Sets a page's status (add `--journey`, `--at`)     |
| `node tools/rebuild.ts refresh`            | Adds old pages the list is missing                 |
| `node tools/rebuild.ts fresh --to FILE`    | A fresh list for your own rebuild                  |
| `node tools/rebuild.ts run --prep ...`     | Autobots write notes on pages, no code (see below) |
| `node tools/rebuild.ts page --out FILE`    | The list as a web page (the all-pages status page) |
| `... page --roadmap FILE`                  | Also the full roadmap, every page with its links   |

## Ways to run it

Pick whichever suits you. You can switch any time; the list keeps track.

### 1. By hand, with any AI chat

```
node tools/rebuild.ts next --out task.md
```

Give task.md to your AI (paste it, or attach it), let it make the changes, then run
`node tools/gate.ts`. When you are happy, `node tools/rebuild.ts mark NAME "done"`.

### 2. One page at a time, with a look after each

```
node tools/rebuild.ts run --helper "HELPER COMMAND" --pages 5 --look each
```

After each page passes the gate it stops and tells you which address to open. Start a test copy
in another window with `node tools/rig.ts`, look, then press Enter for the next page (or q).

### 3. Many pages overnight

```
node tools/rebuild.ts run --helper "HELPER COMMAND" --pages 30 --stack --hours 8
```

`--stack` builds each page on top of the last one that passed, so later pages can use earlier
ones. Without it every page starts from where you began, which keeps them independent.

### 4. Notes first, for pages a cheap AI can't finish

```
node tools/rebuild.ts run --helper "HELPER COMMAND" --prep --pages 70
```

The helper reads each waiting page's old code and this code, and writes notes on it in
docs/rebuild/prep (what the page shows, what each button does, the tables, which room and
functions to reuse, a test outline, traps). No site code changes, so it's cheap and safe; the
notes are committed on the branch you started from. A later build task for that page tells the
helper (or the person) to read them first. Add `--lane 2/5` to run up to five side by side, each in its own folder (each takes every fifth
page). Add `--fails N` to any run to stop after N failures in
a row (default 3); failed gates are written into the report with their last lines.

### Which AI helper

`--helper` is the command that starts your helper. `{task}` in it becomes the task file's name,
and the task is also given to it as input. Some that work this way (check your helper's own
help for the exact words, as these change):

```
--helper 'claude -p "$(cat {task})" --dangerously-skip-permissions'
--helper 'aider --yes-always --message-file {task}'
--helper 'codex exec --full-auto "$(cat {task})"'
--helper 'gemini --yolo -p "$(cat {task})"'
```

These let the helper run commands without asking, which is what lets it work unattended. Run
unattended helpers on a machine or container with nothing else on it.

### What a run does with each page

1. Makes a branch `rebuild/PAGE-NAME` (from where you started, or the last good page with
   `--stack`). A page whose branch already exists is skipped, so a run can be repeated.
2. Writes the task and runs the helper (at most `--minutes`, default 60).
3. Sets the page to "look over" in the list, commits everything, and runs the gate.
4. Writes a line to the report (`../rebuild-report.md`, next to this folder; change with
   `--report`).
5. Stops after three pages in a row fail the gate, after `--pages` pages, or after `--hours`
   (default 12).

Nothing joins your main line by itself. Afterwards:

```
node tools/rebuild.ts review
git switch main
git merge rebuild/PAGE-NAME
node tools/rebuild.ts mark PAGE "done"
```

## When the AI has to choose

Tasks tell the AI not to stop and ask. It builds its best guess and writes what it chose, what
else it could have been, and the file, under the page's heading in `docs/rebuild/look-over.md`.
`review` prints those, so you can change any guess in one place.

## Rules every task follows

These are the rules this code's checks enforce, and the gotchas found while rebuilding by hand.

Copy first:

- Make the page look and work like needpedia.org: same words, buttons, order and behaviour,
  bugs included (the old Highest-Rated button never sorted). Add nothing the old site doesn't
  have. Anything that has to differ goes in the page's Notes in docs/rebuild/pages.md.
- Read the old view, every piece it renders, the controller action and any script in the view.
  Follow redirects: the old Problems and Ideas buttons land on the Search page.
- The old address must open the page here: add it to OLD_ADDRESSES in src/old-addresses.ts, and
  use the old address in links. Admin pages live under /admin/SECTION.
- Check this code's git log before changing something that looks different on purpose: some
  differences were the owner's choice.

Where code goes:

- Each area of the site is a room in src/rooms; pages go in the room's offers.tsx, as cards.
  Pop-ups open through #id links; scripts are tiny inline event attributes only.
- Reuse the shared pieces in src/theme/offers.tsx (RatingModal, ReportShare, TrackButton, Thread,
  AddForm); give them an option rather than copying them. Looks go in src/theme only (no style=
  anywhere else).
- A room touches only its own tables (their names start with the room's name). To use another
  room, call the functions in its offers file (for example nameOf); never join its tables, never
  import other app files or src/old-addresses.ts, and never read files from disk.
- No setInterval or setTimeout in rooms: timed jobs use kit.every(ms, job). Email goes through
  kit.email. Rooms talk through kit.events (emit and on) or each other's offers functions.
- Outside web addresses live only in src/core/adapters, and reach browser code through data-
  attributes. Core pieces (src/core) and the checking programs (tools) change only with the
  owner's say.
- Parts of a page that wait for data are plain async functions called with await, not JSX
  components (those break the page).
- The post type is the column posts_posts.post_type.

What the checks refuse:

- Lines over 160 characters; comments over 100, or with words that look scrambled (letters
  mixed with numbers, or four letters with no vowel, like a file-type name); "..." or the middle
  dot character in code; letters outside English in code.
- SQL comments containing "from WORD" or "join WORD" (they look like reaching another room's
  table), and "do update set".
- File types other than .ts, .tsx, .css, .sql and .md: put other text inside a .ts file.
- Run `pnpm run format` before the gate.

Testing:

- Each page gets a journey in journeys/: open it, press every button, send every form, and check
  the page after each step. Journeys import .ts files only, never .tsx.
- Always `pnpm run build` before running a journey: `node --test journeys/NAME.test.ts`.
- Sign people up with a POST to /accounts/sign-up (name, email, password,
  password_confirmation). Passwords must meet the old rule: upper and lower case, a number and a
  symbol, as in the journeys already there.
- `tools/rig.ts` (started from this folder, after a build) runs two test copies. On them the AI
  helper is a stand-in that answers "Stand-in reply to: " and the message, and emails are kept at
  /test-rig/emails. Map pictures are blank without the internet.
- A journey that starts a tool which fetches files from the journey must start it without
  waiting (execFile, not spawnSync), or both wait for each other forever.
- Done means `node tools/gate.ts` prints GATE PASSED.

## Seeing the old page to compare

needpedia.org can't always be opened from where your AI runs. To draw an old page locally:
install sass, Bootstrap 4.6.2, Font Awesome 5, select2 4.0.13, summernote 0.8.18, jQuery 3.5.1
and popper.js 1.16.1; compile the old site's jumpstart, custom and sticky-footer stylesheets
(Bootstrap's functions, variables and mixins first, and the red, blue, white and gray colour
variables at the top); use content-bg.gif as the page background and Arial for text; put the
view's markup with sample data in one file and screenshot it with Playwright at 1280 by 900 and
390 by 844. For pages behind a sign-in, a person can save the live page as "Web Page, HTML only"
and hand it over. Old admin pages are drawn by the Administrate gem: their columns are in
app/dashboards.

## Keeping the list honest

The gate checks the list on every run: each page line has the right shape and a known status,
and each done page names a journey that exists. The journey `journeys/page-list.test.ts` opens
every done page's old address on a test copy and fails if one doesn't open.
