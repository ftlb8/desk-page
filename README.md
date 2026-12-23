# Desk page

The web page for Felipe's Desk. It is published with GitHub Pages at https://ftlb8.github.io/desk-page/.

This repository is public because GitHub Pages needs it to be. It holds only the page itself:

- No messages, names or other Desk content. Those live in the Desk's database and load only after sign-in.
- No secrets. `config.js` holds the project address and its publishable key, both of which are meant to be public. The database refuses every reader except the Desk's owner.

The backend (collector, database rules, agents) is in the private repository `ftlb8/desk`.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page. Its content security policy only allows its own files and the Desk's Supabase project. |
| `app.js` | Sign-in; eight views under the organisation filter and a search box that filters whichever one you are in. The page always opens on Today: the next meeting with a Join button and the rest of today's meetings, a Coming up card of key dates (things that must happen on or by a day, from the `key_dates` table) whose warning has started, with the day count, the project, the last day, Done with Undo and a More that shows the note and makes a task from it (the card hides when there is nothing), your tasks for today with how many are late, the most important inbox items, a written review of how things stand for each organisation (from the `cover_reviews` table, refreshed with the `cover-review` function), and a quick note. Inbox in four collapsible sections: key people (Slack messages from the people marked as key), other DMs and mentions, key channels, and email and Google Drive; in each, what needs you comes first, then FYI, newest first. Each item is a row with Done and Later at its right end; opening it shows the gist, the message and the other actions. Tasks, with a tray of suggested tasks and your tasks in collapsible sections Today, This week, Next 2-3 weeks and Later, each row opening in place. Projects, in place of Planning: a "What changed" strip (the changes of the most recent day within the last three days, from the `project_changes` table, each with a Correct button), then a list of the key dates in the next 60 days (collapsed to the first 5), each as a one-line bar that opens and remembers whether you opened it, then the projects and ongoing areas as rows grouped by attention (Needs you, Active, Quiet), each with its topic count, the one thing that matters most, its next key date and its open tasks, and an Unsorted row for open tasks and key dates without a project, each task with a picker to file it. A row opens to the project page (its kind and topics at the top): where it stands, what is open now, its key dates (open ones in date order with Done, Edit and a two-step Remove, dates found by the Desk with Confirm and Dismiss, a Done fold, and Add a key date), its tasks grouped by topic, its topics, the plan fields, the review with Review now (projects only), notes, the change log (loaded when the page is first opened, with Add a line) and the Edit and Add a topic buttons. Decisions from your meetings sit at the bottom. Meetings by day with what you owe for each, and a Prep brief button on every meeting that is not all-day: the `meeting-prep` function reads the last meeting notes, the notes doc, your to-dos and projects and writes where things were left, what is still open, what to bring, raise and ask; it is kept on the meeting (`prep`, `prepped_at`), shown with when it was written and a Refresh button, and found by search. Notes: write a note, tie it to a project, pin, edit and delete it in place; the three newest notes of a project also show on its page. Links: large tiles for the pages you open often, kept per organisation in the `quick_links` table (grouped by organisation under All), with Add a link and an Edit toggle to rename, move up or down and remove them. A small dot above Metaculus or CEA in the filter shows that organisation has something new that needs you (an item in Needs you, a run waiting for you, a run that finished, or an open key date that has reached its day or a proposed one) since you last had it selected. Links can be put under section headings within an organisation (a Section box with the existing names offered, Rename for a whole section in edit mode, reorder within a section; the `section` column of `quick_links`). Suggested tasks, in the tray and in a project's review, have a Dismiss next to Add as task (a dismissed review suggestion is remembered in this browser). A "New since your last visit" card at the top of Today counts, per organisation, what arrived since you last looked (kept per device, a visit lasts until the page has been hidden for 30 minutes), with quiet New markers on those rows and Mark all as seen. A task that is urgent and open carries a red Urgent pill. Plan, on every inbox card and suggestion: steps to follow (kept in the `starts` table, written by the `start-item` function) and, for a message, a draft reply you can edit and copy. Send, on the draft of a message, is the page's only control that sends something for you: it saves the draft, asks the `send-reply` function who would get it (nothing is sent yet), shows you the recipient and the exact text, and sends only when you press Send now. A reply goes out once, and the start then shows Sent. Reply, on an inbox item with a Slack message or an email from someone else (in its row, and with the other actions once it is open), opens the same draft box empty so you can write the answer yourself; the first words you type make an ordinary start (action reply) and Send then works exactly as above, with the same check and confirm step; on a prepared forward it asks before replacing it, and after a send it offers Reply again. Reactions: on a Slack message from someone else, an opened inbox item has three emoji buttons (thumbs up, eyes, check mark) that add that emoji to the Slack message as you through the `send-reply` function, with no confirm step; what you reacted with is read from `sent_messages` and shown as pressed, a check mark makes the item close once Slack reports it (the page does not close it), and a workspace where reactions are not turned on shows the buttons disabled with a quiet line. Plan on a task asks the `run-control` function for a plan (what it will look at, what you get, what it cannot do); you add corrections, then Start, Rewrite plan or Discard. Your own updates: under a project's text, an Add an update box (up to 600 characters, a date up to today, and the topic when it has some) saves a line to the change log marked yours, then the `project-refresh` function rewrites where it stands and what is open now (and the parent's, for a topic); your own lines in the change log have Edit and Remove, and Rewrite from scratch rebuilds the text from the change log, your updates, open tasks and key dates only. Tell the Desk what to do: on every inbox item and every open task, a box (up to 1000 characters) and Prepare ask the `instruct` function, which answers with a draft reply or a forward (shown in the Plan panel with what it does; a forward shows who gets it, from the `send-reply` preview, and goes out only through the same Send and confirm steps, the button reading Forward), a question for the missing address, a plan for the task, or a plain no. Work lists the runs for the organisation you picked as rows in three groups (Needs you, including failed runs; In progress; Finished, folded when it is long) with this month's cost, an answer box when a run asks you something, its result, flags and links, its activity, and Stop and Discard; Today shows a Work in progress card, and the Work tab shows a count when a run needs you. The task and project editors fill the screen on a phone with Save always in view; adding a task from one line with suggestions from the `task-suggest` function; live updates. Every inbox item and every task shows its Slack or email source: an opened task made from an inbox item has the original message in a fold (and the Open in Slack / Open in Gmail link) under its background, even when that item is closed or older than what the page loads. An opened task keeps its Steps in a fold that is closed until you open it and says how many are done. |
| `format.js` | Makes message text readable: drops quoted history, signatures and mailing footers from email, turns long links into short labels, reads Google Docs comment notices into file, comments and link, and renders Slack formatting. Returns plain data; never HTML. |
| `plan.js` | The planner: given the open tasks, the meetings and your working hours, it returns when each task can be done. It only computes; it reads and writes nothing. |
| `theme.js` | Light, dark or following the device: sets `data-theme` on the page from your choice and runs the Theme button. |
| `style.css` | Styling, light and dark, built on the design rules below (tokens and shared classes at the top of the file). The page is up to 1680 px wide; from 1000 px wide Today, Inbox, Tasks, Meetings and Notes use two columns, and below that everything is one column. A list narrower than 520 px (a phone, the tray) stacks each row into two lines. |
| `config.js` | Project address and publishable key. |
| `vendor/supabase-2.119.0.js` | The Supabase browser library, copied in unchanged from the npm package `@supabase/supabase-js` 2.119.0 so the page loads nothing from other sites. |

## Design rules

- **Attention has three looks, the same in every view.** Needs you: red for now, overdue, urgent, failed or past the limit; amber for soon, slipping or on the day, said in the state text or a pill. Active: plain text. Quiet: muted grey, never bold or coloured. One loud thing per row; blue is for links and the one primary action of a form.
- **Organisation colour:** Metaculus purple, CEA green, Personal blue (`--org-*`). It is the 3 px bar on the left edge of every row or tile that belongs to one organisation (with the name for screen readers), a dot before the organisation's name, and the filter at the top. The left edge is used for nothing else.
- **Type:** one typeface; title (600), body (400), quiet (400, muted, smaller). Numbers, dates, counts and money in tabular figures.
- **Rows, not cards:** lists are rows on one grid (title and a quiet line, state, date, count, actions, chevron), with every cell on the top line of the row; a row opens in place with the same fold look everywhere. Inbox and task rows (and key dates) show their full title and context, wrapped, in a slightly smaller title size (`--fs-title-sm`), so their heights may differ; every other row truncates its title and quiet line, because opening it shows the rest. Actions have their own column before the chevron (on a phone, their own line at the bottom of the row): always visible, quiet until the row is hovered or focused, and they never overlay anything. Notes and links are tiles of equal height on the same grid.
- **Attention first:** groups go Needs you, Active, Quiet (Quiet folded when it holds more than 5 rows); bars and folds remember whether you opened them.
- At most two pills per row; spacing 4/8/12/16/24; hairline borders; no shadows or gradients; empty states are one quiet sentence; contrast AA in both themes; controls at least 40 px tall on a phone.

## Version 46

- **Today** opens with Quick capture on a phone (a note, or a task through the one-line add), then the next meeting across the full width, then tasks and inbox. "How things stand" is a fold (closed on a phone until opened, remembered).
- **Collapsed cards** on Today, in Tasks and in the Inbox show at most two lines of title and one quiet line; opening a card shows everything. FYI cards show one line of title.
- **Inbox sections:** key people, other DMs and mentions, email that needs you, and one FYI section (closed until opened) with "Mark all FYI as done" (a second click confirms; one Undo for all).
- **Search** is an icon at the end of the tab row; it opens while you type in it or while it holds words.
- **New since your last visit:** the same dot as on an organisation sits on new cards (inbox items, suggested tasks, tasks), after the name of a section that holds one, and on the Inbox and Tasks tabs.
- **Tasks:** the projects are one list to pick from, next to List and By day.
- **Projects:** a project's change log is a fold, closed until opened.
- **The spot:** a link to a task, item, meeting, run or project leaves a tint and outline on its target for 7 seconds, kept across redraws; for a project it marks the line that says what the link said.
- **Phone:** the top bar is one line (the organisation filter scrolls sideways, the connection is a dot).

## Version 47

- **Icon and install:** the page has an icon (three rows with the organisations' colours) and a web app manifest (`manifest.webmanifest`, icons in `icons/`), so it can be installed on a phone's home screen and opens without the browser's bars. The content security policy allows the page's own manifest. `icons/make-icons.py` draws the icon files again (plain Python, no libraries).

## Version 48

- Sign out moved from the top bar to the foot of the page, at the right, after the version.
- Quick capture on a phone: the organisation list takes the free width; "Add as task" and "Save note" are as wide as their words.

## Version 49

- **The planner.** The Desk keeps its own calendar: `plan.js` works out when each open task can be done, around the meetings the Desk already has and inside your working hours. Nothing is written to Google Calendar. The plan covers every organisation at once (your time is one); the organisation filter only chooses what is shown. It holds still while you work and is made again when a task is ticked, a meeting lands, a setting changes, a task's time runs out with the task still open, or on a new day.
- **How it decides.** Tasks you fixed at a time stay there. The first free stretch of each working day is the protected block (one hour for the tasks of the Compliance project, unless changed), filled one task after another. Everything else goes in the earliest free time that holds it, in this order: due date (a task without one stands in by its section; Urgent counts as today), a due date that cannot move, Urgent, how often it slipped. A task of up to 1h 30m is never split; a longer one may be, in pieces of at least 45 minutes. A task that cannot be finished before its due date says "no room before Fri".
- **Today** shows "Your plan today" in place of "Tasks today": the rest of the working day in the order of the clock, meetings and tasks, each shaded in its organisation's colour. A task can be ticked there; its title opens it in Tasks.
- **Week** is a new view: the next 7 days (or the 7 after) as a calendar on a wide screen and as a list per day on a phone. Meetings are filled blocks, tasks are outlined blocks with a tick, the protected block's tasks have a dashed outline. An evening with nothing in it is folded into a thin break. Below it: tasks with no room before their date, tasks past their date, tasks off the calendar, and your working hours, working days and protected block (saved in `planner_settings`, so they hold on every device).
- **Tasks** have five new fields in the editor: Time needed (1h unless you say otherwise), Not before, On the calendar (placed automatically, at a fixed time, or not on the calendar), and "The due date cannot move". A task's row says when it is planned.

## Version 50

- **Moving a task by hand (Week, mouse or pen).** Drag a task block to another time or day; it snaps to a quarter of an hour and cannot be dropped in the past. Dropping it fixes the task at that time (the same "At a fixed time" as in the editor) and the rest of the plan is made again around it. A fixed block has an Unfix link that places it automatically again. Every one of these has an Undo. Escape cancels a drag. Meetings cannot be moved: the Desk does not write to your calendars.
- **Changing the time needed.** Drag the lower edge of a task block (a task that sits in one stretch); a task in several parts is changed in its editor.
- **Move, on a line of the plan (Today, and Week on a phone).** The next free times that hold the task, "Not before tomorrow" and "Not before next Monday" (the task stays placed automatically), "Pick a time…" (the editor), and "Place automatically again" for a task you fixed.
- The week grid is not redrawn while a block is in your hand.

## Version 51

- **A break between things.** The planner leaves a short break after every task and on both sides of a meeting or a task you fixed at a time: 5 minutes unless you change it (None, 5, 10, 15, 20 or 30) under Week, "Working hours and the protected block". Saved in `planner_settings.buffer_minutes`.

## Version 52

- **Light or dark.** "Theme" at the foot of the page, before Sign out, goes round Auto, Light and Dark. Auto follows the device, as before; Light and Dark hold in this browser whatever the device says (kept in the browser, so each device has its own choice). `theme.js` is loaded in the head so the choice is in place before the page is drawn; `style.css` has the dark colours once for the device and once for `data-theme="dark"`.

## Version 53

- **The task's line.** The project is a chip with its organisation's dot (in Tasks and Today it shows that project's tasks). The Plan button is gone from the line. When someone asked for the task the second line says so, the name in ink: "Leonard asked" from the author of the message the task was made from, "from Cole / Felipe Weekly" for a task out of a meeting, or what you typed as "Asked by" on the task page (`tasks.asked_by`).
- **The opened task** is two columns. Left: "Why this is on your list" (the message or meeting it came from, shown in full, and a fold with the conversation: the whole thread when the message is in one, otherwise the eight messages before it in the same channel or direct message, with "Show earlier messages"; read from the Desk's store when the fold is first opened), the Summary (rewritten in place), and Start it. Right: Due, Details (project, section, Urgent), then Done, "Open the task page" and Drop. Steps, notes, documents and history are on the task page.
- **Due.** A date box and chips (Today, Tomorrow, the next two working days, +1 week) change the due date; the planner places the task again by itself. Moving a date later counts as a slip and the note says which time it is, with Undo (Undo also takes the slip back). A due date marked "cannot move" is changed only after a red warning and a second click. The planned time and a stepper for the time needed sit under it.
- **Start it** replaces Plan and "tell the Desk what to do": Draft a reply, Create a doc, Create a sheet, Write a plan, then one box for the details. A reply is prepared as a draft; a plan goes to Work. The Desk cannot create a Google file yet: for a doc or a sheet it plans the content for you to paste, and says so.
- **The task page** is the editor laid out as a page. On top: Back, Mark done, Drop, Cancel, Save. Left: the name, why it is on your list, Summary, Notes, Steps, Start it. Right: Due (with not before, time needed, on the calendar, repeats), Details (project, section, asked by, Urgent; the organisation only for a new task, because a task stays in its organisation), the project, related open work, History (worked out from what the Desk knows: where it came from, its first due date and slips, the Desk's work on it, when it is planned). Below: Documents, what the Desk made for the task and the links you keep with it.
- **Urgent first.** In the planner an urgent task takes the next time that holds it, ahead of the protected block and of everything not urgent, which moves later.

## Version 54

- **Wider.** The page is up to 1680 px wide (it was 1240), so an opened task has room for its two columns. The task page follows.
- **The task's line:** the project chip sits on the line of the state and the date, just before the due date.
- **Start it** is a fold, closed until you open it, in the opened task and on the task page. It opens by itself while the Desk is preparing something there or has an answer waiting.
- **The opened task's actions** are one line: Done, Open task, Drop.

## Version 55

- **The Tasks list follows the calendar.** Its sections are Today, This week, Next week and Later, and a task sits where the planner has placed it: today's working day, the rest of this week (to Sunday), next week, or later (which also holds tasks that are off the calendar or found no room). Inside a section tasks are in the order of the calendar. The list rearranges by itself as the plan does. "Next 2-3 weeks" is gone.
- **No Section to choose.** The Section box is gone from the opened task and the task page. The section a task was given before is still stored (`tasks.horizon`) and still stands in for a due date when the planner ranks a task that has none; a new task counts as "this week". To push a task back use "Not before", Move, or a later due date; to bring it forward use a due date, Urgent, or drag it on the Week grid.

## Version 56

- **The Week view follows the calendar:** This week, Next week, and "The 2 weeks after" (weeks three and four, both on one page, with a heavier line where the second week starts). A week runs Monday to Sunday and shows your working days; days of this week that have passed are greyed and hold nothing (the Desk keeps meetings from today on), and a task cannot be dragged onto them.
- **The Tasks list** has one more section to match: Today, This week, Next week, In 3 to 4 weeks, Later.
- **The planner looks about four weeks ahead** (it was two) and no longer uses the old section of a task: a task without a due date stands in as four days from now, so those rank together, the oldest first. Urgent still counts as today.

## Version 57

- On a screen 1000 px wide or more the page keeps a 48 px margin on each side (it was 20), the task page too.

## Version 58

- **A new task straight from the calendar (Week, mouse or pen).** Click an empty place for a one-hour task that starts there (on the quarter of an hour), or drag down over an empty stretch to give it that length. The task page opens with the time filled in as "At a fixed time"; nothing is saved until you press Save, and Escape cancels the drag. Days and hours that have passed do nothing. On a phone each day's list ends with "Add a task for this day", which sets "Not before" that day and leaves the time to the planner.

## Version 59

- **Reminders while the Desk is open in a tab.** A meeting: ten minutes before, and again as it starts ("Starting now"). A planned task: as its time starts. They are your computer's own notifications; clicking one opens the meeting or the task in the Desk. Each is said once, whichever tab gets there first (kept in this browser for a day). With the Desk closed there are none: that needs push, which is not built. A tab in the background is only woken about once a minute, so "as it starts" means within about a minute and a half before.
- **Alerts at the foot of the page:** it says whether alerts are on, off or blocked in this browser. Off: click to turn them on. On: click to send a test. Blocked: click for how to allow them.

## Version 60

- **A chime with every alert.** The Desk plays its own short sound (two soft notes) with each reminder, and the test alert, because a browser may show its notifications without a sound. "Chime: on / off" at the foot of the page turns it off or back on (kept in this browser); turning it on plays it once. A browser only lets a page make sound after you have clicked or typed in it, so the chime works from your first click in the Desk after loading it.

## Version 61

Today is two columns on a wide screen. The main column is the day: Next up, Your plan today, How things stand. The
narrow column holds Quick capture, the inbox, Coming up, After your calls and Work in progress.

- A key date that is due tomorrow, due today or overdue is a bar above both columns, one bar per date, with Done and
  Add to plan. An overdue one is red and stays until it is marked done. Coming up lists the dates further out.
- After your calls: every card starts closed, one line with its count.
- In the plan (Today and the Week list) a meeting is a solid block in its organisation's colour with a calendar mark
  and its time range; a task is a light row with a tick. Every row carries a tag with the organisation's name. On the
  Week grid meetings are solid in the same way.

## Version 62

- Next up on Today is one short block: when, the meeting's title, Prep brief and Join. A brief you asked for folds below it.
- Coming up on Today lists only the open key dates of the next 7 days (those due tomorrow or sooner are the bars above).

## Version 63

- The summary at the top of a prep brief is shown as points when it holds three or more sentences (one point per
  sentence), or when the text itself has lines that start with "- ". One or two sentences stay a paragraph. This is
  done on the page; the meeting-prep function and the stored briefs are unchanged.

## Version 64

- "Why this is on your list" (opened task and task page) is tinted in the organisation's colour and laid out in rows
  with a hairline between them: where it was said with the link to it, the message with its day and time, the links
  kept on the task, then the conversation around it. "Start it" is light blue.
- Files attached to a Slack message are not stored by the Desk (`messages` has no column for them), so they cannot be
  listed yet.

## Version 65

- A web address written in a task's summary or notes is a link that opens in a new tab (shown as the site's name with an arrow).

## Version 66

- The opened inbox item (Inbox and Today), for items that wait on you and FYI: the message first, open, in the tinted
  rows of the opened task (where it was said and the link to it, the message, its links, the conversation around
  it); then "What it asks of you"; then one row of actions: Reply and the reactions, a hairline, Done, Make a task,
  Later, Dismiss. "Let the Desk start it" (Start and the instruction box) is folded, in light blue.
- Nothing opens by itself after Done or Later.

## Version 67

- The reply panel is laid out again: the label with where the reply goes, the text box, then one row with Send (the
  filled button), Copy and the link to the message. Hide is at the end, on the right.
- Prepare, in "tell the Desk what to do", is a filled blue button.

## Version 68

- Closing an opened inbox item also closes its reply or draft panel. What you typed is kept and comes back with Reply.

## Version 69

Key dates are called reminders everywhere, and have a view of their own.

- Reminders view (a tab after Projects, with a count of those due tomorrow, today or overdue): a quick-add line
  (what, the date, a repeat, the organisation, a project), then every open reminder soonest first in three groups
  (Due now, In the next two weeks, Later), tinted by organisation, each with Add to plan, Done, Edit and Remove.
- The same reminder on several dates (same organisation, project and words, ignoring a bracket at the end) is one
  line with its next date and "n more dates".
- A reminder can repeat every week, month or year (`key_dates.repeat`): marking it done adds the next one; Undo
  takes that back.
- Week: the reminders of each day sit in a row under the grid (and under each day's list on a phone). One that falls
  on a day the grid does not show goes to the last shown day before it; overdue ones sit on today.

## Version 70

- Projects list: a switch between "By organisation" (each project a card of its own under its organisation; quiet
  ones last, greyed, in a group that is open until you close it) and "What needs you first". A card names its kind,
  one line of where it stands, its topics as buttons and its next date. The reminders strip is gone from this page.
- Project page: two columns. Left: where it stands, open now, its own tasks, its topics (one line each; opening one
  shows the topic's own page in place), then The plan, Review, Notes and History folded. Right: the next three dates
  (each reminder once) with everything in a fold, and the update box. Add a task, Add a topic, See tasks and Edit
  are at the top.

## Version 71

- The project card follows the mockup: the name with its kind and a short state on one line, the one thing that
  matters most (why it needs you, else where it stands), its topics; on the right the next date and the open tasks.
  Each project is still a panel of its own. The title, the switch and Add a project share one row.

## Version 72

- Projects: the top row sits where the heading of every other page sits and its controls share one height; a card
  is a grid with fixed columns, so the next date, the count and the arrow line up; its sentence (the first one only)
  and its next date are one line each.
- Project page: a task is one plain line (tick, title, planned time and due date, Open task) and never opens in
  place; the Tasks box folds. Folds use the one chevron. A topic without reminders has no dates box.

## Version 73

- The add line of Reminders looks like the "Add a task" line: no panel, the same fields, a plain Add button.

## Version 76

- The reminder form (adding on a project page, editing anywhere) is a tinted panel with a title, white fields with
  a clear outline and the buttons on their own line: the reminder, then date, last day and repeat, the note, then
  the warning and the project.

## Version 77

- Every task shows its number: `#95` leads the second line of the task line, the opened task ends with "Task #95",
  and the task page is headed "Task #95". Typing `#95` in the search box finds it.
- "Why this is on your list" for a task from a meeting shows, under each source, the whole part of the note that
  covers it (`section` on the source entry, filled by the meeting-notes function): the section of the Granola note
  and the topic of your written notes, with bold kept and links as chips. The short quote is shown only when no
  section is kept.
- A task with sources of its own (`tasks.sources`: added from a call, or attached later by the meeting reader) gets
  the same block, led by "Discussed in a meeting". A task added from a call follow-up now stores its Granola note
  as a source.
- A task you type that is the same action as an open suggestion from your meetings is made from that suggestion
  (the `meeting` field of task-suggest): it keeps the meeting's sources and the suggestion closes on save.
  "Not this one" beside the source line sets it free before saving.

## Version 78

- "Create a doc" and "Create a sheet" in Start it now end in a real Google file. The run writes the content in its
  drafts (the format is sent with the plan note and again with Start); when it finishes, the page calls the
  `make-file` function, which makes the Doc or Sheet in your own Drive and puts its link on the run (Links) and on
  the task. This happens by itself when the page is open as the run finishes (remembered per task in the browser,
  `desk.make`); otherwise use the buttons.
- Every finished run with a result or drafts has "Make a Google Doc from this" and "Make a Google Sheet from
  this". One file per run and kind; nothing is shared.

## Version 79

- A collapsed task shows only its line: the plan panel is drawn inside the opened task and closes with it. Opening
  the task again shows the plan again.

## Version 80

- Your notes on a meeting: "Add notes" on an opened meeting and on Today's next meeting; once written they show as
  "Your notes" above the prep brief, with Edit. Kept on the meeting (`my_notes`, `my_notes_at`); the page may change
  only those two columns. What you type survives a redraw; a save that fails keeps the text and says so.
- The prep brief reads them (`meeting-prep`). When the notes changed after the brief was written, a line says so.
- The meeting line shows "Your notes"; search finds their text.
- Tested on a stub of the database with headless Chrome (desktop, phone, dark): no console errors.

## Version 81

- A prep brief that carries your Notion meeting log (`prep.log`) shows two boxes: "In your Notion log" (a link to the
  log and what is already written for this call) and "Add to the Notion log" (a checklist built from Raise, Still open
  and Bring, your own lines, Preview, and Add to Notion). Preview and Add call the `notes-agenda` function; only the
  Add to Notion button of the preview panel writes. Items in "Read for this" link to their page when they have an address.

## Version 86

- The Desk can ask for a second step when you sign in: a 6-digit code from an authenticator app. It is off until you
  add an app under "Second sign-in step" at the bottom of the page. Add a second app as a spare.
- Once it is on, the database and the functions refuse a session that has only given the password. Devices that were
  already signed in are asked for the code.

## Version 85

- The planner now places every task that has a due date before any task without one, soonest date first. Tasks
  without a date only get the time that is left, so they no longer take a slot a dated task needs to be on time.
- The protected block works the same way: a Compliance task with a date takes the block before one without, and a
  dated task from another project may use block time when that is what keeps it on time.

## Version 84

- An email with a deadline now shows its due date on the Inbox row, as promises already did. Mail the Desk marks
  as high stakes (a funder's grant report, payments at risk) shows the date in the loud colour even before it is late.

## Version 83

- Next up shows whatever comes next, a task or a call, whichever starts first. A task shows its time, length and
  project with Open; a call keeps Join, Prep brief and your notes. A call that has started shows under Now instead.
- Calls are drawn in their organisation's full colour on Now and Next up, as they already were in Your plan today.
- Now on a call also has Prep brief.

## Version 82

- No task is planned from 12:00 to 13:00 (lunch). Meetings and tasks you fixed at a time may still sit there.
- Today opens with Now: the task the plan has for this moment, with Done, Open and Push. When nothing is running it
  says what comes next, and offers Push when the next task starts within the hour.
- Push keeps the next hour free (to the quarter hour) for the work you are in. The running task and everything after
  it move later, in the usual order (urgent first, then by date); what no longer fits today goes to the next working
  day. Push again for one more hour; End push makes the plan again from now; Undo is on the toast. Meetings and
  fixed tasks do not move. Pushes are saved in `planner_settings.holds`, so the phone and the computer agree.

## Releasing a change

Raise the number in `index.html` (the `desk-version` tag and the `?v=` on each file) with every change. Browsers keep the old files for up to ten minutes otherwise. The page shows its version at the bottom.

## Rules

- Anything that comes from a message is written to the page as text, never as HTML.
- No third-party scripts, fonts or trackers.
- No secrets here, ever.
