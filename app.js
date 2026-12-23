// Desk page. Reads items from the Desk's database and shows them; nothing else.
// Everything that comes from a message is written with textContent, never as HTML.
(function () {
  "use strict";

  var cfg = window.DESK_CONFIG;
  var F = window.DeskFormat;
  var DOCS_NOTICES = "comments-noreply@docs.google.com";
  var versionTag = document.querySelector('meta[name="desk-version"]');
  var VERSION = versionTag ? versionTag.content : "?";
  var sb = window.supabase.createClient(cfg.url, cfg.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  var SPACES = [
    { id: "all", label: "All" },
    { id: "metaculus", label: "Metaculus" },
    { id: "cea", label: "CEA" },
    { id: "personal", label: "Personal" },
  ];
  var VIEWS = [
    { id: "today", label: "Today" },
    { id: "inbox", label: "Inbox" },
    { id: "tasks", label: "Tasks" },
    { id: "week", label: "Week" },
    { id: "work", label: "Work" },
    { id: "projects", label: "Projects" },
    { id: "reminders", label: "Reminders" },
    { id: "meetings", label: "Meetings" },
    { id: "notes", label: "Notes" },
    { id: "links", label: "Links" },
  ];
  var DAY = 24 * 60 * 60 * 1000;
  var SEEN_KEY = "desk.runs-seen";

  // Finished runs you already opened, kept for this browser session only.
  function readSeen() {
    try {
      var v = JSON.parse(sessionStorage.getItem(SEEN_KEY) || "{}");
      return v && typeof v === "object" ? v : {};
    } catch (_) { return {}; }
  }

  var state = {
    items: [],
    tasks: [],
    meetings: [],
    plan: null,        // when each open task can be done; made again in every redraw (see the planner)
    planSettings: null, // your working hours and the protected block; null until read, then the saved row
    planAnchor: null,  // { at, sig }: the moment the current plan was made from
    planForm: null,    // the settings form of the Week view, kept between redraws
    planSettingsOpen: false,
    weekPage: 0,       // 0: this week, 1: next week, 2: the two weeks after, on one page
    wkDrag: false,     // true while a task block is being dragged on the week grid
    wkShown: 0,
    moveOpen: null,    // "taskId:start" of the plan line whose Move choices are open
    dueAsk: null,      // { id, to }: a due date that cannot move is about to be changed
    sumEdit: null,     // { id, text } while a task's summary is being rewritten in place
    meetNotes: {},     // meeting id -> { text, saving, error } while your notes for that meeting are being written
    startIt: {},       // task id -> { kind, text, error }: what you chose under Start it
    startOpen2: {},    // task ids whose Start it fold you opened (true) or closed (false)
    ctx: {},           // item id -> { loading, rows, mode, error }: the conversation around its message
    ctxOpen: {},       // item ids whose conversation fold is open
    ctxMore: {},       // item ids for which earlier messages were asked for
    notes: [],
    openNotes: {},    // ids of long notes you opened in full
    noteAsk: null,    // id of the note you are being asked about deleting
    noteEdit: null,   // { id, node } while a note is being edited in place
    links: [],        // the quick links, ordered by organisation, position and id
    linksEditing: false, // the Edit toggle of the Links view
    linkEdit: null,   // { id, node } while a link is being edited in place
    linkAsk: null,    // id of the link you are being asked about removing
    sectionEdit: null, // { space, name, node } while a section of links is being renamed in place
    linkSpace: null,  // the organisation you last added a link for in this session
    linkBusy: false,  // an add is on its way
    noteSpace: null,  // the organisation you last saved a note for in this session
    openInbox: {},    // inbox sections you closed (false) or opened (true); all start open
    openMeetings: {}, // ids of meetings whose details you opened
    openProject: null, // the project whose page is open on the Projects tab ("unsorted" for the Unsorted card)
    changes: [],      // the change log of the last 14 days
    changesAll: false, // "Show all" is on in the What changed strip
    log: {},          // project id -> { rows, loading, error }: the whole log of a project, loaded when its page is first opened
    fix: null,        // { id, where, text, error } while a change line is being corrected
    keyDates: [],     // proposed and open reminders, and the ones done in the last 30 days
    remForm: null,    // the quick-add line of the Reminders view: { text, date, repeat, space, about, error, saving }
    remOpen: {},      // series key -> true while the other dates of a repeating reminder are listed
    openTopic: {},    // topic id -> true while its page is open inside its parent's page
    projFold: {},     // "project id:part" -> true while that folded part of a project page is open
    kdForm: null,     // { pageId, date, last, text, note, warn, about, error, saving } while a reminder is being added
    kdEdit: null,     // { id, date, last, text, note, warn, about, error, saving } while a reminder is being edited
    kdAsk: null,      // id of the reminder you are being asked about removing
    kdMore: {},       // ids of reminders whose More you opened on Today
    kdDone: {},       // project pages whose Done fold you opened
    kdAll: false,     // "Show all" is on in the Reminders list of the Projects tab
    addLine: null,    // { pageId, projectId, date, text, error, saving } while a line is being added
    upd: {},          // project page id -> { text, date, about, error, saving }: the Add an update box
    updEdit: null,    // { id, pageId, text, date, error, saving } while one of your updates is edited in place
    updAsk: null,     // id of one of your updates you are being asked about removing
    refresh: {},      // project page id -> { busy, again, rest, scratch, error }: its standing is being rewritten, or the last try failed
    openTasks: {},    // ids of tasks you expanded in the list
    openItems: {},    // ids of inbox items and suggestions you opened in their list
    openSteps: {},    // ids of tasks whose Steps fold you opened (kept for this page session only)
    sourceItems: {},  // id -> the inbox item a task was made from, when it is not among the loaded items (closed or older)
    openSections: { today: true, week: true, next: false, after: false, later: false }, // task sections you opened or closed
    folds: {},        // the fixed folds (tray, Later, Closed, Decisions, ...) you opened
    query: "",        // what is typed in the search box
    reviewing: {},    // ids of plans whose review is running
    doneSuggestions: {}, // review suggestions that became tasks this session, keyed by plan id and text
    projects: [],
    covers: [],       // the written review of how things stand, one row per organisation
    starts: [],       // prepared steps (and draft replies) for items and tasks
    runs: [],         // the Desk doing a task in the background (newest 50)
    runOpen: {},      // run ids whose card you opened in Work
    runAct: {},       // run ids whose Activity fold you opened
    runEvents: {},    // run id -> { rows, loading, error, stamp }
    runBusy: {},      // "run:ID" / "task:ID" -> the call on its way (plan, rewrite, start, answer, stop, discard)
    runMsg: {},       // "run:ID" / "task:ID" -> the plain error from the last call
    runHist: {},      // run ids whose "Earlier answers" fold you opened
    runAsk: {},       // runs where you are being asked about discarding
    runGone: {},      // run id -> when you discarded it, so an older load does not bring it back
    runSeen: readSeen(), // finished runs you opened in this browser session
    planOpen: {},     // task ids whose plan panel is open
    covering: {},     // organisations whose review is being written
    prepping: {},     // meeting ids whose prep brief is being written
    prepErr: {},      // meeting id -> the plain error from the last prep try
    agenda: {},       // meeting id -> { rows, own, busy, error, preview, done, added, date }: the "Add to the Notion log" box of a prep brief
    starting: {},     // "item:7" / "task:3" while Start is preparing
    startOpen: {},    // starts whose panel you opened
    startAsk: {},     // starts where you are being asked about writing it again
    startHold: {},    // ids of starts with a save on its way
    copied: {},       // starts whose draft was just copied
    ins: {},          // "item:7" / "task:3" -> { text, busy, answer, error, addr, addrError }: the Tell the Desk what to do box
    does: {},         // start id -> what the Desk said it will do ("What this does"), kept while the page is open
    fwd: {},          // start id -> { phase: loading | ready | failed, to, note, reason, error }: who a prepared forward would go to
    replyNew: {},     // "item:7" -> true while a reply you write yourself has its panel open but no start yet (made by the first save)
    replyAsk: {},     // "item:7" -> true while you are asked whether a prepared forward may be replaced by a reply
    replyMake: {},    // "item:7" -> the save that makes the start for a reply you wrote, while it is on its way
    replyBusy: {},    // "item:7" -> true while a start is being emptied for a new reply
    sendFlow: {},     // "item:7" -> { phase: checking | confirm | blocked | failed | sending, text, to, reason, error } while a reply is being sent
    sent: {},         // start id -> { at, to } for replies sent from this page (a load also brings sent_at)
    reacted: {},      // item id -> { emoji name: true }: what you reacted with in Slack (from sent_messages, plus what the function just confirmed)
    reactFresh: {},   // item id -> { emoji name: true }: reactions the function confirmed in this page session, kept so a load cannot lose them
    reactBusy: {},    // "7:eyes" -> true while that reaction is on its way
    reactErr: {},     // item id -> the plain error from the last reaction that failed
    reactOff: {},     // space -> true once the Desk learned that reactions are not turned on for that workspace (this page session only)
    reactNote: {},    // item id -> true after a check mark was confirmed: the item closes when Slack reports it
    fresh: { starts: {}, covers: {}, runs: {}, preps: {}, meetNotes: {} }, // rows just received from a function, kept until a load has them too
    followups: [],    // the proposals after your calls (call_followups of the last 7 days)
    deskOpen: {},     // inbox item id -> true while its "Let the Desk start it" fold is open
    callOpen: {},     // follow-up id -> true/false once you opened or closed its card (cards start closed)
    callWork: {},     // follow-up id -> "run" | "all" | "rest" while the function or a batch is on its way
    callProp: {},     // "followup:proposal" -> true while that proposal is being added or dismissed
    callLocal: {},    // "followup:proposal" -> { fid, pid, state, ref }: what you just decided, kept until a load has it too
    callErr: {},      // follow-up id -> the plain error from the last try
    callNote: {},     // follow-up id -> what the function said the last time it ran
    callPick: {},     // "followup:proposal" -> the project you chose for an update that had none
    people: {},   // "space:userId" -> { name, is_vip, is_key }
    channels: {}, // "space:channelId" -> { name, kind }
    accounts: {}, // space -> { slack_url }
    filter: readPref("desk.space", "all"),
    view: "today", // the page always opens on Today; today | inbox | tasks | work | projects | meetings | notes | links
    taskMode: readPref("desk.task-mode", "list"), // list | days
    project: null, // show only this project's tasks
    seen: null,   // ids already shown, to tell which waiting items are new
    loading: false,
    reloadTimer: null,
    channel: null,
  };

  function $(id) { return document.getElementById(id); }

  // The first element for a selector that is in the view being shown (the same card can also sit in a hidden view).
  function onPage(selector) {
    var all = document.querySelectorAll(selector);
    for (var i = 0; i < all.length; i++) if (!all[i].closest("[data-view][hidden]")) return all[i];
    return null;
  }

  function readPref(key, fallback) {
    try { return localStorage.getItem(key) || fallback; } catch (_) { return fallback; }
  }
  function writePref(key, value) {
    try { localStorage.setItem(key, value); } catch (_) { /* private mode: keep it in memory only */ }
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  // ---------- The design system: organisation bars, rows, attention groups, bars ----------
  // See the comment at the top of style.css. The left edge of a row belongs to its organisation's colour only;
  // what needs you is said in the state text or a pill. Every row has the same cells, so rows line up in their list.

  var ORGS = { metaculus: true, cea: true, personal: true };

  // The organisation bar on the left edge, with the organisation's name for screen readers.
  function orgMark(node, space, holder) {
    if (!ORGS[space]) return node;
    node.classList.add("org", "org-" + space);
    var name = el("span", "sr-only org-name", spaceLabel(space) + ": ");
    var into = holder || node;
    into.insertBefore(name, into.firstChild);
    return node;
  }

  // A small dot in the organisation's colour, shown before its name.
  function orgDot(space) {
    var dot = el("span", "org-dot org-" + space);
    dot.setAttribute("aria-hidden", "true");
    return dot;
  }

  // A row: [check] title and one quiet line, state, date, count, actions, chevron.
  function makeRow(tag, className, space) {
    var node = el(tag || "div", "row " + className);
    var head = el("div", "row-head");
    var main = el("div", "row-main");
    var meta = el("div", "row-meta");
    var r = {
      node: node, head: head, main: main, meta: meta,
      state: el("div", "row-state"), date: el("div", "row-date"), count: el("div", "row-count"), acts: el("div", "row-acts"),
      chev: el("span", "row-chev"),
    };
    r.chev.setAttribute("aria-hidden", "true");
    meta.appendChild(r.state);
    meta.appendChild(r.date);
    meta.appendChild(r.count);
    meta.appendChild(r.acts);
    head.appendChild(main);
    head.appendChild(meta);
    head.appendChild(r.chev);
    node.appendChild(head);
    orgMark(node, space, main);
    return r;
  }

  // The one quiet line under a row's title: its parts are separated by a dot.
  function rowSub(r, parts) {
    var sub = el("p", "row-sub");
    parts.forEach(function (x) {
      if (x === null || x === undefined || x === "") return;
      sub.appendChild(typeof x === "string" ? el("span", null, x) : x);
    });
    r.main.appendChild(sub);
    return sub;
  }

  // A row that opens in place: the title is the button, a click on the row (not on one of its controls) does the same.
  function rowOpens(r, title, isOpen, toggle) {
    r.node.classList.add("opens");
    if (isOpen) r.node.classList.add("is-open");
    title.setAttribute("aria-expanded", isOpen ? "true" : "false");
    r.head.addEventListener("click", function (event) {
      var inner = event.target.closest("input, a, select, textarea, label, button:not(.row-title)");
      if (inner && r.head.contains(inner)) return;
      toggle(event);
    });
  }

  // State text in one of the three looks: "now" (red), "soon" (amber), "" (normal) or "quiet" (muted).
  function stateText(text, tone, className) {
    return el("span", "st" + (tone ? " att-" + tone : "") + (className ? " " + className : ""), text);
  }

  function pill(text, tone, className) {
    return el("span", "pill" + (tone ? " att-" + tone : "") + (className ? " " + className : ""), text);
  }

  // Bars and quiet groups remember whether you opened them, in this browser.
  function barOpen(key, fallback) {
    try {
      var v = localStorage.getItem("desk.bar." + key);
      return v === null ? fallback : v === "1";
    } catch (_) { return fallback; }
  }
  function setBar(key, open) {
    try { localStorage.setItem("desk.bar." + key, open ? "1" : "0"); } catch (_) { /* private mode: not remembered */ }
  }

  // A one-line collapsible bar: chevron, title, a short state or time, a count. Returns { box, head, body }.
  function makeBar(key, title, count, extra, fallback, className) {
    var box = el("details", "bar" + (className ? " " + className : ""));
    box.setAttribute("data-bar", key);
    var head = el("summary", "bar-head");
    head.appendChild(el("span", "bar-name", title));
    if (extra) head.appendChild(extra);
    head.appendChild(el("span", "count", count === null || count === undefined ? "" : String(count)));
    box.appendChild(head);
    var body = el("div", "bar-body");
    box.appendChild(body);
    box.open = needles.length ? true : barOpen(key, fallback);
    head.addEventListener("click", function () { if (!needles.length) setBar(key, !box.open); });
    return { box: box, head: head, body: body };
  }

  // An attention group: "Needs you" (red label), "Active", or "Quiet" (muted, folded when it has more than 5 rows).
  function attnGroup(level, name, count, key) {
    var quiet = level === "quiet";
    var box = el(quiet ? "details" : "div", "grp grp-" + level);
    box.setAttribute("data-attn", level);
    var head = el(quiet ? "summary" : "div", "grp-head");
    head.appendChild(el("h3", "grp-name", name));
    head.appendChild(el("span", "count", String(count)));
    box.appendChild(head);
    var body = el("div", "rows");
    box.appendChild(body);
    if (quiet) {
      box.open = needles.length ? true : barOpen("quiet-" + key, count <= 5);
      head.addEventListener("click", function () { if (!needles.length) setBar("quiet-" + key, !box.open); });
    }
    return { box: box, body: body };
  }

  // ---------- Formatting ----------

  function ago(iso) {
    if (!iso) return "";
    var then = new Date(iso);
    var mins = Math.round((Date.now() - then.getTime()) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return mins + " min ago";
    if (mins < 24 * 60) return Math.round(mins / 60) + " h ago";
    var time = then.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (mins < 48 * 60) return "yesterday " + time;
    return then.toLocaleDateString([], { day: "numeric", month: "short" }) + " " + time;
  }

  function until(iso) {
    var d = new Date(iso);
    var sameDay = d.toDateString() === new Date().toDateString();
    var time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return sameDay ? "today " + time : d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }) + " " + time;
  }

  function spaceLabel(id) {
    for (var i = 0; i < SPACES.length; i++) if (SPACES[i].id === id) return SPACES[i].label;
    return id;
  }

  function isEmail(item) {
    return !!item.messages && item.messages.source === "gmail";
  }

  function isDocNotice(item) {
    return isEmail(item) && item.messages.author_id === DOCS_NOTICES;
  }

  function myEmail(item) {
    var account = state.accounts[item.space];
    return account && account.email ? account.email : "";
  }

  // Sends a Google link to the right account when the browser is signed in to several.
  function withAccount(url, item) {
    var email = myEmail(item);
    if (!url || !email) return url;
    return url + (url.indexOf("?") >= 0 ? "&" : "?") + "authuser=" + encodeURIComponent(email);
  }

  function docNotice(item) {
    if (!isDocNotice(item)) return null;
    var doc = F.parseDocNotice(item.messages.subject, item.messages.body, myEmail(item));
    return doc.comments.length ? doc : null;
  }

  function authorLabel(item) {
    var m = item.messages || {};
    if (isEmail(item)) return String(m.author_name || m.author_id || "Someone").replace(/\s*\((Google [A-Za-z]+)\)\s*$/, "");
    var p = state.people[item.space + ":" + m.author_id];
    return (p && p.name ? p.name : "Someone") + (p && p.is_vip ? " ★" : "");
  }

  function whereLabel(item) {
    var m = item.messages || {};
    if (isEmail(item)) {
      var app = /\((Google [A-Za-z]+)\)\s*$/.exec(m.author_name || "");
      return isDocNotice(item) && app ? app[1] + " comment" : "Email";
    }
    if (m.channel_type === "im") return "Direct message";
    if (m.channel_type === "mpim") return "Group message";
    var c = state.channels[item.space + ":" + m.channel_id];
    return "#" + (c && c.name ? c.name : "channel");
  }

  // Opens the thread in the right Google account, whichever accounts the browser is signed in to.
  function gmailLink(item) {
    var m = item.messages || {};
    var account = state.accounts[item.space];
    if (!account || !account.email || !m.channel_id || !/^[0-9a-f]+$/i.test(m.channel_id)) return null;
    return "https://mail.google.com/mail/?authuser=" + encodeURIComponent(account.email) + "#all/" + m.channel_id;
  }

  function fromNotes(item) {
    return item.origin === "notes";
  }

  // What an item from meetings rests on: one entry per place it was written down
  // (the written notes, Granola), each with its own words and link.
  function sourcesOf(item) {
    var list = Array.isArray(item.sources) ? item.sources.filter(function (x) { return x && x.label; }) : [];
    if (!list.length && (item.source_label || item.quote)) {
      list = [{ label: item.source_label || "Meeting notes", url: item.source_url, quote: item.quote, meeting_on: item.meeting_on }];
    }
    return list;
  }

  function isGranola(source) {
    return /^granola\b/i.test(String(source.label || ""));
  }

  // v77: a task's own meeting sources (tasks.sources): where it was discussed, for a task that was not made from a
  // suggestion (typed by hand, or added from a call). Same shape as an item's sources.
  function ownSources(task) {
    return task && Array.isArray(task.sources) ? task.sources.filter(function (x) { return x && x.label; }) : [];
  }

  // Those sources as a stand-in item, so they are drawn exactly as a suggestion's are. Null when the task has none.
  function taskMeeting(task) {
    var own = ownSources(task);
    return own.length ? { id: null, space: task.space, origin: "notes", kind: "todo", title: task.title, summary: task.context, sources: own } : null;
  }

  // v77: the number of a task, to refer to it: "#95".
  function taskNo(task) {
    return task && task.id !== null && task.id !== undefined ? "#" + task.id : "";
  }

  function meetingDay(value) {
    return value ? new Date(value + "T12:00:00").toLocaleDateString([], { day: "numeric", month: "short" }) : null;
  }

  // One link per source that has one.
  function sourceLinks(item) {
    if (!fromNotes(item)) {
      var one = sourceLink(item);
      return one ? [one] : [];
    }
    var seen = {};
    var links = [];
    sourcesOf(item).forEach(function (x) {
      var href = x.url ? F.safeUrl(x.url) : null;
      if (!href || seen[href]) return;
      seen[href] = true;
      links.push({ href: href, label: isGranola(x) ? "Open Granola" : "Open notes", name: x.label });
    });
    return links;
  }

  function sourceLink(item) {
    if (fromNotes(item)) return sourceLinks(item)[0] || null;
    var doc = docNotice(item);
    if (doc && doc.fileUrl) return { href: withAccount(doc.fileUrl, item), label: "Open file" };
    if (isEmail(item)) {
      var g = gmailLink(item);
      return g ? { href: g, label: "Open in Gmail" } : null;
    }
    var s = slackLink(item);
    return s ? { href: s, label: "Open in Slack" } : null;
  }

  function onAndroid() {
    return /Android/i.test(navigator.userAgent || "");
  }

  function slackLink(item) {
    var m = item.messages || {};
    var account = state.accounts[item.space];
    if (!account || !account.slack_url || !m.channel_id || !m.ts) return null;
    var base;
    try { base = new URL(account.slack_url); } catch (_) { return null; }
    if (base.protocol !== "https:" || !/\.slack\.com$/.test(base.hostname)) return null;
    var link = "https://" + base.hostname + "/archives/" + encodeURIComponent(m.channel_id) + "/p" + String(m.ts).replace(".", "");
    if (m.thread_ts && m.thread_ts !== m.ts) {
      link += "?thread_ts=" + encodeURIComponent(m.thread_ts) + "&cid=" + encodeURIComponent(m.channel_id);
    }
    // v76: on an Android phone the web address opened the browser, and Slack's own slack:// address
    // can only open a channel. So the same message address is handed straight to the Slack app, which
    // opens the message or its thread; without the app, the browser opens it as before.
    if (onAndroid()) {
      return "intent://" + link.slice("https://".length) + "#Intent;scheme=https;package=com.Slack;S.browser_fallback_url=" + encodeURIComponent(link) + ";end";
    }
    return link;
  }

  // ---------- Which list an item belongs to ----------

  function bucket(item) {
    var home = item.lane === "waiting" ? "waiting" : item.lane === "commitment" ? (item.kind === "decision" ? "decision" : "commit") : "look";
    if (item.status === "open") return home;
    if (item.status === "snoozed") {
      if (item.snooze_until && new Date(item.snooze_until).getTime() > Date.now()) return "later";
      return home; // its time has come
    }
    return "closed";
  }

  // When the thing happened: the message's time, or else when the Desk made the item.
  function stamp(item) {
    var t = Date.parse((item.messages && item.messages.occurred_at) || item.created_at);
    return isNaN(t) ? 0 : t;
  }

  function newest(a, b) {
    return stamp(b) - stamp(a);
  }

  // ---------- Search ----------

  // Lower case with accents removed, so "Sao" finds "São".
  function plain(text) {
    return String(text === undefined || text === null ? "" : text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  var needles = []; // the words typed in the search box, for the draw in progress

  // True when every typed word appears somewhere in the given pieces of text.
  function hit(parts) {
    if (!needles.length) return true;
    var text = plain(parts.filter(function (x) { return x !== undefined && x !== null && x !== ""; }).join(" \n "));
    return needles.every(function (w) { return text.indexOf(w) >= 0; });
  }

  function itemParts(item) {
    var parts = [item.title, item.summary, item.reason, item.theme, item.owed_to];
    if (item.messages) {
      var m = item.messages;
      parts.push(authorLabel(item), whereLabel(item), m.subject, m.body);
    }
    sourcesOf(item).forEach(function (x) { parts.push(x.label, x.quote, x.detail, x.heading, x.section); });
    return parts;
  }

  function taskParts(task) {
    var parts = [task.title, task.context, task.notes, projectName(task), task.asked_by, taskNo(task)];
    ownSources(task).forEach(function (x) { parts.push(x.label, x.quote, x.detail, x.heading, x.section); });
    if (task.urgent && task.status === "open") parts.push("urgent");
    (Array.isArray(task.steps) ? task.steps : []).forEach(function (x) { parts.push(x && x.text); });
    (Array.isArray(task.links) ? task.links : []).forEach(function (x) { parts.push(x && x.label); });
    // The message the task was made from, as for the item itself.
    var from = sourceItemOf(task.source_item_id);
    if (from) parts = parts.concat(itemParts(from));
    return parts;
  }

  function planParts(p) {
    var review = p.review && typeof p.review === "object" ? p.review : {};
    var parts = [p.name, p.what, p.next_step, p.depends_on, p.people, p.tools, p.standing];
    (Array.isArray(review.next_steps) ? review.next_steps : []).forEach(function (x) { parts.push(x); });
    (Array.isArray(review.suggested_tasks) ? review.suggested_tasks : []).forEach(function (x) { parts.push(x); });
    return parts;
  }

  function meetingParts(m) {
    var parts = [m.title, m.brief, m.my_notes];
    var prep = prepOf(m);
    if (prep && prep.summary) parts.push(prep.summary);
    prepLines(prep).forEach(function (x) { parts.push(x.text, x.why); });
    (Array.isArray(m.attendees) ? m.attendees : []).forEach(function (a) { if (a) parts.push(personName(a)); });
    openOwed(m).forEach(function (o) { parts.push(o.title); });
    return parts;
  }

  function clearSearch() {
    clearTimeout(state.searchTimer);
    state.query = "";
    $("search").value = "";
  }

  // ---------- Rendering ----------

  function button(label, className, onClick) {
    var b = el("button", className, label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  function linkTo(href, label, className) {
    var a = el("a", className, label);
    a.href = href;
    // An address handed to an app (intent:) goes from this tab; a new tab would stay open and empty.
    if (!/^intent:\/\//.test(href)) a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  }

  // v65: a paragraph of your own text (a task's summary or notes) in which web addresses are links that open.
  function linkedText(className, text) {
    var node = el("p", className);
    var str = String(text === undefined || text === null ? "" : text);
    var re = /https?:\/\/[^\s<>"']+/g;
    var last = 0, m;
    while ((m = re.exec(str))) {
      var raw = m[0].replace(/[.,;:!?)\]]+$/, "");
      var href = F.safeUrl(raw);
      if (!href) continue;
      if (m.index > last) node.appendChild(document.createTextNode(str.slice(last, m.index)));
      var a = linkTo(href, F.host(href) + " \u2197", "chip");
      a.title = href;
      node.appendChild(a);
      last = m.index + raw.length;
      re.lastIndex = last;
    }
    if (last < str.length) node.appendChild(document.createTextNode(str.slice(last)));
    return node;
  }

  function appendTokens(parent, tokens) {
    tokens.forEach(function (t) {
      if (t.t === "link") {
        var a = linkTo(t.href, (t.v || F.host(t.href)) + " ↗", "chip");
        a.title = F.host(t.href);
        parent.appendChild(a);
      } else if (t.t === "bold") parent.appendChild(el("strong", null, t.v));
      else if (t.t === "italic") parent.appendChild(el("em", null, t.v));
      else if (t.t === "code") parent.appendChild(el("code", null, t.v));
      else if (t.t === "mention") parent.appendChild(el("span", "mention", t.v));
      else parent.appendChild(document.createTextNode(t.v));
    });
  }

  function appendBlocks(parent, blocks) {
    blocks.forEach(function (lines) {
      var p = el("p", "para");
      lines.forEach(function (tokens, i) {
        if (i) p.appendChild(document.createElement("br"));
        if (tokens.quote) {
          var q = el("span", "quoted");
          appendTokens(q, tokens);
          p.appendChild(q);
        } else {
          appendTokens(p, tokens);
        }
      });
      parent.appendChild(p);
    });
  }

  // What you see when a fold is open. Every fold uses this one box, so open content always looks the same.
  function foldIn(details) {
    var box = el("div", "fold-body");
    details.appendChild(box);
    return box;
  }

  // The places drawn as separate cards with labelled boxes when opened: the Inbox, the Tasks list and the Today blocks that hold
  // inbox items and tasks.
  function isCard(where) {
    return where === "inbox" || where === "tasks" || where === "today" || where === "week";
  }

  // A labelled box inside an opened inbox item, task or project (the card layout). The text is the small label on top; null when the
  // box holds a fold whose own summary line is the label. Only used where the place is a card place or the Projects list.
  function sect(text, className) {
    var b = el("div", "sect" + (className ? " " + className : ""));
    if (text) b.appendChild(el("p", "sect-label", text));
    return b;
  }

  // A Google Docs, Sheets or Slides notice: the file, each comment, and a link to it. Nothing else.
  function docView(item, doc) {
    var box = el("details", "message doc");
    box.appendChild(el("summary", null, doc.comments.length === 1 ? "1 comment" : doc.comments.length + " comments"));
    var inner = foldIn(box);
    inner.appendChild(el("p", "file", doc.file));
    doc.comments.forEach(function (c) {
      var one = el("div", "comment");
      var head = el("p", "comment-head", c.author);
      if (c.anchor) head.appendChild(el("span", "anchor", " on \u201c" + c.anchor + "\u201d"));
      one.appendChild(head);
      appendBlocks(one, F.emailBlocks(c.text));
      if (c.url) one.appendChild(linkTo(withAccount(c.url, item), "Open comment ↗", "chip"));
      inner.appendChild(one);
    });
    return box;
  }

  // The message itself, cleaned up, behind a fold. Emails lose quoted history, signature and footer;
  // "Show everything" brings the full text back.
  function originalView(item) {
    var m = item.messages;
    var more = el("details", "message");
    more.appendChild(el("summary", null, item.lane === "commitment" ? "What you wrote" : isEmail(item) ? "Original email" : "Original message"));
    var inner = foldIn(more);
    var body = el("div", "body");
    if (!isEmail(item)) {
      appendBlocks(body, F.slackBlocks(m.body, {
        me: (state.accounts[item.space] || {}).slack_user_id || "",
        person: function (id) { var p = state.people[item.space + ":" + id]; return p && p.name ? p.name : null; },
        channel: function (id) { var c = state.channels[item.space + ":" + id]; return c && c.name ? c.name : null; },
      }));
      inner.appendChild(body);
      return more;
    }
    if (m.subject) inner.appendChild(el("p", "subject", m.subject));
    var cleaned = F.cleanEmail(m.body);
    appendBlocks(body, F.emailBlocks(cleaned.text));
    inner.appendChild(body);
    if (cleaned.cut) {
      var full = el("p", "body raw", cleaned.full);
      full.hidden = true;
      var toggle = button("Show everything", "quiet", function () {
        full.hidden = !full.hidden;
        body.hidden = !full.hidden;
        toggle.textContent = full.hidden ? "Show everything" : "Show the short version";
      });
      inner.appendChild(full);
      inner.appendChild(toggle);
    }
    return more;
  }

  function dueLabel(day) {
    if (!day) return null;
    var due = new Date(day + "T12:00:00");
    var today = new Date(); today.setHours(12, 0, 0, 0);
    var days = Math.round((due.getTime() - today.getTime()) / DAY);
    if (days < 0) return { text: "Overdue since " + due.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }), late: true };
    if (days === 0) return { text: "Due today", late: true };
    if (days === 1) return { text: "Due tomorrow", late: false };
    return { text: "Due " + due.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }), late: false };
  }

  function taskFor(item) {
    for (var i = 0; i < state.tasks.length; i++) if (state.tasks[i].source_item_id === item.id) return state.tasks[i];
    return null;
  }

  // The inbox item a task was made from: among the loaded items, or else among the extra ones fetched for the tasks
  // (a closed or older item is not in the main list). Null when it is gone.
  function sourceItemOf(id) {
    if (id === null || id === undefined) return null;
    for (var i = 0; i < state.items.length; i++) if (String(state.items[i].id) === String(id)) return state.items[i];
    return state.sourceItems[id] || null;
  }

  // What an item rests on, behind one fold: the words of the meeting notes, a Google Docs comment notice, or the
  // original message. Null when it has none (typed by hand, or notes without a quote) so nothing empty is drawn.
  // The same fold is used under an opened inbox item and under an opened task made from it.
  // v77: one line of a note with what it holds kept: bold, and links as chips. Written as text, never as markup.
  function noteInline(parent, text) {
    var str = String(text)
      .replace(/<link-preview\b[^>]*\bsource="([^"]+)"[^>]*\/?>/g, "$1")
      .replace(/<\/?[a-z][^>]*>/gi, "");
    var re = /\*\*([^*\n]+)\*\*|\[([^\]\n]*)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<>"')\]]+)/g;
    var last = 0, m;
    while ((m = re.exec(str))) {
      if (m.index > last) parent.appendChild(document.createTextNode(str.slice(last, m.index)));
      var end = m.index + m[0].length;
      if (m[1] !== undefined) {
        parent.appendChild(el("strong", null, m[1]));
      } else {
        var raw = m[3] || m[4].replace(/[.,;:!?]+$/, "");
        if (!m[3]) end = m.index + raw.length;
        var href = F.safeUrl(raw);
        var name = m[2] ? m[2].replace(/[*_`\\]/g, "").trim() : "";
        if (href) {
          var a = linkTo(href, (name && !/^https?:/i.test(name) ? name : F.host(href)) + " \u2197", "chip");
          a.title = href;
          parent.appendChild(a);
        } else parent.appendChild(document.createTextNode(str.slice(m.index, end)));
      }
      last = end;
      re.lastIndex = end;
    }
    if (last < str.length) parent.appendChild(document.createTextNode(str.slice(last)));
  }

  // v77: the whole part of a note that a source keeps, line by line, list items indented as they are in the note.
  function noteBlock(text) {
    var box = el("div", "note-part");
    var lead = function (l) {
      var n = 0;
      for (var i = 0; i < l.length; i++) { if (l[i] === "\t") n += 4; else if (l[i] === " ") n += 1; else break; }
      return n;
    };
    var lines = String(text || "").split("\n").filter(function (l) { return l.trim(); });
    var widths = [];
    lines.forEach(function (l) { var w = lead(l); if (widths.indexOf(w) < 0) widths.push(w); });
    widths.sort(function (a, b) { return a - b; });
    lines.forEach(function (l) {
      var t = l.trim();
      var h = /^#{1,6}\s+(.*)$/.exec(t);
      var li = /^(?:[-*+\u2022]|\d+[.)])\s+(.*)$/.exec(t);
      var p = el("p", "nl nl-d" + Math.min(widths.indexOf(lead(l)), 4) + (li ? " nl-li" : "") + (h ? " nl-h" : ""));
      noteInline(p, (h ? h[1] : li ? li[1] : t).replace(/^\[[ xX]\]\s+/, ""));
      box.appendChild(p);
    });
    return box;
  }

  function sourceFold(item) {
    if (fromNotes(item)) {
      var told = sourcesOf(item).filter(function (x) { return x.quote || x.detail || x.section; });
      if (!told.length) return null;
      var said = el("details", "message");
      said.appendChild(el("summary", null, told.length > 1 ? "From the meeting · " + told.length + " sources" : "From the notes"));
      var saidIn = foldIn(said);
      told.forEach(function (x) {
        var block = el("div", "said");
        var day = meetingDay(x.meeting_on);
        block.appendChild(el("p", "said-from", x.label + (day ? " · " + day : "")));
        // The words it rests on; when the whole part of the note is kept, that part holds them.
        if (x.quote && !x.section) block.appendChild(el("p", "body", x.quote));
        // What the summary above already says is not repeated.
        if (x.detail && x.detail !== item.summary) block.appendChild(el("p", "said-detail", x.detail));
        if (x.section) {
          var part = el("div", "said-part");
          part.appendChild(el("p", "said-part-head", (isGranola(x) ? "In the Granola note" : "In your notes") + (x.heading ? ", under \u201c" + x.heading + "\u201d" : "") + ":"));
          part.appendChild(noteBlock(x.section));
          block.appendChild(part);
        }
        saidIn.appendChild(block);
      });
      return said;
    }
    var doc = docNotice(item);
    if (doc) return docView(item, doc);
    if (item.messages && item.messages.body) return originalView(item);
    return null;
  }

  // The source of an opened task, as it goes in the row: a "From:" line with the links, then the fold. Empty when the
  // task has no source item to show. `any` tells whether something was drawn.
  function taskSourceNodes(task) {
    var from = sourceItemOf(task.source_item_id);
    if (!from) return [];
    var out = [];
    var line = el("p", "hint");
    if (writeSource(line, task.source_item_id)) out.push(line);
    // Who wrote it, where and when, the same quiet line the item has on its row.
    if (from.messages && !fromNotes(from)) {
      var who = [authorLabel(from), whereLabel(from), ago(from.messages.occurred_at)].filter(Boolean);
      out.push(el("p", "fine source-meta", who.join(" · ")));
    }
    var fold = sourceFold(from);
    if (fold) out.push(fold);
    return out;
  }

  // Panels (Start, Plan) can be open under a row that is itself closed; then they carry the source. Under an opened
  // row the row already shows it, so it is never drawn twice.
  function rowIsOpen(kind, id) {
    return kind === "task" ? !!state.openTasks[id] : !!state.openItems[id];
  }

  // The source for a panel under a closed row: the fold, or the link alone when the message has no text.
  // `hasLink` is true when the panel already has the link (a draft reply carries it).
  function panelSourceNodes(kind, id, hasLink) {
    if (rowIsOpen(kind, id)) return [];
    if (kind === "task") {
      var task = state.tasks.filter(function (t) { return String(t.id) === String(id); })[0];
      return task ? taskSourceNodes(task) : [];
    }
    var item = sourceItemOf(id);
    if (!item) return [];
    var fold = sourceFold(item);
    if (fold) return [fold];
    var links = hasLink ? [] : sourceLinks(item);
    if (!links.length) return [];
    var chips = el("p", "plan-links");
    links.forEach(function (l) { chips.appendChild(linkTo(l.href, l.label + " ↗", "chip")); });
    return [chips];
  }

  // ---------- Confirmation: a brief stamp on the card, then a note with Undo ----------

  var calm = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // Stamps the card or row ("✓ Done"), holds it for a moment, then folds it away.
  function leave(node, label, tone) {
    return new Promise(function (resolve) {
      if (!node || calm) { resolve(); return; }
      node.classList.add("confirmed", tone);
      node.appendChild(el("div", "stamp", label));
      setTimeout(function () {
        node.style.height = node.offsetHeight + "px";
        void node.offsetHeight; // fix the starting height before it shrinks
        node.classList.add("leaving");
        node.style.height = "0px";
        setTimeout(resolve, 300);
      }, 420);
    });
  }

  var toastTimer = null;
  function toast(text, undo) {
    $("toast-text").textContent = text;
    var again = $("toast-undo");
    again.hidden = !undo;
    again.onclick = undo ? function () { $("toast").hidden = true; undo(); } : null;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $("toast").hidden = true; }, 6000);
  }

  function closedHow(item) {
    if (item.closed_by === "merged") return "Folded into the same item from another source";
    if (item.status === "dismissed") return "Dismissed";
    if (item.closed_by === "reply") return "You replied";
    if (item.closed_by === "reaction") return "You marked it with a check";
    return "Marked done";
  }

  // `where` names the place the row is drawn in ("inbox", "today", "sug"); rows that can be started carry a Plan button.
  // A row: the title, who and where in one quiet line, the state, when; Done and Later (or the one quick action) at the
  // right end. Opening it shows the gist, the message and every other action in place.
  function card(item, kind, where) {
    var m = item.messages || {};
    var isOpen = !!state.openItems[item.id];
    var promise = item.lane === "commitment";
    var fyi = kind === "look";
    var r = makeRow("article", "card item-row full urgency-" + item.urgency + (fyi ? " is-quiet" : "") + (kind === "closed" || kind === "later" ? " is-quiet" : ""), item.space);
    var node = r.node;
    node.setAttribute("data-item", item.id);
    if (kind !== "closed" && kind !== "later" && isFreshItem(item)) node.classList.add("is-new");
    var title = button(item.title, "title row-title", function () {});
    r.main.appendChild(title);

    // The quiet line: who and where, or where a meeting item comes from.
    var meta;
    var sub = [];
    if (fromNotes(item)) {
      var KINDS = { promise: "Promise", todo: "To-do", decision: "Decision" };
      sub.push(el("span", "kind-text", KINDS[item.kind] || "To-do"));
      var met = meetingDay(item.meeting_on);
      var from = sourcesOf(item);
      var place = from.length > 1
        ? (from.some(isGranola) && !from.every(isGranola) ? "Notes and Granola" : from.length + " sources")
        : (from[0] ? from[0].label : "Meeting notes");
      meta = (item.kind === "promise" && item.owed_to ? "Promised to " + item.owed_to + " · " : "") + place + (met ? " · meeting of " + met : "");
    } else {
      meta = (promise ? "Promised to " + (item.owed_to || "someone") : authorLabel(item)) + " · " + whereLabel(item);
    }
    // v46: the dot before the title says it now; the quiet "New" word is left out.
    if (kind === "commit" && item.theme) sub.push(el("span", "theme-text", item.theme));
    sub.push(el("span", "meta", meta));
    // The gist, so the row gives its context without a click (opening the row shows it in full)
    if (item.summary && !isOpen) sub.push(el("span", "item-gist", item.summary));
    rowSub(r, sub);

    // State: what needs you is loud; FYI, later and closed are quiet.
    var due = dueLabel(item.due_on); // promises, and email with a deadline (funder reports and other high-stakes mail)
    if (kind === "closed") {
      r.state.appendChild(stateText(closedHow(item), "quiet", "reason"));
    } else if (kind === "later") {
      r.state.appendChild(stateText("Back " + until(item.snooze_until), "quiet", "reason"));
    } else {
      if (due) { var loud = due.late || item.urgency === 3; r.state.appendChild(stateText(due.text, loud ? "now" : "", "flag flag-" + (loud ? 3 : 2))); }
      else if ((kind === "waiting" || kind === "look") && item.urgency >= 2) {
        r.state.appendChild(stateText(item.urgency === 3 ? "Today" : "Soon", item.urgency === 3 ? "now" : "soon", "flag flag-" + item.urgency));
      }
      if (kind === "waiting") r.state.appendChild(pill("Needs you", "", "kind lane-tag lane-waiting"));
      else if (kind === "look") r.state.appendChild(stateText("FYI", "quiet", "kind lane-tag lane-look"));
    }
    var when = kind === "closed" ? item.closed_at : fromNotes(item) ? null : (m.occurred_at || item.created_at);
    if (when) r.date.appendChild(el("span", "when-ago", ago(when)));
    else if (fromNotes(item) && item.meeting_on) r.date.appendChild(el("span", "when-ago", meetingDay(item.meeting_on)));

    // The quick actions at the right end.
    var canStart = !!where && (kind === "waiting" || kind === "look" || kind === "commit");
    if (kind === "decision") {
      r.acts.appendChild(button("Noted", "btn small", function () { act(item.id, "done"); }));
    } else if (kind === "commit") {
      if (taskFor(item)) r.acts.appendChild(el("span", "made", "In your tasks"));
      else {
        var add = button("Add as task", "btn small", function () { taskFromItem(item, add); });
        r.acts.appendChild(add);
        r.acts.appendChild(button("Dismiss", "btn small", function () { act(item.id, "dismiss"); }));
      }
    } else if (kind === "waiting" || kind === "look") {
      var rowReply = canStart && !isOpen ? replyControl(item, "btn small") : null; // opened, it sits with the other actions below
      if (rowReply) r.acts.appendChild(rowReply);
      r.acts.appendChild(button("Done", "btn small", function () { act(item.id, "done"); }));
      r.acts.appendChild(laterControl(item, "btn small"));
    } else {
      r.acts.appendChild(button("Reopen", "btn small", function () { act(item.id, "reopen"); }));
    }

    rowOpens(r, title, isOpen, function () {
      if (state.openItems[item.id]) {
        delete state.openItems[item.id];
        // v68: closing the item closes its reply or draft panel too. What you typed is kept and comes back with Reply.
        var pk = startKey("item", item.id);
        delete state.startOpen[pk]; delete state.replyNew[pk]; delete state.startAsk[pk]; delete state.replyAsk[pk];
      } else state.openItems[item.id] = true;
      var fresh = card(item, kind, where);
      node.replaceWith(fresh);
      fresh.querySelector(".row-title").focus({ preventScroll: true });
    });

    if (isOpen) {
      var box = el("div", "fold-body item-open");
      var lay = isCard(where); // the card layout: each part in its own labelled box
      var showReason = !!item.reason && (!item.summary || kind === "closed" || kind === "later") && !promise;
      var triage = lay && (kind === "waiting" || kind === "look"); // v66: the message first, then one row of actions
      var rows = triage && m.body && !fromNotes(item) && !docNotice(item);
      if (rows) {
        var msgBox = sect("The message", "sect-why");
        msgBox.appendChild(messageRows(item, []));
        box.appendChild(msgBox);
      }
      if (lay) {
        if (item.summary || showReason) {
          var sum = sect(item.summary ? (triage && kind === "waiting" ? "What it asks of you" : "Summary") : null);
          if (item.summary) sum.appendChild(el("p", "gist", item.summary));
          if (showReason) sum.appendChild(el("p", "reason", item.reason));
          box.appendChild(sum);
        }
      } else {
        if (item.summary) box.appendChild(el("p", "gist", item.summary));
        if (showReason) box.appendChild(el("p", "reason", item.reason));
      }
      var fold = rows ? null : sourceFold(item);
      if (fold) {
        if (lay) { var foldBox = sect(null, "sect-fold"); foldBox.appendChild(fold); box.appendChild(foldBox); }
        else box.appendChild(fold);
      }

      var actions = el("div", "actions");
      var startBtn = canStart ? startControl("item", item.id, "btn") : null;
      var replyBtn = canStart ? replyControl(item, lay ? "btn reply-primary" : "btn") : null;
      if (lay && replyBtn && (kind === "waiting" || kind === "look")) actions.appendChild(replyBtn); // the one filled button comes first
      if (!rows) sourceLinks(item).forEach(function (link) {
        actions.appendChild(linkTo(link.href, link.label, "btn"));
      });
      var reacts = reactControl(item); // { group, below } for a Slack message from someone else, else null
      var reactPlaced = false;
      if (triage) {
        // Answering (Reply and the reactions) sits first; a hairline; then what else you can do with it.
        if (reacts) { actions.appendChild(reacts.group); reactPlaced = true; }
        if (actions.children.length) actions.appendChild(el("span", "acts-sep"));
        actions.appendChild(button("Done", "btn", function () { act(item.id, "done"); }));
        if (taskFor(item)) actions.appendChild(el("span", "made", "In your tasks"));
        else {
          var mk = button("Make a task", "btn", function () { taskFromItem(item, mk); });
          actions.appendChild(mk);
        }
        actions.appendChild(laterControl(item, "btn"));
        actions.appendChild(button("Dismiss", "btn subtle", function () { act(item.id, "dismiss"); }));
      } else if (kind === "decision") {
        if (reacts) { actions.appendChild(reacts.group); reactPlaced = true; }
        actions.appendChild(button("Dismiss", "btn subtle", function () { act(item.id, "dismiss"); }));
      } else if (kind === "commit") {
        if (replyBtn && !lay) actions.appendChild(replyBtn);
        if (reacts) { actions.appendChild(reacts.group); reactPlaced = true; }
        if (startBtn) actions.appendChild(startBtn);
        actions.appendChild(button("Already done", "btn", function () { act(item.id, "done"); }));
        actions.appendChild(laterControl(item, "btn subtle"));
      } else if (kind === "waiting" || kind === "look") {
        if (replyBtn && !lay) actions.appendChild(replyBtn);
        if (reacts) { actions.appendChild(reacts.group); reactPlaced = true; }
        if (taskFor(item)) {
          actions.appendChild(el("span", "made", "In your tasks"));
        } else {
          var make = button("Make a task", lay ? "btn" : "btn subtle", function () { taskFromItem(item, make); });
          actions.appendChild(make);
        }
        if (startBtn) actions.appendChild(startBtn);
        actions.appendChild(button("Dismiss", "btn subtle", function () { act(item.id, "dismiss"); }));
      }
      if (reacts && !reactPlaced) actions.appendChild(reacts.group); // closed and later items: after the links
      if (triage) {
        actions.classList.add("item-acts");
        box.appendChild(actions);
        if (reacts && reacts.below) box.appendChild(reacts.below);
        if (canStart && !startShown("item", item.id)) {
          var desk = el("details", "sect sect-start start-fold");
          desk.open = !!state.deskOpen[item.id];
          desk.addEventListener("toggle", function () { state.deskOpen[item.id] = desk.open; });
          desk.appendChild(el("summary", null, "Let the Desk start it"));
          if (startBtn) { var go = el("div", "actions desk-start"); go.appendChild(startBtn); go.appendChild(el("span", "fine", "Steps and a draft, for you to check.")); desk.appendChild(go); }
          desk.appendChild(instructBox("item", item.id, where));
          box.appendChild(desk);
        }
      } else if (lay) {
        if (actions.children.length || (reacts && reacts.below)) {
          var doBox = sect("What you can do", "sect-do");
          if (actions.children.length) doBox.appendChild(actions);
          if (reacts && reacts.below) doBox.appendChild(reacts.below);
          box.appendChild(doBox);
        }
      } else {
        if (actions.children.length) box.appendChild(actions);
        if (reacts && reacts.below) box.appendChild(reacts.below);
      }
      if (!triage && canStart && !startShown("item", item.id)) box.appendChild(instructBox("item", item.id, where));
      node.appendChild(box);
    }
    if (canStart) {
      var panel = startPanel("item", item.id, where);
      if (panel) node.appendChild(panel);
    }
    return node;
  }

  // "Later" and the times it offers, as one control.
  function laterControl(item, className) {
    var later = el("span", "later");
    later.appendChild(button("Later", className, function () { later.classList.toggle("open"); }));
    var choices = el("span", "choices");
    laterChoices().forEach(function (c) {
      choices.appendChild(button(c.label, "btn small", function () { act(item.id, "snooze", c.at.toISOString()); }));
    });
    later.appendChild(choices);
    return later;
  }

  function laterChoices() {
    var now = new Date();
    var inThree = new Date(now.getTime() + 3 * 60 * 60 * 1000);
    var tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1); tomorrow.setHours(8, 0, 0, 0);
    var monday = new Date(now); monday.setDate(now.getDate() + ((8 - now.getDay()) % 7 || 7)); monday.setHours(8, 0, 0, 0);
    var out = [{ label: "In 3 hours", at: inThree }, { label: "Tomorrow 8:00", at: tomorrow }];
    if (monday.toDateString() !== tomorrow.toDateString()) out.push({ label: "Monday 8:00", at: monday });
    return out;
  }

  function fill(listId, countId, items, kind, emptyText) {
    var list = $(listId);
    list.textContent = "";
    $(countId).textContent = items.length ? String(items.length) : "";
    if (!items.length) {
      if (emptyText && !needles.length) list.appendChild(el("p", "empty", emptyText));
      return;
    }
    items.forEach(function (item) { list.appendChild(card(item, kind)); });
  }

  // Decisions are shown under the theme they belong to.
  function themeBlocks(list, items, kind) {
    var themes = {};
    var order = [];
    items.forEach(function (item) {
      var name = (item.theme || "").trim() || "Other";
      var key = name.toLowerCase();
      if (!themes[key]) { themes[key] = { name: name, items: [] }; order.push(key); }
      themes[key].items.push(item);
    });
    order.sort(function (a, b) {
      if ((a === "other") !== (b === "other")) return a === "other" ? 1 : -1;
      return themes[b].items.length - themes[a].items.length || (a < b ? -1 : 1);
    });
    order.forEach(function (key) {
      list.appendChild(el("h3", "theme", themes[key].name + " · " + themes[key].items.length));
      themes[key].items.forEach(function (item) { list.appendChild(card(item, kind)); });
    });
  }

  function fillByTheme(listId, countId, items, kind) {
    var list = $(listId);
    list.textContent = "";
    $(countId).textContent = items.length ? String(items.length) : "";
    themeBlocks(list, items, kind);
  }

  // The tray of suggested tasks: one list, newest first. The theme shows as a small tag on each card.
  function fillSuggested(items) {
    var list = $("list-suggested");
    list.textContent = "";
    $("n-suggested").textContent = items.length ? String(items.length) : "";
    var sum = $("box-suggested").querySelector("summary");
    var had = sum.querySelector(".new-dot");
    if (had) had.remove();
    if (items.some(isFreshItem)) sum.appendChild(newDot());
    items.forEach(function (item) { list.appendChild(card(item, "commit", "sug")); });
  }

  // ---------- Inbox: four sections ----------

  // True when a Slack message came from one of the key people of its organisation.
  function fromKeyPerson(item) {
    var m = item.messages || {};
    if (m.source === "gmail" || !m.author_id) return false;
    var p = state.people[item.space + ":" + m.author_id];
    return !!(p && p.is_key);
  }

  // The first section's title: the first names of the key people of the organisation in the filter.
  function keyTitle() {
    if (state.filter === "all") return "Key people";
    var names = [];
    Object.keys(state.people).forEach(function (k) {
      var p = state.people[k];
      if (!p.is_key || p.space !== state.filter || !p.name) return;
      var first = String(p.name).trim().split(/\s+/)[0];
      if (first && names.indexOf(first) < 0) names.push(first);
    });
    names.sort();
    if (!names.length) return "Key people";
    if (names.length === 1) return names[0];
    return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
  }

  function inboxSection(id, name, entries) {
    var box = el("details", "tsec");
    box.setAttribute("data-inbox", id);
    var head = el("summary", "tsec-head");
    head.appendChild(el("span", "tsec-name", name));
    if (entries.some(function (e) { return isFreshItem(e.item); })) head.appendChild(newDot());
    head.appendChild(el("span", "count", String(entries.length)));
    box.appendChild(head);
    var body = el("div", "tsec-body rows");
    if (!entries.length) body.appendChild(el("p", "empty", "Nothing here"));
    // v46: one control that closes every FYI item of the section, after a second click.
    var fyi = entries.filter(function (e) { return e.kind === "look"; }).map(function (e) { return e.item; });
    if (id === "fyi" && fyi.length > 1 && !needles.length) {
      var tools = el("div", "fyi-tools");
      var armed = false;
      var all = button("Mark all FYI as done", "btn small", function () {
        if (!armed) {
          armed = true;
          all.textContent = "Yes, mark " + fyi.length + " as done";
          all.classList.add("armed");
          setTimeout(function () { armed = false; all.textContent = "Mark all FYI as done"; all.classList.remove("armed"); }, 5000);
          return;
        }
        all.disabled = true;
        doneAllFyi(fyi);
      });
      tools.appendChild(all);
      body.appendChild(tools);
    }
    entries.forEach(function (e) { body.appendChild(card(e.item, e.kind, "inbox")); });
    box.appendChild(body);
    box.open = needles.length ? true : id === "fyi" ? state.openInbox[id] === true : state.openInbox[id] !== false; // all start open, except FYI
    head.addEventListener("click", function () { state.openInbox[id] = !box.open; });
    return box;
  }

  // v46: closes a list of FYI items in one go, with one Undo for all of them.
  async function doneAllFyi(items) {
    var saves = items.map(function (i) { return sb.rpc("set_item_state", { p_item: i.id, p_action: "done", p_until: null }); });
    var at = new Date().toISOString();
    items.forEach(function (i) { i.status = "done"; i.closed_by = "user"; i.closed_at = at; i.snooze_until = null; });
    render();
    var results = await Promise.all(saves);
    var failed = results.filter(function (r) { return r && r.error; }).length;
    if (failed) notice(failed + " of " + items.length + " did not save. They will show again.");
    else toast(items.length + " marked done.", async function () {
      await Promise.all(items.map(function (i) { return sb.rpc("set_item_state", { p_item: i.id, p_action: "reopen", p_until: null }); }));
      await load();
    });
    await load();
  }

  // Waiting and worth-a-look items go into four sections, newest first. Returns how many cards are shown.
  function renderInbox(waiting, look) {
    var all = waiting.map(function (i) { return { item: i, kind: "waiting" }; })
      .concat(look.map(function (i) { return { item: i, kind: "look" }; }));
    // What needs you first, then FYI; newest first inside each.
    all.sort(function (a, b) {
      if ((a.kind === "waiting") !== (b.kind === "waiting")) return a.kind === "waiting" ? -1 : 1;
      return newest(a.item, b.item);
    });
    // v46: everything that is only FYI (channels, email, Drive) sits in one section of its own, closed until you open it.
    // What a key person wrote stays in the first section, FYI or not.
    var parts = { key: [], others: [], email: [], fyi: [] };
    all.forEach(function (e) {
      if (!isEmail(e.item) && fromKeyPerson(e.item)) parts.key.push(e);
      else if (e.kind !== "waiting") parts.fyi.push(e);
      else if (isEmail(e.item)) parts.email.push(e);
      else parts.others.push(e);
    });
    var defs = [
      { id: "key", name: keyTitle(), col: 0 },
      { id: "others", name: "Other DMs and mentions", col: 0 },
      { id: "email", name: "Email and Google Drive", col: 1 },
      { id: "fyi", name: "FYI", col: 1 },
    ];
    var grid = $("list-inbox");
    grid.textContent = "";
    var cols = [el("div", "inbox-col"), el("div", "inbox-col")];
    var shown = 0;
    defs.forEach(function (d) {
      if (needles.length && !parts[d.id].length) return; // a section with nothing that matches is hidden
      shown += parts[d.id].length;
      cols[d.col].appendChild(inboxSection(d.id, d.name, parts[d.id]));
    });
    grid.appendChild(cols[0]);
    grid.appendChild(cols[1]);
    return shown;
  }

  // Which view an item lives in: suggested tasks in Tasks, decisions in Projects, the rest in Inbox.
  function viewFor(item) {
    if (item.lane !== "commitment") return "inbox";
    return item.kind === "decision" ? "projects" : "tasks";
  }

  // The folds that are part of the page itself. Your choice is remembered; while a search is on,
  // a fold that holds a match is shown open.
  var FOLDS = ["box-suggested", "box-later-sug", "box-closed-sug", "box-decisions", "box-later", "box-closed", "box-tasks-done"];

  // On a wide screen the tray of suggested tasks is open until you close it; on a phone it is closed until you open it.
  function wide() {
    return !!(window.matchMedia && window.matchMedia("(min-width: 1000px)").matches);
  }

  function setFold(id, hasMatch) {
    var chosen = state.folds[id];
    if (chosen === undefined) chosen = barOpen(id, id === "box-suggested" ? wide() : false);
    $(id).open = needles.length ? !!hasMatch : !!chosen;
  }

  function showView(id) {
    state.view = id;
    render();
    window.scrollTo(0, 0);
  }

  // A box of the key date form keeps the cursor when the page is redrawn under it (a live update, say).
  function captureKeyFocus() {
    var a = document.activeElement;
    if (!a || !a.id || !a.closest || !a.closest(".kd-form")) return null;
    return { id: a.id, start: a.selectionStart, end: a.selectionEnd };
  }

  function restoreKeyFocus(saved) {
    if (!saved) return;
    var n = $(saved.id);
    if (!n || n === document.activeElement) return;
    n.focus({ preventScroll: true });
    try { if (saved.start !== null && saved.start !== undefined) n.setSelectionRange(saved.start, saved.end); } catch (_) { /* a date or number box has no cursor */ }
  }

  // A box marked data-keep (your update, an instruction, an address) keeps its cursor when the page is redrawn under it.
  function captureKeepFocus() {
    var a = document.activeElement;
    if (!a || !a.getAttribute || !a.getAttribute("data-keep")) return null;
    return { id: a.getAttribute("data-keep"), start: a.selectionStart, end: a.selectionEnd };
  }

  function restoreKeepFocus(saved) {
    if (!saved) return;
    var n = onPage('[data-keep="' + saved.id + '"]');
    if (!n || n === document.activeElement) return;
    n.focus({ preventScroll: true });
    try { if (saved.start !== null && saved.start !== undefined) n.setSelectionRange(saved.start, saved.end); } catch (_) { /* a date box has no cursor */ }
  }

  function render() {
    var typing = captureDraftFocus();
    var keyFocus = captureKeyFocus();
    var keepFocus = captureKeepFocus();
    markLooked();
    needles = plain(state.query).split(/\s+/).filter(Boolean);
    var searching = needles.length > 0;
    state.plan = currentPlan();
    var found = 0;
    var groups = { waiting: [], commit: [], decision: [], look: [], later: [], closed: [] };
    var waitingBySpace = {};
    state.items.forEach(function (item) {
      var b = bucket(item);
      if (b === "waiting") waitingBySpace[item.space] = (waitingBySpace[item.space] || 0) + 1;
      if (state.filter !== "all" && item.space !== state.filter) return;
      groups[b].push(item);
    });
    var waitingCount = groups.waiting.length; // the tab count ignores the search
    // Later and Closed follow the section: suggestions in Tasks, decisions in Projects, everything else in Inbox.
    ["later", "closed"].forEach(function (k) {
      groups[k] = groups[k].filter(function (item) { return viewFor(item) === state.view; });
    });
    if (searching) {
      Object.keys(groups).forEach(function (k) { groups[k] = groups[k].filter(function (item) { return hit(itemParts(item)); }); });
    }
    groups.waiting.sort(newest);
    groups.look.sort(newest);
    groups.commit.sort(newest);
    groups.later.sort(function (a, b) { return a.snooze_until < b.snooze_until ? -1 : 1; });
    groups.closed.sort(function (a, b) { return a.closed_at > b.closed_at ? -1 : 1; });

    var inboxRows = renderInbox(groups.waiting, groups.look);
    fillSuggested(groups.commit);
    $("box-suggested").hidden = !(groups.commit.length || groups.later.length || groups.closed.length);
    $("n-suggested").textContent = String(groups.commit.length);
    fillByTheme("list-decisions", "n-decisions", groups.decision, "decision");
    $("box-decisions").hidden = !groups.decision.length;
    var taskRows = renderTasks();
    // In Tasks, Later and Closed for the suggestions sit inside the tray; elsewhere they sit at the bottom.
    var inTasks = state.view === "tasks";
    fill("list-later", "n-later", inTasks ? [] : groups.later, "later", null);
    fill("list-closed", "n-closed", inTasks ? [] : groups.closed, "closed", null);
    fill("list-later-sug", "n-later-sug", inTasks ? groups.later : [], "later", null);
    fill("list-closed-sug", "n-closed-sug", inTasks ? groups.closed : [], "closed", null);
    $("box-later-sug").hidden = !(inTasks && groups.later.length);
    $("box-closed-sug").hidden = !(inTasks && groups.closed.length);
    var planRows = renderProjects();
    var meetingCards = renderMeetings();
    var noteRows = renderNotes();
    var todayRows = renderToday();
    var workRows = renderWork();
    var linkRows = renderLinks();
    var weekRows = renderWeek();
    var remRows = renderReminders();
    var lists = state.view !== "meetings" && state.view !== "notes" && state.view !== "work" && state.view !== "links" && state.view !== "week" && state.view !== "reminders";
    $("box-later").hidden = !lists || inTasks || !groups.later.length;
    $("box-closed").hidden = !lists || inTasks || !groups.closed.length;

    // What is on screen in this view, for "N found" and for the sentence when nothing matches.
    found = groups.later.length + groups.closed.length;
    if (state.view === "today") found += todayRows;
    else if (state.view === "inbox") found += inboxRows;
    else if (state.view === "tasks") found += groups.commit.length + taskRows;
    else if (state.view === "projects") found += groups.decision.length + planRows;
    else if (state.view === "notes") found += noteRows;
    else if (state.view === "work") found += workRows;
    else if (state.view === "links") found += linkRows;
    else if (state.view === "week") found += weekRows;
    else if (state.view === "reminders") found += remRows;
    else found += meetingCards;

    document.querySelectorAll("[data-view]").forEach(function (section) {
      section.hidden = section.getAttribute("data-view") !== state.view;
    });
    setFold("box-suggested", groups.commit.length || groups.later.length || groups.closed.length);
    setFold("box-later-sug", groups.later.length);
    setFold("box-closed-sug", groups.closed.length);
    setFold("box-decisions", groups.decision.length);
    setFold("box-later", groups.later.length);
    setFold("box-closed", groups.closed.length);
    setFold("box-tasks-done", $("list-tasks-done").children.length);
    if (state.view === "notes") fitNotes(); // measuring needs the view to be showing
    fitDrafts();

    var box = $("search-empty");
    box.hidden = !(searching && !found);
    if (!box.hidden) box.textContent = "Nothing here matches \u201c" + state.query.trim() + "\u201d.";
    $("search-count").textContent = searching ? found + " found" : "";
    $("search-clear").hidden = !$("search").value;

    var openTasks = state.tasks.filter(function (t) {
      return t.status === "open" && (state.filter === "all" || t.space === state.filter);
    }).length;
    var counts = { inbox: waitingCount, tasks: openTasks, work: state.runs.filter(function (r) { return r.status === "needs_you" && inFilter(r); }).length, meetings: meetingsLeftToday(), reminders: state.keyDates.filter(function (k) { return k.status === "open" && inFilter(k) && daysTo(k.on_date) <= 1; }).length };
    var views = $("views");
    views.textContent = "";
    VIEWS.forEach(function (v) {
      var b = button(v.label + (counts[v.id] ? " " + counts[v.id] : ""), "view" + (state.view === v.id ? " on" : ""), function () { showView(v.id); });
      b.setAttribute("aria-pressed", state.view === v.id ? "true" : "false");
      var fresh = v.id === "inbox" ? state.items.some(function (i) { var k = bucket(i); return inFilter(i) && (k === "waiting" || k === "look") && isFreshItem(i); })
        : v.id === "tasks" ? (state.tasks.some(function (t) { return inFilter(t) && isFreshTask(t); }) || state.items.some(function (i) { return inFilter(i) && bucket(i) === "commit" && isFreshItem(i); }))
        : false;
      if (fresh && state.view !== v.id) b.appendChild(newDot());
      views.appendChild(b);
    });

    var totalWaiting = 0;
    Object.keys(waitingBySpace).forEach(function (k) { totalWaiting += waitingBySpace[k]; });
    document.title = (totalWaiting ? "(" + totalWaiting + ") " : "") + "Desk";

    var nav = $("filters");
    nav.textContent = "";
    SPACES.forEach(function (s) {
      var n = s.id === "all" ? totalWaiting : (waitingBySpace[s.id] || 0);
      var b = button("", "filter" + (s.id !== "all" ? " org-filter org-" + s.id : "") + (state.filter === s.id ? " on" : ""), function () {
        markLooked(); // leaving an organisation counts as having looked at it
        state.filter = s.id;
        writePref("desk.space", s.id);
        render();
      });
      if (s.id !== "all") b.appendChild(orgDot(s.id));
      b.appendChild(document.createTextNode(s.label));
      if (n) {
        b.appendChild(document.createTextNode(" "));
        b.appendChild(el("span", "filter-n", String(n)));
      }
      b.setAttribute("aria-pressed", state.filter === s.id ? "true" : "false");
      if (s.id !== "all" && state.filter !== s.id && hasUpdates(s.id)) {
        var dot = el("span", "upd-dot");
        dot.setAttribute("role", "img");
        dot.setAttribute("aria-label", "has updates");
        b.appendChild(dot);
      }
      nav.appendChild(b);
    });
    restoreDraftFocus(typing);
    restoreKeyFocus(keyFocus);
    restoreKeepFocus(keepFocus);
    drawPageStart(); // the task page's Start it follows what the Desk is doing
    applySpot(); // v46: the highlight survives a redraw
  }

  // ---------- The task, opened: why it is on your list, its due date, its details, and Start it ----------

  function firstName(name) {
    return String(name || "").replace(/\s*★$/, "").trim().split(/\s+/)[0] || "";
  }

  // Who asked for a task: what you typed on the task page, else the author of the message it was made from, else the
  // meeting it came out of. { name, lead, tail } for "<lead><name><tail>", or null.
  function askedParts(task) {
    if (trimmed(task.asked_by)) return { lead: "", name: trimmed(task.asked_by), tail: " asked" };
    var from = sourceItemOf(task.source_item_id) || taskMeeting(task);
    if (!from) return null;
    if (fromNotes(from)) {
      var src = sourcesOf(from)[0];
      var title = src ? String(src.label || "").replace(/^(granola|notion|google docs?|notes)\s*:\s*/i, "").trim() : "";
      return title ? { lead: "from ", name: title, tail: "" } : null;
    }
    var m = from.messages;
    if (!m || m.author_is_me) return null;
    var n = firstName(authorLabel(from));
    return n && n !== "Someone" ? { lead: "", name: n, tail: " asked" } : null;
  }

  function askedNode(task) {
    var a = askedParts(task);
    if (!a) return null;
    var node = el("span", "asked");
    if (a.lead) node.appendChild(document.createTextNode(a.lead));
    node.appendChild(el("strong", null, a.name));
    if (a.tail) node.appendChild(document.createTextNode(a.tail));
    return node;
  }

  function dayPlus(n, from) {
    var d = from ? new Date(from + "T12:00:00") : new Date();
    d.setDate(d.getDate() + n);
    return localDay(d);
  }

  function dayName(day) {
    var n = daysFrom(day);
    var d = new Date(day + "T12:00:00");
    if (n === 0) return "today";
    if (n === 1) return "tomorrow";
    return d.toLocaleDateString([], { weekday: "short" }) + " " + shortDate(d);
  }

  var ORDINALS = ["", "first", "second", "third", "fourth", "fifth"];

  // The quick choices for a due date: today, tomorrow, the two working days after, and a week on.
  function dueChoices(current) {
    var s = plannerSettings();
    var out = [{ label: "Today", day: dayPlus(0) }, { label: "Tomorrow", day: dayPlus(1) }];
    for (var n = 2; n <= 9 && out.length < 4; n++) {
      var day = dayPlus(n);
      var d = new Date(day + "T12:00:00");
      if (s.days.indexOf(d.getDay()) === -1) continue;
      out.push({ label: d.toLocaleDateString([], { weekday: "short" }) + " " + d.getDate(), day: day });
    }
    out.push({ label: "+1 week", day: dayPlus(7, current && current >= dayPlus(0) ? current : null) });
    return out;
  }

  // Saves a new due date. Moving it later counts as a slip (the database counts it); the note says so and has an Undo.
  function applyDue(task, to) {
    var before = { due_on: task.due_on || null, slips: task.slips || 0, first_due_on: task.first_due_on || null };
    var later = !!(before.due_on && to && to > before.due_on);
    state.dueAsk = null;
    saveTask(task.id, { due_on: to || null });
    var text;
    if (!to) text = "Due date removed.";
    else if (later) {
      var nth = before.slips + 1;
      text = "Due date moved from " + dayName(before.due_on) + " to " + dayName(to) + ". That is the " + (ORDINALS[nth] || nth + "th") + " time this task has slipped.";
    } else text = "Due " + dayName(to) + ".";
    toast(text, function () { saveTask(task.id, before); });
  }

  // A due date that cannot move is not changed without a second, deliberate click.
  function changeDue(task, to) {
    to = to || null;
    if ((task.due_on || null) === to) return;
    if (task.deadline_hard && task.due_on) { state.dueAsk = { id: task.id, to: to }; render(); return; }
    applyDue(task, to);
  }

  function dueBox(task) {
    var box = sect("Due", "sect-due");
    var top = el("div", "due-top");
    var date = document.createElement("input");
    date.type = "date";
    date.className = "due-date";
    date.value = task.due_on || "";
    date.setAttribute("aria-label", "Due date");
    date.setAttribute("data-keep", "due-" + task.id);
    date.addEventListener("change", function () { changeDue(task, date.value); });
    top.appendChild(date);
    var note = task.deadline_hard ? "cannot move" : task.slips ? "slipped " + (task.slips === 1 ? "once" : task.slips + " times") : task.due_on ? "can move" : "no due date";
    top.appendChild(el("span", "fine due-note" + (task.deadline_hard ? " att-soon" : ""), note));
    box.appendChild(top);
    var chips = el("div", "due-chips");
    dueChoices(task.due_on).forEach(function (c) {
      var b = button(c.label, "filter small" + (task.due_on === c.day ? " on" : ""), function () { changeDue(task, c.day); });
      b.setAttribute("aria-pressed", task.due_on === c.day ? "true" : "false");
      chips.appendChild(b);
    });
    box.appendChild(chips);
    var ask = state.dueAsk && sameId(state.dueAsk.id, task.id) ? state.dueAsk : null;
    if (ask) {
      var warn = el("div", "due-warn");
      warn.setAttribute("role", "alertdialog");
      warn.setAttribute("aria-label", "Move a due date that cannot move");
      warn.appendChild(el("p", "due-warn-title", "This due date was marked as one that cannot move."));
      warn.appendChild(el("p", "due-warn-text", ask.to ? "You are moving it from " + dayName(task.due_on) + " to " + dayName(ask.to) + "." : "You are removing it (it is " + dayName(task.due_on) + ")."));
      var acts = el("div", "actions");
      acts.appendChild(button("Keep " + dayName(task.due_on), "primary small", function () { state.dueAsk = null; render(); }));
      acts.appendChild(button(ask.to ? "Move it to " + dayName(ask.to) : "Remove it", "btn small danger", function () { applyDue(task, ask.to); }));
      warn.appendChild(acts);
      box.appendChild(warn);
    }
    var plan = el("div", "due-plan");
    var when = el("div", "due-when");
    when.appendChild(el("span", "fine", "Planned"));
    var planned = planWhenText(task);
    var line = el("span", "due-slot", planned || (task.auto_schedule === false ? "Not on the calendar" : "Not placed yet"));
    when.appendChild(line);
    plan.appendChild(when);
    var need = el("div", "due-need");
    need.appendChild(el("span", "fine", "Time needed"));
    var step = el("span", "stepper");
    var cur = taskMinutes(task);
    var ladder = EST_CHOICES.indexOf(cur) === -1 ? EST_CHOICES.concat([cur]).sort(function (a, b) { return a - b; }) : EST_CHOICES;
    var at = ladder.indexOf(cur);
    var less = button("−", "stepper-b", function () { if (at > 0) saveTask(task.id, { est_minutes: ladder[at - 1] }); });
    less.setAttribute("aria-label", "Less time");
    less.disabled = at <= 0;
    var more = button("+", "stepper-b", function () { if (at < ladder.length - 1) saveTask(task.id, { est_minutes: ladder[at + 1] }); });
    more.setAttribute("aria-label", "More time");
    more.disabled = at >= ladder.length - 1;
    step.appendChild(less);
    step.appendChild(el("span", "stepper-v", durText(cur)));
    step.appendChild(more);
    need.appendChild(step);
    plan.appendChild(need);
    box.appendChild(plan);
    return box;
  }

  function detailsBox(task) {
    var box = sect("Details", "sect-details");
    var pid = "tk-project-" + task.id;
    var r1 = el("div", "det-row");
    var l1 = el("label", "fine", "Project");
    l1.htmlFor = pid;
    var pick = document.createElement("select");
    pick.id = pid;
    var none = el("option", null, "No project");
    none.value = "";
    pick.appendChild(none);
    addProjectOptions(pick, task.space);
    pick.value = task.project_id === null || task.project_id === undefined ? "" : String(task.project_id);
    pick.addEventListener("change", function () { saveTask(task.id, { project_id: pick.value ? Number(pick.value) : null }); });
    r1.appendChild(l1); r1.appendChild(pick);
    box.appendChild(r1);
    var urgentBox = el("label", "task-urgent");
    var urgentTick = document.createElement("input");
    urgentTick.type = "checkbox";
    urgentTick.checked = !!task.urgent;
    urgentTick.addEventListener("change", function () { saveTask(task.id, { urgent: urgentTick.checked }); });
    urgentBox.appendChild(urgentTick);
    urgentBox.appendChild(document.createTextNode(" Urgent"));
    box.appendChild(urgentBox);
    return box;
  }

  // The summary can be rewritten where it stands.
  function summaryBox(task) {
    var box = sect("Summary");
    var editing = state.sumEdit && sameId(state.sumEdit.id, task.id);
    if (!editing) {
      box.appendChild(linkedText("gist pre", task.context || "Nothing written yet."));
      box.appendChild(button(task.context ? "Edit" : "Write one", "quiet", function () { state.sumEdit = { id: task.id, text: task.context || "" }; render(); }));
      return box;
    }
    var area = document.createElement("textarea");
    area.className = "sum-edit";
    area.rows = 5;
    area.maxLength = 4000;
    area.value = state.sumEdit.text;
    area.setAttribute("aria-label", "Summary");
    area.setAttribute("data-keep", "sum-" + task.id);
    area.addEventListener("input", function () { state.sumEdit.text = area.value; });
    box.appendChild(area);
    var acts = el("div", "actions");
    acts.appendChild(button("Save", "primary small", function () {
      var text = trimmed(state.sumEdit.text) || null;
      state.sumEdit = null;
      saveTask(task.id, { context: text });
    }));
    acts.appendChild(button("Cancel", "btn small subtle", function () { state.sumEdit = null; render(); }));
    box.appendChild(acts);
    return box;
  }

  // ----- The conversation around the message a task was made from -----
  // The whole thread when the message sits in one; otherwise the messages just before it in the same channel or
  // direct message. Read from the Desk's own store when the fold is first opened.

  var CTX_BEFORE = 8;

  async function loadContext(item) {
    var m = item.messages;
    var entry = { loading: true, rows: null, mode: "", error: "" };
    state.ctx[item.id] = entry;
    render();
    try {
      var cols = "id, channel_id, thread_ts, ts, author_id, author_name, author_is_me, body, subject, occurred_at, source";
      var key = m.thread_ts || m.ts;
      var rows = [];
      if (key) {
        var th = await sb.from("messages").select(cols).eq("space", item.space).eq("channel_id", m.channel_id)
          .or('thread_ts.eq."' + key + '",ts.eq."' + key + '"').order("occurred_at", { ascending: true }).limit(80);
        if (th.error) throw new Error(th.error.message);
        rows = th.data || [];
      }
      if (rows.length > 1) entry.mode = "thread";
      else {
        var before = await sb.from("messages").select(cols).eq("space", item.space).eq("channel_id", m.channel_id)
          .lt("occurred_at", m.occurred_at).order("occurred_at", { ascending: false }).limit(state.ctxMore[item.id] ? 40 : CTX_BEFORE);
        if (before.error) throw new Error(before.error.message);
        rows = (before.data || []).reverse();
        entry.mode = "before";
      }
      // Names of the people in it that the page does not know yet.
      var need = {};
      rows.forEach(function (r) { if (r.author_id && !r.author_is_me && !state.people[item.space + ":" + r.author_id]) need[r.author_id] = true; });
      var ids = Object.keys(need);
      if (ids.length && m.source !== "gmail") {
        var who = await sb.from("people").select("space, slack_user_id, name, is_vip, is_key").eq("space", item.space).in("slack_user_id", ids.slice(0, 150));
        if (!who.error) (who.data || []).forEach(function (p) { state.people[p.space + ":" + p.slack_user_id] = p; });
      }
      entry.rows = rows;
    } catch (err) {
      entry.error = "The conversation could not be read: " + (err && err.message ? err.message : "unknown error");
    }
    entry.loading = false;
    render();
  }

  function contextFold(item) {
    var m = item.messages;
    if (!m || fromNotes(item) || !m.channel_id || !m.occurred_at) return null;
    var entry = state.ctx[item.id];
    var fold = el("details", "message ctx-fold");
    fold.open = !!state.ctxOpen[item.id];
    var head = "The conversation around it";
    if (entry && entry.rows) head = entry.mode === "thread" ? "The thread · " + entry.rows.length + " messages" : entry.rows.length ? "The " + entry.rows.length + " messages before it" : "Nothing before it is stored";
    fold.appendChild(el("summary", null, head));
    fold.addEventListener("toggle", function () {
      state.ctxOpen[item.id] = fold.open;
      if (fold.open && !state.ctx[item.id]) loadContext(item);
    });
    var inner = foldIn(fold);
    if (!entry || entry.loading) { inner.appendChild(el("p", "fine", "Reading the conversation...")); return fold; }
    if (entry.error) { inner.appendChild(el("p", "error", entry.error)); return fold; }
    var email = m.source === "gmail";
    if (entry.mode === "before" && entry.rows.length >= CTX_BEFORE && !state.ctxMore[item.id]) {
      inner.appendChild(button("Show earlier messages", "quiet", function () { state.ctxMore[item.id] = true; loadContext(item); }));
    }
    entry.rows.forEach(function (r) {
      var mine = String(r.ts || "") === String(m.ts || "") && r.occurred_at === m.occurred_at;
      var line = el("div", "ctx-msg" + (mine ? " is-this" : ""));
      var d = new Date(r.occurred_at);
      line.appendChild(el("span", "ctx-when", d.toLocaleDateString([], { weekday: "short", day: "numeric" }) + ", " + clock(d)));
      var body = el("div", "ctx-body");
      var p = state.people[item.space + ":" + r.author_id];
      var name = r.author_is_me ? "You" : email ? String(r.author_name || r.author_id || "Someone") : (p && p.name ? p.name : r.author_name || "Someone");
      body.appendChild(el("strong", "ctx-who", firstName(name) || name));
      if (mine) body.appendChild(el("span", "ctx-tag", "this task"));
      var text = el("div", "body");
      if (email) appendBlocks(text, F.emailBlocks(F.cleanEmail(r.body).text));
      else appendBlocks(text, F.slackBlocks(r.body, {
        me: (state.accounts[item.space] || {}).slack_user_id || "",
        person: function (id) { var x = state.people[item.space + ":" + id]; return x && x.name ? x.name : null; },
        channel: function (id) { var c = state.channels[item.space + ":" + id]; return c && c.name ? c.name : null; },
      }));
      body.appendChild(text);
      line.appendChild(body);
      inner.appendChild(line);
    });
    if (entry.mode === "before" && !entry.rows.length) inner.appendChild(el("p", "fine", "The Desk has no earlier message from this conversation."));
    return fold;
  }

  // "Why this is on your list": the message or meeting the task was made from, in full, and the conversation around it.
  function whyNodes(task) {
    var from = sourceItemOf(task.source_item_id);
    var own = taskMeeting(task);
    if (!from && !own) return [];
    var out = [];
    if (from) {
      var m = from.messages;
      if (m && m.body && !fromNotes(from) && !docNotice(from)) out = [whyRows(task, from)];
      else {
        out = taskSourceNodes(task);
        // The original message is shown open here: it is the context, not an extra.
        out.forEach(function (n) { if (n.tagName === "DETAILS") n.open = true; });
        var ctx = contextFold(from);
        if (ctx) out.push(ctx);
      }
    }
    // v77: the meeting a task of your own was discussed in, with what each note says about it.
    if (own) {
      var line = el("p", "hint");
      line.appendChild(document.createTextNode("Discussed in a meeting: "));
      sourceLinks(own).forEach(function (link) {
        line.appendChild(linkTo(link.href, link.label + " \u2197", "chip"));
        line.appendChild(document.createTextNode(" "));
      });
      out.push(line);
      var said = sourceFold(own);
      if (said) { said.open = true; out.push(said); }
    }
    return out;
  }

  // v64: the message a task came from, in rows with a hairline between them: where it was said and the link to it,
  // the message itself with its day and time, the links kept on the task, then the conversation around it.
  function whyRows(task, from) {
    return messageRows(from, Array.isArray(task.links) ? task.links : []);
  }

  // The same rows for any message: `extra` are links kept elsewhere (a task's own links), shown with the links the
  // message itself holds.
  function messageRows(from, extra) {
    var m = from.messages;
    var inBody = [];
    var box = el("div", "why-rows");
    var who = authorLabel(from).replace(/\s*\u2605$/, "");
    var where = whereLabel(from);
    var place = isEmail(from) ? where + " from " + who
      : m.channel_type === "im" ? "Slack, direct message with " + (firstName(who) || who)
      : "Slack, " + (where.charAt(0) === "#" ? where : where.toLowerCase());
    var head = el("div", "why-row why-head");
    head.appendChild(el("p", "why-place", place));
    var srcLinks = sourceLinks(from);
    var hrefs = {};
    if (srcLinks.length) {
      var go = el("p", "why-links");
      srcLinks.forEach(function (l) { hrefs[l.href] = true; go.appendChild(linkTo(l.href, l.label + " \u2197", "chip")); });
      head.appendChild(go);
    }
    box.appendChild(head);

    var msg = el("div", "why-row why-msg");
    var at = new Date(m.occurred_at);
    var when = el("div", "why-when");
    if (!isNaN(at.getTime())) {
      when.appendChild(el("span", null, at.toLocaleDateString([], { weekday: "short" }) + " " + shortDate(at)));
      when.appendChild(el("span", null, clock(at)));
    }
    msg.appendChild(when);
    var said = el("div", "why-said");
    said.appendChild(el("p", "why-author", authorLabel(from)));
    if (isEmail(from)) {
      var mail = originalView(from);
      mail.open = true;
      said.appendChild(mail);
    } else {
      var body = el("div", "body");
      var blocks = F.slackBlocks(m.body, {
        me: (state.accounts[from.space] || {}).slack_user_id || "",
        person: function (id) { var p = state.people[from.space + ":" + id]; return p && p.name ? p.name : null; },
        channel: function (id) { var c = state.channels[from.space + ":" + id]; return c && c.name ? c.name : null; },
      });
      blocks.forEach(function (lines) { lines.forEach(function (tokens) { tokens.forEach(function (t) {
        if (t.t === "link" && t.href) inBody.push({ url: t.href, label: (t.v ? t.v + " \u00b7 " : "") + F.host(t.href) });
      }); }); });
      appendBlocks(body, blocks);
      said.appendChild(body);
    }
    msg.appendChild(said);
    box.appendChild(msg);

    var kept = inBody.concat(extra || []).map(function (l) {
      var href = l && l.url ? F.safeUrl(l.url) : null;
      if (!href || hrefs[href]) return null;
      hrefs[href] = true;
      return { href: href, label: l.label || F.host(href) };
    }).filter(Boolean);
    if (kept.length) {
      var row = el("div", "why-row why-kept");
      row.appendChild(el("div", "why-when", "Links"));
      var chips = el("p", "why-links");
      kept.forEach(function (l) { chips.appendChild(linkTo(l.href, l.label + " \u2197", "chip")); });
      row.appendChild(chips);
      box.appendChild(row);
    }
    var ctx = contextFold(from);
    if (ctx) {
      var last = el("div", "why-row why-ctx");
      last.appendChild(ctx);
      box.appendChild(last);
    }
    return box;
  }

  // ----- Start it -----
  // One section for every way the Desk can help you begin: pick what you want made, say the details, press Prepare.
  // A reply is prepared as a draft (sent only on your click); a plan goes to Work. For a doc or a sheet the run
  // writes the content and the Desk then makes the Google file from it in your own Drive (v78, function make-file):
  // by itself when the run finishes with the page open, or from the buttons on the finished run.

  var START_KINDS = [
    { id: "reply", label: "Draft a reply" },
    { id: "doc", label: "Create a doc" },
    { id: "sheet", label: "Create a sheet" },
    { id: "plan", label: "Write a plan" },
  ];

  // v78: what a run must write so that a Google file can be made from it. Sent with the plan note and again with
  // Start, because the worker only sees what you tell it at Start.
  var MAKE_FORMAT = {
    doc: "Write the complete document in the drafts, in Markdown (headings, lists, tables): one draft, or up to four drafts in order when it is long, each under 3,500 characters. Only the document itself in the drafts; the Desk makes the Google Doc from them.",
    sheet: "Write the complete table in the drafts as Markdown tables: for each tab a line starting with '## ' and the tab name, then one table with the header row first. Formulas may start with =. Only the tables in the drafts; the Desk makes the Google Sheet from them.",
  };
  var MAKE_KEY = "desk.make";

  // Which tasks are waiting for a Google file from their next run: { taskId: { kind: "doc" | "sheet", at } }, kept in
  // the browser. `at` is when you asked: only a run that finishes after it gets the file by itself.
  function makeAll() {
    try { var v = JSON.parse(localStorage.getItem(MAKE_KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch (_) { return {}; }
  }
  function makeWanted() {
    var all = makeAll(), out = {};
    Object.keys(all).forEach(function (id) { if (all[id] && (all[id].kind === "doc" || all[id].kind === "sheet")) out[id] = all[id].kind; });
    return out;
  }
  function rememberMake(taskId, kind) {
    var all = makeAll();
    if (kind) all[taskId] = { kind: kind, at: Date.now() }; else delete all[taskId];
    try { localStorage.setItem(MAKE_KEY, JSON.stringify(all)); } catch (_) { /* the buttons on the run remain */ }
  }
  function madeFile(run, kind) {
    return (Array.isArray(run.outputs) ? run.outputs : []).filter(function (o) { return o && o.made === kind && typeof o.url === "string"; })[0] || null;
  }

  // Makes the Google Doc or Sheet of a finished run. The function reads the content from the stored run.
  async function makeFile(run, kind) {
    var key = "make:" + run.id;
    if (state.runBusy[key]) return;
    state.runBusy[key] = kind;
    delete state.runMsg[key];
    render();
    var words = "The file could not be created. Try again.";
    var ok = false;
    try {
      var res = await sb.functions.invoke("make-file", { body: { run_id: run.id, kind: kind } });
      var data = res && !res.error ? res.data : null;
      if (data && data.ok === true && data.run && typeof data.run === "object") {
        ok = true;
        storeRun(data.run);
        if (run.task_id !== null && run.task_id !== undefined) rememberMake(run.task_id, null);
        toast("The Google " + (kind === "doc" ? "Doc" : "Sheet") + " is in your Drive. Its link is on the run and on the task.", null);
      } else {
        words = (await failureWords(res, words)).words;
      }
    } catch (_) { /* told below */ }
    delete state.runBusy[key];
    if (!ok) state.runMsg[key] = words;
    render();
  }

  // A finished run whose task asked for a file gets it without another click, once.
  var makeTried = {};
  function makeIfWanted(run) {
    if (!run || run.status !== "done" || run.task_id === null || run.task_id === undefined || makeTried[run.id]) return;
    var want = makeAll()[run.task_id];
    var kind = want ? want.kind : "";
    if ((kind !== "doc" && kind !== "sheet") || madeFile(run, kind)) return;
    // Only the run you asked the file from: one that finished after you asked.
    if (!run.finished_at || !(new Date(run.finished_at).getTime() > Number(want.at))) return;
    makeTried[run.id] = true;
    makeFile(run, kind);
  }

  // The buttons on a finished run: make a Google Doc or a Google Sheet from what it wrote.
  function makeButtons(box, run) {
    if (run.status !== "done" || (!runDrafts(run).length && !trimmed(run.result))) return;
    var key = "make:" + run.id;
    var busy = state.runBusy[key];
    var line = el("div", "run-make");
    [["doc", "Google Doc"], ["sheet", "Google Sheet"]].forEach(function (k) {
      if (madeFile(run, k[0])) return;
      var b = button(busy === k[0] ? "Creating the " + k[1] + "..." : "Make a " + k[1] + " from this", "btn", function () { makeFile(run, k[0]); });
      b.disabled = !!busy;
      line.appendChild(b);
    });
    if (!line.childNodes.length) return;
    line.appendChild(el("span", "fine", "A new file in your own Drive. Nothing is shared."));
    box.appendChild(line);
    if (state.runMsg[key]) {
      var bad = el("p", "error", state.runMsg[key]);
      bad.setAttribute("role", "alert");
      box.appendChild(bad);
    }
  }

  function startChoice(task) {
    if (!state.startIt[task.id]) state.startIt[task.id] = { kind: "", text: "", error: "" };
    return state.startIt[task.id];
  }

  function prepareStart(task) {
    var c = startChoice(task);
    var text = trimmed(c.text);
    c.error = "";
    state.startOpen2[task.id] = true;
    if (!c.kind) { c.error = "Choose what you want first: a reply, a doc, a sheet or a plan."; render(); return; }
    if (c.kind === "reply") {
      runInstruct("task", task.id, "Draft a reply." + (text ? " " + text : ""));
      return;
    }
    if ((c.kind === "doc" || c.kind === "sheet") && !text) { c.error = "Say what the " + c.kind + " should contain."; render(); return; }
    var note = text;
    if (c.kind === "doc") note = "What I want at the end is a Google Doc. It should contain: " + text + " " + MAKE_FORMAT.doc;
    if (c.kind === "sheet") note = "What I want at the end is a Google Sheet. It should have: " + text + " " + MAKE_FORMAT.sheet;
    planTask(task.id, plannedRunOf(task.id), note);
    if (c.kind !== "plan") {
      rememberMake(task.id, c.kind);
      toast("The Desk is planning the " + c.kind + ". Check the plan and press Start; the Google file is made when it finishes.", null);
    }
    c.text = "";
    render();
  }

  function startItBox(task, where) {
    var c = startChoice(task);
    var key = startKey("task", task.id);
    var st = insState(key);
    var busy = st.busy || !!state.runBusy[taskKey(task.id)];
    var box = el("div", "start-it");
    var kinds = el("div", "start-kinds");
    START_KINDS.forEach(function (k) {
      var b = button(k.label, "btn" + (c.kind === k.id ? " on" : ""), function () { c.kind = c.kind === k.id ? "" : k.id; c.error = ""; render(); });
      b.setAttribute("aria-pressed", c.kind === k.id ? "true" : "false");
      kinds.appendChild(b);
    });
    box.appendChild(kinds);
    var fid = "start-" + where + "-" + task.id;
    var lab = el("label", "fine start-label", "Give it the details: what it should contain and where the data comes from");
    lab.htmlFor = fid;
    box.appendChild(lab);
    var area = document.createElement("textarea");
    area.id = fid;
    area.className = "start-text";
    area.rows = 3;
    area.maxLength = INSTRUCT_MAX;
    area.value = c.text;
    area.readOnly = busy;
    area.setAttribute("data-keep", fid);
    area.addEventListener("input", function () { c.text = area.value; });
    box.appendChild(area);
    var line = el("div", "start-go");
    var go = button(busy ? "Preparing..." : "Prepare", "primary", function () { prepareStart(task); });
    go.disabled = busy;
    line.appendChild(go);
    line.appendChild(el("span", "fine", c.kind === "doc" || c.kind === "sheet"
      ? "The Desk writes the content, then makes the file in your own Drive. Nothing is shared."
      : "Nothing is sent or changed without your click."));
    box.appendChild(line);
    if (c.error || st.error) {
      var bad = el("p", "error", c.error || st.error);
      bad.setAttribute("role", "alert");
      box.appendChild(bad);
    }
    if (st.answer) instructAnswer(box, "task", task.id, where, st);
    var run = activeRunOf(task.id) || plannedRunOf(task.id);
    if (run) {
      var note = el("p", "fine start-run");
      note.appendChild(document.createTextNode(run.status === "planned" ? "A plan is written for this task. " : "The Desk is working on this task. "));
      note.appendChild(button(run.status === "planned" ? "Show it" : "Open it in Work", "quiet", function () {
        if ($("task-dialog").open) $("task-dialog").close();
        if (run.status === "planned") { state.planOpen[task.id] = true; goToTask(task); } else goToRun(run);
      }));
      box.appendChild(note);
    }
    return box;
  }

  // Start it sits in a fold that is closed until you open it. It opens by itself while the Desk is preparing
  // something there or has an answer waiting, and remembers your choice otherwise.
  function startFold(task, where, className) {
    var st = insState(startKey("task", task.id));
    var c = startChoice(task);
    var fold = el("details", "start-fold " + className);
    var chosen = state.startOpen2[task.id];
    fold.open = chosen === undefined ? !!(st.busy || st.answer || st.error || c.error) : !!chosen;
    fold.appendChild(el("summary", "start-sum", "Start it"));
    fold.addEventListener("toggle", function () { state.startOpen2[task.id] = fold.open; });
    fold.appendChild(startItBox(task, where));
    return fold;
  }

  // The task opened in a list: context on the left, doing on the right.
  function taskCard(task, row, where, extra) {
    var open = task.status === "open";
    var box = el("div", "fold-body task-open tcard");
    if (extra && extra.length) {
      var tags = el("p", "fine task-tags");
      extra.forEach(function (x, i) { if (i) tags.appendChild(document.createTextNode(" · ")); tags.appendChild(x); });
      box.appendChild(tags);
    }
    var late = lateNote(task);
    if (late) box.appendChild(el("p", "trow-late", late));
    var grid = el("div", "tcard-grid");
    var main = el("div", "tcard-main");
    var rail = el("div", "tcard-rail");
    var why = whyNodes(task);
    if (why.length) {
      var whyBox = sect("Why this is on your list", "sect-why");
      why.forEach(function (n) { whyBox.appendChild(n); });
      main.appendChild(whyBox);
    }
    main.appendChild(summaryBox(task));
    if (open) main.appendChild(startFold(task, where, "sect sect-start"));
    if (open) {
      rail.appendChild(dueBox(task));
      rail.appendChild(detailsBox(task));
    }
    var actions = el("div", "actions tcard-acts");
    if (open) actions.appendChild(button("Done", "primary", function () { finishTask(task, row); }));
    actions.appendChild(button("Open task", "btn", function () { openTask(task); }));
    if (open) actions.appendChild(button("Drop", "btn subtle", function () {
      saveTask(task.id, { status: "dropped", done_at: new Date().toISOString() });
      toast("Task dropped.", function () { saveTask(task.id, { status: "open", done_at: null }); });
    }));
    rail.appendChild(actions);
    var steps = Array.isArray(task.steps) ? task.steps : [];
    rail.appendChild(el("p", "fine tcard-more", (steps.length ? steps.filter(function (x) { return x && x.done; }).length + " of " + steps.length + " steps done. " : "") + "Task " + taskNo(task) + ". Steps, notes, documents and history are on the task page."));
    grid.appendChild(main);
    grid.appendChild(rail);
    box.appendChild(grid);
    return box;
  }

  // ----- The task page: the parts the editor does not hold as plain fields -----

  function drawPageStart() {
    var dialog = $("task-dialog");
    if (!dialog.open || !draft || !draft.id) return;
    var task = state.tasks.filter(function (t) { return sameId(t.id, draft.id); })[0];
    var box = $("td-start");
    box.textContent = "";
    $("td-start-box").hidden = !task || task.status !== "open";
    if (task && task.status === "open") box.appendChild(startFold(task, "page", "start-fold-page"));
    drawPageMade(task);
  }

  function drawPageMade(task) {
    var made = $("td-made");
    made.textContent = "";
    var runs = task ? runsOfTask(task.id) : [];
    runs.forEach(function (run) {
      var line = el("div", "td-link");
      line.appendChild(el("span", "kind", run.status === "planned" ? "Plan" : RUN_ACTIVE[run.status] ? "Working" : "Result"));
      line.appendChild(button(run.title || "Work on this task", "ref", function () {
        $("task-dialog").close();
        if (run.status === "planned") { state.planOpen[task.id] = true; goToTask(task); } else goToRun(run);
      }));
      made.appendChild(line);
      (Array.isArray(run.outputs) ? run.outputs : []).forEach(function (o) {
        var href = o && typeof o.url === "string" ? httpsLink(o.url.trim()) : null;
        if (!href) return;
        var l = el("div", "td-link");
        l.appendChild(el("span", "kind", "File"));
        l.appendChild(linkTo(href, (typeof o.label === "string" && o.label.trim() ? o.label.trim() : F.host(href)) + " ↗", "chip"));
        made.appendChild(l);
      });
    });
    if (!runs.length) made.appendChild(el("p", "empty", "Nothing yet. What the Desk prepares for this task is listed here."));
  }

  function drawPageDueChips() {
    var box = $("td-due-chips");
    box.textContent = "";
    var cur = $("td-due").value || null;
    dueChoices(cur).forEach(function (c) {
      var b = button(c.label, "filter small" + (cur === c.day ? " on" : ""), function () { $("td-due").value = c.day; drawPageDueChips(); });
      b.setAttribute("aria-pressed", cur === c.day ? "true" : "false");
      box.appendChild(b);
    });
    if (cur) box.appendChild(button("No date", "quiet", function () { $("td-due").value = ""; drawPageDueChips(); }));
  }

  function historyLines(task) {
    var out = [];
    var day = function (iso) { return shortDate(new Date(iso)); };
    var from = sourceItemOf(task.source_item_id);
    if (task.created_at) out.push({ when: day(task.created_at), text: from ? (fromNotes(from) ? "Made from a meeting" : "Made from a message" + (askedParts(task) && !trimmed(task.asked_by) ? " by " + askedParts(task).name : "")) : ownSources(task).length ? "Added from a meeting" : "Added by you" });
    if (task.first_due_on && task.slips) out.push({ when: shortDate(new Date(task.first_due_on + "T12:00:00")), text: "First due date. Moved later " + (task.slips === 1 ? "once" : task.slips + " times") + " since." });
    runsOfTask(task.id).slice().reverse().forEach(function (run) {
      out.push({ when: day(run.created_at), text: run.status === "planned" ? "The Desk wrote a plan" : RUN_ACTIVE[run.status] ? "The Desk started working on it" : "The Desk worked on it" });
    });
    var planned = task.status === "open" ? planWhenText(task) : null;
    if (planned) out.push({ when: "Now", text: "Planned for " + planned });
    if (task.done_at) out.push({ when: day(task.done_at), text: task.status === "dropped" ? "Dropped" : "Done" });
    return out;
  }

  // Fills the read-only parts of the task page: why, the project, history, what was made.
  function drawPageContext(task) {
    var saved = task && task.id ? state.tasks.filter(function (t) { return sameId(t.id, task.id); })[0] : null;
    var why = $("td-why");
    why.textContent = "";
    var nodes = saved ? whyNodes(saved) : [];
    if (!nodes.length && task.source_item_id) {
      var line = el("p", "hint");
      if (writeSource(line, task.source_item_id)) nodes = [line];
      var fromItem = sourceItemOf(task.source_item_id);
      var fold = fromItem ? sourceFold(fromItem) : null;
      if (fold) { fold.open = true; nodes.push(fold); }
    }
    nodes.forEach(function (n) { why.appendChild(n); });
    $("td-why-box").hidden = !nodes.length;
    $("td-why-box").className = "tp-card tp-why" + (ORGS[task.space] ? " org-" + task.space : "");

    var p = projectById(task.project_id);
    $("td-proj-box").hidden = !p;
    var pb = $("td-proj");
    pb.textContent = "";
    if (p) {
      $("td-proj-name").textContent = "The project: " + projectLabel(p);
      if (p.next_step) pb.appendChild(el("p", "gist", "Next step: " + p.next_step));
      else if (p.what) pb.appendChild(el("p", "gist", p.what));
      var n = openTasksOf(p).length;
      pb.appendChild(el("p", "fine", n + (n === 1 ? " open task" : " open tasks") + (p.reviewed_at ? " · reviewed " + shortDate(new Date(p.reviewed_at)) : "")));
      pb.appendChild(button("Open the project", "quiet", function () {
        $("task-dialog").close();
        clearSearch();
        state.openProject = isTopLevel(p) ? p.id : p.parent_id;
        showView("projects");
      }));
    }

    var hist = $("td-history");
    hist.textContent = "";
    var lines = saved ? historyLines(saved) : [];
    lines.forEach(function (x) {
      var row = el("div", "hist-row");
      row.appendChild(el("span", "hist-when", x.when));
      row.appendChild(el("span", "hist-text", x.text));
      hist.appendChild(row);
    });
    $("td-history-box").hidden = !lines.length;
    $("td-start-box").hidden = !saved || saved.status !== "open";
    drawPageStart();
    if (!saved) drawPageMade(null);
  }

  // ---------- The planner: the Desk's own calendar ----------
  // plan.js works out when each open task can be done, around the meetings the Desk already has and inside your
  // working hours. Nothing is written to any calendar. The plan covers every organisation, because your time is one;
  // the organisation filter only chooses what is shown.

  var Plan = window.DeskPlan;
  var PLAN_ANCHOR_KEY = "desk.plan-anchor";
  var MINUTE = 60 * 1000;
  var EST_CHOICES = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480];
  var WEEKDAYS = [{ d: 1, l: "Mon" }, { d: 2, l: "Tue" }, { d: 3, l: "Wed" }, { d: 4, l: "Thu" }, { d: 5, l: "Fri" }, { d: 6, l: "Sat" }, { d: 0, l: "Sun" }];

  function plannerSettings() {
    return Plan.settingsOf(state.planSettings);
  }

  // True when the task belongs to the project of the daily protected block (or to one of its topics), in any organisation.
  function inProtectedBlock(task) {
    var name = plannerSettings().block_project.toLowerCase();
    if (!name) return false;
    var p = projectById(task.project_id);
    if (!p) return false;
    var top = parentOf(p) || p;
    return String(top.name).toLowerCase() === name || String(p.name).toLowerCase() === name;
  }

  function planMeetings() {
    return state.meetings.filter(function (m) { return m.status !== "cancelled" && m.my_response !== "declined" && !m.all_day; });
  }

  // A short fingerprint of everything the plan depends on.
  function planSignature() {
    var parts = [JSON.stringify(plannerSettings())];
    state.tasks.forEach(function (t) {
      if (t.status !== "open") return;
      parts.push([t.id, t.est_minutes, t.due_on, t.deadline_hard, t.start_on, t.auto_schedule, t.pinned_at, t.urgent, t.horizon, t.project_id, t.slips].join(","));
    });
    planMeetings().forEach(function (m) { parts.push([m.id, m.starts_at, m.ends_at].join(",")); });
    planHolds().forEach(function (h) { parts.push("hold," + h.start + "," + h.end); });
    var text = parts.join("|");
    var h = 5381;
    for (var i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return String(h) + ":" + text.length;
  }

  function buildPlan(at) {
    return Plan.build({ tasks: state.tasks, meetings: planMeetings(), now: at, settings: state.planSettings, inBlock: inProtectedBlock, holds: planHolds() });
  }

  // ----- Push: time kept free for work you cannot stop -----
  // A push is a stretch from now (an hour, rounded up to the quarter) in which the planner places nothing, so the task
  // that was running and everything after it move later; what no longer fits today goes to the next working day.
  // Pushes are saved with your planner settings, so the phone and the computer show the same plan.
  var PUSH_MINUTES = 60;

  // The pushes that have not ended yet, as { start, end } in ms.
  function planHolds() {
    var raw = state.planSettings && Array.isArray(state.planSettings.holds) ? state.planSettings.holds : [];
    var now = Date.now();
    return raw.map(function (h) {
      return { start: Date.parse(h && h.start), end: Date.parse(h && h.end) };
    }).filter(function (h) { return isFinite(h.start) && isFinite(h.end) && h.end > h.start && h.end > now; });
  }

  // The push running now, if any (pushes that touch are counted as one).
  function holdNow() {
    var now = Date.now();
    var list = planHolds().sort(function (a, b) { return a.start - b.start; });
    var cur = null;
    list.forEach(function (h) {
      if (cur && h.start <= cur.end) { cur.end = Math.max(cur.end, h.end); return; }
      if (!cur && h.start <= now && now < h.end) cur = { start: h.start, end: h.end };
    });
    return cur;
  }

  async function saveHolds(list, message, undo) {
    var rows = list.slice(-20).map(function (h) { return { start: new Date(h.start).toISOString(), end: new Date(h.end).toISOString() }; });
    var before = state.planSettings && state.planSettings.holds;
    state.planSettings = Object.assign({}, state.planSettings || {}, { holds: rows });
    render();
    var res = await sb.from("planner_settings").update({ holds: rows }).eq("id", true);
    if (res.error) {
      state.planSettings = Object.assign({}, state.planSettings, { holds: before || [] });
      render();
      notice("The push did not save: " + res.error.message);
      return false;
    }
    toast(message, undo || null);
    return true;
  }

  // Push: keep the next hour free (or one more hour after a push that is running), and move the plan later.
  function pushPlan() {
    var now = Date.now();
    var before = planHolds();
    var cur = holdNow();
    var q = 15 * MINUTE;
    var list;
    var until;
    if (cur) {
      until = cur.end + PUSH_MINUTES * MINUTE;
      list = before.concat([{ start: cur.end, end: until }]);
    } else {
      until = Math.ceil((now + PUSH_MINUTES * MINUTE) / q) * q;
      list = before.concat([{ start: now, end: until }]);
    }
    saveHolds(list, "Pushed. Nothing is planned until " + clock(new Date(until)) + "; the rest moves later.", function () {
      saveHolds(before, "The push was undone.", null);
    });
  }

  // Ends the push that is running: the plan is made again from now.
  function endPush() {
    var now = Date.now();
    var before = planHolds();
    var cur = holdNow();
    var list = before.filter(function (h) { return h.start > now && (!cur || h.start > cur.end); });
    saveHolds(list, "The push has ended. Your plan starts again now.", function () {
      saveHolds(before, "The push is back.", null);
    });
  }

  // The plan holds still while you work: it is made again only when something it depends on changes (a task is ticked,
  // a meeting lands, a setting changes), when a task's time has run out with the task still open, or on a new day.
  function currentPlan() {
    var now = Date.now();
    var sig = planSignature();
    var a = state.planAnchor;
    if (!a) {
      try { a = JSON.parse(localStorage.getItem(PLAN_ANCHOR_KEY) || "null"); } catch (_) { a = null; }
    }
    var plan = null;
    var keep = a && a.sig === sig && typeof a.at === "number" && a.at <= now && now - a.at < 18 * 60 * MINUTE;
    if (keep) {
      plan = buildPlan(a.at);
      if (plan.slots.some(function (s) { return s.end <= now; })) keep = false;
    }
    if (!keep) {
      a = { at: now, sig: sig };
      try { localStorage.setItem(PLAN_ANCHOR_KEY, JSON.stringify(a)); } catch (_) { /* private mode: kept in memory only */ }
      plan = buildPlan(now);
    }
    state.planAnchor = a;
    return plan;
  }

  function durText(minutes) {
    var m = Math.round(minutes);
    if (m < 60) return m + "m";
    return Math.floor(m / 60) + "h" + (m % 60 ? " " + (m % 60) + "m" : "");
  }

  // "Today", "Tomorrow", "Wed 9": the working day a moment belongs to (01:00 still belongs to the day before).
  function planDayLabel(ms, long) {
    var s = plannerSettings();
    var day = Plan.workDayOf(ms, s);
    var today = Plan.workDayOf(Date.now(), s);
    if (day === today) return "Today";
    if (day === Plan.addDays(today, 1)) return "Tomorrow";
    var d = new Date(day);
    return d.toLocaleDateString([], { weekday: long ? "long" : "short" }) + " " + d.getDate() + (long ? " " + d.toLocaleDateString([], { month: "short" }) : "");
  }

  // "Today 15:00", "Wed 9 00:00": when a task is planned, for the quiet line of its row.
  function planWhenText(task) {
    var list = state.plan && state.plan.when[task.id];
    if (!list || !list.length) return null;
    var first = list[0];
    return planDayLabel(first.start) + " " + clock(new Date(first.start)) + (list.length > 1 ? " (" + list.length + " parts)" : "");
  }

  // "will not fit before Fri": said on a task that the plan cannot finish before its due date.
  function planRiskPill(task) {
    var r = state.plan && state.plan.risk[task.id];
    if (!r || !task.due_on || daysFrom(task.due_on) < 0) return null;
    var d = new Date(task.due_on + "T12:00:00");
    var day = daysFrom(task.due_on) === 0 ? "today" : daysFrom(task.due_on) <= 6 ? d.toLocaleDateString([], { weekday: "short" }) : shortDate(d);
    return pill("no room before " + day, r === "hard" ? "now" : "soon", "pill-risk");
  }

  // One entry of a day: a meeting or one stretch of a task.
  function planEntries(day) {
    var s = plannerSettings();
    var out = [];
    planMeetings().forEach(function (m) {
      var a = meetingDate(m).getTime();
      var b = meetingEnd(m).getTime();
      if (Plan.workDayOf(a, s) !== day) return;
      out.push({ kind: "meeting", meeting: m, space: m.space, start: a, end: b });
    });
    ((state.plan && state.plan.slots) || []).forEach(function (x) {
      if (Plan.workDayOf(x.start, s) !== day) return;
      out.push({ kind: "task", task: x.task, space: x.task.space, start: x.start, end: x.end, slot: x });
    });
    return out.sort(function (x, y) { return x.start - y.start || (x.kind === "meeting" ? -1 : 1); });
  }

  // A line of the day's plan: the time, then what it is. A task can be ticked off here; its title opens it in Tasks.
  function planRow(e, now) {
    var isTask = e.kind === "task";
    var running = e.start <= now && now < e.end;
    var row = el("div", "prow " + (isTask ? "prow-task" : "prow-meeting") + (running ? " is-now" : "") + (e.end <= now ? " is-past" : ""));
    orgMark(row, e.space);
    if (isTask) row.setAttribute("data-plan-task", e.task.id);
    var time = el("div", "prow-time");
    time.appendChild(el("span", "prow-start", clock(new Date(e.start))));
    time.appendChild(el("span", "prow-len", durText((e.end - e.start) / MINUTE)));
    row.appendChild(time);
    if (isTask) {
      var tick = document.createElement("input");
      tick.type = "checkbox";
      tick.className = "round prow-check";
      tick.setAttribute("aria-label", "Mark task done");
      tick.addEventListener("change", function () { if (tick.checked) finishTask(e.task, row); });
      row.appendChild(tick);
    } else {
      row.appendChild(el("span", "prow-cal"));
    }
    var main = el("div", "prow-main");
    main.appendChild(button(isTask ? e.task.title : e.meeting.title, "prow-title", function () {
      if (isTask) goToTask(e.task); else goToMeeting(e.meeting);
    }));
    var quiet = [];
    if (isTask) {
      if (e.slot.parts > 1) quiet.push("part " + e.slot.part + " of " + e.slot.parts);
      var name = projectName(e.task);
      if (name) quiet.push(name);
      if (e.slot.fixed) quiet.push("fixed time");
      else if (e.slot.block) quiet.push("protected block");
      if (e.task.due_on && daysFrom(e.task.due_on) >= 0) quiet.push(duePill(e.task.due_on).text + (e.task.deadline_hard ? ", cannot move" : ""));
    } else {
      quiet.push("Meeting · " + clock(new Date(e.start)) + " to " + clock(new Date(e.end)));
      var others = (e.meeting.attendees || []).filter(function (a) { return a && !a.self; }).length;
      if (others) quiet.push(others + (others === 1 ? " other" : " others"));
    }
    main.appendChild(el("div", "prow-quiet", quiet.join(" · ")));
    row.appendChild(main);
    var st = el("div", "prow-state");
    if (running) st.appendChild(isTask ? stateText("Now", "now") : el("span", "state prow-running", "Now"));
    if (ORGS[e.space]) {
      var tag = el("span", "org-tag", spaceLabel(e.space));
      tag.setAttribute("aria-hidden", "true"); // the row already says its organisation to a screen reader
      st.appendChild(tag);
    }
    if (isTask) {
      var risk = planRiskPill(e.task);
      var pills = taskPills(e.task);
      if (risk && !pills.some(function (p) { return p.classList.contains("pill-risk"); })) pills.push(risk);
      pills.slice(0, 2).forEach(function (p) { st.appendChild(p); });
      var mv = button("Move", "quiet prow-move", function () {
        state.moveOpen = sameId(state.moveOpen, e.task.id + ":" + e.start) ? null : e.task.id + ":" + e.start;
        render();
      });
      mv.setAttribute("aria-expanded", sameId(state.moveOpen, e.task.id + ":" + e.start) ? "true" : "false");
      st.appendChild(mv);
    } else if (e.meeting.join_url && e.end > now && e.start - now < 15 * MINUTE) {
      st.appendChild(linkTo(e.meeting.join_url, "Join", "btn join small"));
    }
    row.appendChild(st);
    if (isTask && sameId(state.moveOpen, e.task.id + ":" + e.start)) row.appendChild(moveMenu(e.task));
    return row;
  }

  function entryHit(e) {
    return e.kind === "task" ? hit(taskParts(e.task)) : hit(meetingParts(e.meeting));
  }

  // The line of a push in the day's plan: the time it keeps free.
  function holdRow(h, now) {
    var row = el("div", "prow prow-hold");
    var time = el("div", "prow-time");
    time.appendChild(el("span", "prow-start", clock(new Date(h.start))));
    time.appendChild(el("span", "prow-len", durText((h.end - h.start) / MINUTE)));
    row.appendChild(time);
    row.appendChild(el("span", "prow-cal"));
    var main = el("div", "prow-main");
    main.appendChild(el("p", "prow-title prow-hold-title", "Kept free by your push"));
    main.appendChild(el("div", "prow-quiet", "Until " + clock(new Date(h.end)) + " · your tasks start again after it"));
    row.appendChild(main);
    var st = el("div", "prow-state");
    if (h.start <= now) st.appendChild(stateText("Now", "now"));
    row.appendChild(st);
    return row;
  }

  // Now: what the plan has for this moment, with Push for when you are in work that cannot stop.
  function renderCoverNow() {
    var box = $("cv-now");
    if (!box) return 0;
    var now = Date.now();
    box.textContent = "";
    box.className = "tsec cv-block next-up now-panel";
    var entries = planEntries(Plan.workDayOf(now, plannerSettings())).filter(function (e) { return e.start <= now && now < e.end; });
    var running = entries.filter(function (e) { return e.kind === "task"; })[0];
    var meeting = entries.filter(function (e) { return e.kind === "meeting"; })[0];
    var hold = holdNow();
    var main = el("div", "next-main");
    var top = el("p", "next-label");
    top.appendChild(el("span", null, "Now"));
    main.appendChild(top);
    var actions = el("div", "actions next-acts");
    var pushBtn = function (label) {
      var b = button(label, "primary", pushPlan);
      b.setAttribute("data-push", "1");
      return b;
    };
    if (hold) {
      main.appendChild(el("h2", "next-title", "Time kept free for what you are doing"));
      main.appendChild(el("p", "next-when", "Until " + clock(new Date(hold.end)) + ". Your tasks start again after it."));
      actions.appendChild(pushBtn("Push 1 more hour"));
      actions.appendChild(button("End push", "btn", endPush));
    } else if (running) {
      var t = running.task;
      orgMark(box, t.space);
      main.appendChild(el("h2", "next-title", t.title));
      var left = Math.max(1, Math.round((running.end - now) / MINUTE));
      var quiet = [clock(new Date(running.start)) + " to " + clock(new Date(running.end)), durText(left) + " left"];
      if (running.slot.parts > 1) quiet.push("part " + running.slot.part + " of " + running.slot.parts);
      var name = projectName(t);
      if (name) quiet.push(name);
      if (running.slot.fixed) quiet.push("fixed time");
      main.appendChild(el("p", "next-when", quiet.join(" · ")));
      actions.appendChild(button("Done", "btn", function () { finishTask(t, null); }));
      actions.appendChild(button("Open", "btn", function () { goToTask(t); }));
      if (!running.slot.fixed) actions.appendChild(pushBtn("Push"));
    } else if (meeting) {
      orgMark(box, meeting.space);
      box.classList.add("is-call");
      main.appendChild(el("h2", "next-title", meeting.meeting.title || "Meeting"));
      main.appendChild(el("p", "next-when", "Meeting · " + clock(new Date(meeting.start)) + " to " + clock(new Date(meeting.end))));
      var join = httpsLink(meeting.meeting.join_url);
      if (join) actions.appendChild(linkTo(join, "Join", "btn join big"));
      if (canPrep(meeting.meeting)) actions.appendChild(prepButton(meeting.meeting, now, false));
    } else {
      var next = ((state.plan && state.plan.slots) || []).filter(function (x) { return x.start > now; })[0];
      main.appendChild(el("h2", "next-title", "Nothing is planned right now"));
      main.appendChild(el("p", "next-when", next
        ? "Next: " + next.task.title + ", " + planDayLabel(next.start) + " " + clock(new Date(next.start)) + "."
        : "Nothing more is planned."));
      // Already in something when the next task is about to start: push it before it begins.
      if (next && next.start - now <= PUSH_MINUTES * MINUTE && !next.fixed) actions.appendChild(pushBtn("Push"));
    }
    box.appendChild(main);
    if (actions.childNodes.length) box.appendChild(actions);
    return 1;
  }

  // Today: your plan for the rest of the working day, in the order of the clock. Returns how many rows it shows.
  function renderCoverPlan() {
    var now = Date.now();
    var s = plannerSettings();
    var day = Plan.workDayOf(now, s);
    var all = planEntries(day).filter(function (e) { return e.end > now; });
    var mine = all.filter(function (e) { return inFilter(e); });
    var tasks = mine.filter(function (e) { return e.kind === "task"; });
    var minutes = 0;
    tasks.forEach(function (e) { minutes += (e.end - e.start) / MINUTE; });
    var found = coverTaskList();
    var blk = coverBlock("cv-tasks", "Your plan today", tasks.length ? tasks.length + (tasks.length === 1 ? " task · " : " tasks · ") + durText(minutes) : "", "Week", "week");
    blk.box.classList.add("cv-plan");
    if (found.late) blk.state.appendChild(stateText(found.late + " late", "now", "cv-late"));
    var risky = Object.keys(state.plan.risk).filter(function (id) {
      var t = state.tasks.filter(function (x) { return String(x.id) === String(id); })[0];
      return t && inFilter(t);
    }).length;
    if (risky) blk.state.appendChild(stateText(risky + (risky === 1 ? " will miss its date" : " will miss their dates"), found.late ? "" : "now", "cv-late"));
    coverNeeds(blk, found.late + risky > 0);
    blk.body.classList.remove("rows");
    blk.body.classList.add("plan-list");
    var rows = needles.length ? mine.filter(entryHit) : mine;
    var hold = holdNow();
    if (hold && !needles.length) blk.body.appendChild(holdRow(hold, now));
    rows.forEach(function (e) { blk.body.appendChild(planRow(e, now)); });
    if (!rows.length && !needles.length) {
      var next = state.plan.slots.filter(function (x) { return inFilter(x.task); })[0];
      blk.body.appendChild(el("p", "empty plan-empty", next
        ? "Nothing more is planned for today. Next: " + planDayLabel(next.start) + " " + clock(new Date(next.start)) + ", " + next.task.title + "."
        : "Nothing is planned. Add a task and it will be placed in your free time."));
    }
    return rows.length;
  }

  // ----- Week -----

  var HOUR_PX = 56;

  // The Week view follows the calendar: this week, next week, or the two weeks after on one page.
  var WEEK_PAGES = [
    { id: 0, label: "This week", from: 0, weeks: 1 },
    { id: 1, label: "Next week", from: 1, weeks: 1 },
    { id: 2, label: "The 2 weeks after", from: 2, weeks: 2 },
  ];

  // Monday of the week your current working day is in.
  function thisMonday() {
    var today = Plan.workDayOf(Date.now(), plannerSettings());
    return Plan.addDays(today, -((new Date(today).getDay() + 6) % 7));
  }

  // The working days of the page being shown, Monday first.
  function weekDays() {
    var s = plannerSettings();
    var pg = WEEK_PAGES[state.weekPage] || WEEK_PAGES[0];
    var start = Plan.addDays(thisMonday(), pg.from * 7);
    var out = [];
    for (var n = 0; n < pg.weeks * 7; n++) {
      var d0 = Plan.addDays(start, n);
      if (s.days.indexOf(new Date(d0).getDay()) !== -1) out.push(d0);
    }
    return out;
  }

  // One block on the week grid.
  function weekBlock(e, top, height, now) {
    var isTask = e.kind === "task";
    var cls = "wk-ev " + (isTask ? "wk-task" : "wk-meeting") + (height < 18 ? " wk-small wk-tiny" : height < 30 ? " wk-small" : height < 48 ? " wk-mid" : "") +
      (inFilter(e) ? "" : " wk-other") + (e.end <= now ? " is-past" : "") + (isTask && e.slot.block ? " wk-block" : "") +
      (isTask && state.plan.risk[e.task.id] ? " wk-risk" : "");
    var node = el("div", cls);
    orgMark(node, e.space);
    node.style.top = top + "px";
    node.style.height = Math.max(height - 2, 12) + "px";
    var label = isTask ? e.task.title : e.meeting.title;
    var when = clock(new Date(e.start)) + " to " + clock(new Date(e.end));
    if (isTask) {
      node.setAttribute("data-plan-task", e.task.id);
      var tick = document.createElement("input");
      tick.type = "checkbox";
      tick.className = "round wk-check";
      tick.setAttribute("aria-label", "Mark task done: " + label);
      tick.addEventListener("change", function () { if (tick.checked) finishTask(e.task, null); });
      node.appendChild(tick);
    }
    var b = button(label, "wk-title", function () { if (isTask) openTask(e.task); else goToMeeting(e.meeting); });
    b.title = label + " · " + when;
    node.appendChild(b);
    var sub = isTask
      ? [durText((e.end - e.start) / MINUTE)].concat(e.slot.parts > 1 ? ["part " + e.slot.part + "/" + e.slot.parts] : [], e.slot.fixed ? ["fixed"] : [], e.task.due_on && daysFrom(e.task.due_on) >= 0 ? [duePill(e.task.due_on).text] : [])
      : [when];
    var subLine = el("div", "wk-sub", sub.join(" · "));
    node.appendChild(subLine);
    if (isTask) {
      if (e.slot.fixed) {
        var unfix = button("Unfix", "wk-unfix", function () { releaseTask(e.task); });
        unfix.title = "Place automatically again";
        unfix.setAttribute("aria-label", "Place automatically again: " + label);
        node.appendChild(unfix);
      }
      node.addEventListener("pointerdown", function (ev) { weekDrag(ev, e, node, subLine, "move"); });
      // One stretch can be made longer or shorter from its lower edge; a task in several parts is changed in its editor.
      if (e.slot.parts === 1) {
        var grip = el("div", "wk-grip");
        grip.title = "Drag to change the time needed";
        grip.addEventListener("pointerdown", function (ev) { ev.stopPropagation(); weekDrag(ev, e, node, subLine, "size"); });
        node.appendChild(grip);
      }
    }
    return node;
  }

  // ----- Moving tasks by hand -----
  // Dragging a task on the week grid fixes it at the time you drop it on (a quarter of an hour at a time); the rest of
  // the plan is made again around it. Dragging its lower edge changes the time it needs. Meetings cannot be moved:
  // the Desk does not write to your calendars. With a mouse or pen only; on a touch screen use Move on the day's list.

  var wkGeo = null; // set by weekGrid: where the minutes of a day sit on the grid, and its columns

  function wkMinuteAt(y) {
    var bands = wkGeo.bands;
    for (var i = 0; i < bands.length; i++) {
      var h = (bands[i].b - bands[i].a) / 60 * HOUR_PX;
      if (y < bands[i].top + h || i === bands.length - 1) {
        return Math.min(bands[i].b, bands[i].a + Math.max(0, y - bands[i].top) / HOUR_PX * 60);
      }
      if (y < bands[i + 1].top) return bands[i + 1].a; // on a break: the start of what follows
    }
    return 0;
  }

  function quarter(m) { return Math.round(m / 15) * 15; }

  function taskMinutes(task) {
    var m = Math.round(Number(task.est_minutes));
    return isFinite(m) && m >= 5 ? m : 60;
  }

  // Fixes a task at a time, with an Undo that puts it back as it was.
  function fixTaskAt(task, at) {
    var before = { auto_schedule: task.auto_schedule !== false, pinned_at: task.pinned_at || null };
    saveTask(task.id, { auto_schedule: false, pinned_at: new Date(at).toISOString() });
    toast("Fixed at " + planDayLabel(at) + " " + clock(new Date(at)) + ". The rest was planned around it.", function () { saveTask(task.id, before); });
  }

  function releaseTask(task) {
    var before = { auto_schedule: task.auto_schedule !== false, pinned_at: task.pinned_at || null };
    saveTask(task.id, { auto_schedule: true, pinned_at: null });
    toast("Placed automatically again.", function () { saveTask(task.id, before); });
  }

  // A new task, straight from the calendar: click an empty place for a one-hour task that starts there, or drag down
  // over an empty stretch to give it that length. The task page opens with the time filled in; the task is fixed at
  // that time once you save it. With a mouse or pen only.
  function newTaskAt(at, minutes) {
    var space = state.filter !== "all" ? state.filter : readPref("desk.task-space", "metaculus");
    var task = blankTask(space, "");
    task.auto_schedule = false;
    task.pinned_at = new Date(at).toISOString();
    task.est_minutes = minutes;
    showDialog(task, "A new task fixed at " + planDayLabel(at, true) + ", " + clock(new Date(at)) + " to " + clock(new Date(at + minutes * MINUTE)) + ". Give it a name, then save.");
    $("td-title").focus();
  }

  function weekNew(ev, col, d0) {
    if (ev.button !== 0 || ev.pointerType === "touch" || !wkGeo || state.wkDrag) return;
    if (ev.target.closest && ev.target.closest(".wk-ev, .wk-ghost")) return;
    var geo = wkGeo;
    var top0 = col.getBoundingClientRect().top;
    var m0 = Math.floor(wkMinuteAt(ev.clientY - top0) / 15) * 15;
    var soonest = Math.ceil(Date.now() / (15 * MINUTE)) * 15 * MINUTE;
    if (d0 + m0 * MINUTE < soonest) {
      // The part of today that has passed: start at the next quarter of an hour instead, when the click was close to it.
      if (soonest - (d0 + m0 * MINUTE) > 60 * MINUTE) return;
      m0 = (soonest - d0) / MINUTE;
    }
    ev.preventDefault();
    var len = 60, moved = false, y0 = ev.clientY;
    state.wkDrag = true;
    var ghost = el("div", "wk-ghost wk-ghost-new");
    ghost.appendChild(el("div", "wk-ghost-time"));
    ghost.appendChild(el("div", "wk-ghost-title", "New task"));
    col.appendChild(ghost);
    function draw() {
      var top = Math.round(geo.yMin(m0));
      ghost.style.top = top + "px";
      ghost.style.height = Math.max(Math.round(geo.yMin(m0 + len)) - top - 2, 14) + "px";
      ghost.firstChild.textContent = clock(new Date(d0 + m0 * MINUTE)) + " to " + clock(new Date(d0 + (m0 + len) * MINUTE));
    }
    draw();
    function move(pe) {
      if (!moved && Math.abs(pe.clientY - y0) < 5) return;
      moved = true;
      pe.preventDefault();
      len = Math.max(15, Math.min(960, quarter(wkMinuteAt(pe.clientY - top0)) - m0));
      draw();
    }
    function finish(cancelled) {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      state.wkDrag = false;
      if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
      if (!cancelled) newTaskAt(d0 + m0 * MINUTE, len);
    }
    function up() { finish(false); }
    function cancel() { finish(true); }
    function key(ke) { if (ke.key === "Escape") { ke.preventDefault(); finish(true); } }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  }

  function weekDrag(ev, e, node, subLine, mode) {
    if (ev.button !== 0 || ev.pointerType === "touch" || !wkGeo || state.wkDrag) return;
    if (mode === "move" && ev.target.closest && ev.target.closest("input, .wk-grip, .wk-unfix")) return;
    var geo = wkGeo;
    var x0 = ev.clientX, y0 = ev.clientY;
    var grab = ev.clientY - node.getBoundingClientRect().top;
    var est = taskMinutes(e.task);
    var day0 = Plan.workDayOf(e.start, plannerSettings());
    var startMin = (e.start - day0) / MINUTE;
    var subWas = subLine.textContent;
    var heightWas = node.style.height;
    var active = false, ghost = null, target = null;

    function move(pe) {
      if (!active) {
        if (Math.abs(pe.clientX - x0) + Math.abs(pe.clientY - y0) < 5) return;
        active = true;
        state.wkDrag = true;
        document.body.classList.add("wk-dragging-on");
        node.classList.add("wk-dragging");
        if (mode === "move") {
          ghost = el("div", "wk-ghost org org-" + e.task.space);
          ghost.appendChild(el("div", "wk-ghost-time"));
          ghost.appendChild(el("div", "wk-ghost-title", e.task.title));
        }
      }
      pe.preventDefault();
      if (mode === "move") {
        // The column under the pointer, or the nearest one.
        var at = 0, best = Infinity;
        var firstDay = Plan.workDayOf(Date.now(), plannerSettings());
        geo.cols.forEach(function (c, i) {
          if (geo.days[i] < firstDay) return;
          var r = c.getBoundingClientRect();
          var d = pe.clientX < r.left ? r.left - pe.clientX : pe.clientX > r.right ? pe.clientX - r.right : 0;
          if (d < best) { best = d; at = i; }
        });
        var col = geo.cols[at];
        var m = quarter(wkMinuteAt(pe.clientY - col.getBoundingClientRect().top - grab));
        var when = geo.days[at] + m * MINUTE;
        var soonest = Math.ceil(Date.now() / (15 * MINUTE)) * 15 * MINUTE;
        if (when < soonest) { when = soonest; m = (when - geo.days[at]) / MINUTE; }
        var top = Math.round(geo.yMin(m));
        ghost.style.top = top + "px";
        ghost.style.height = Math.max(Math.round(geo.yMin(m + est)) - top - 2, 14) + "px";
        ghost.firstChild.textContent = clock(new Date(when)) + " to " + clock(new Date(when + est * MINUTE));
        if (ghost.parentNode !== col) col.appendChild(ghost);
        target = { at: when };
      } else {
        var own = node.parentNode.getBoundingClientRect();
        var end = quarter(wkMinuteAt(pe.clientY - own.top));
        var len = Math.max(15, Math.min(960, end - startMin));
        node.style.height = Math.max(Math.round(geo.yMin(startMin + len)) - Math.round(geo.yMin(startMin)) - 2, 12) + "px";
        subLine.textContent = durText(len);
        target = { est: len };
      }
    }

    function finish(cancelled) {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      if (!active) return;
      // The click that ends a drag must not open the task.
      var eat = function (ce) { ce.stopPropagation(); ce.preventDefault(); };
      window.addEventListener("click", eat, true);
      setTimeout(function () { window.removeEventListener("click", eat, true); }, 0);
      state.wkDrag = false;
      document.body.classList.remove("wk-dragging-on");
      node.classList.remove("wk-dragging");
      if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
      if (cancelled || !target) {
        node.style.height = heightWas;
        subLine.textContent = subWas;
        return;
      }
      if (mode === "move") {
        if (target.at === e.start && e.slot.fixed) return;
        fixTaskAt(e.task, target.at);
      } else if (target.est !== est) {
        saveTask(e.task.id, { est_minutes: target.est });
        toast("Time needed: " + durText(target.est) + ".", function () { saveTask(e.task.id, { est_minutes: est }); });
      } else {
        node.style.height = heightWas;
        subLine.textContent = subWas;
      }
    }
    function up() { finish(false); }
    function cancel() { finish(true); }
    function key(ke) { if (ke.key === "Escape") { ke.preventDefault(); finish(true); } }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  }

  // Move, on a line of the day's plan: the next free times that hold the task, not before tomorrow or next week
  // (it stays placed automatically), a time of your own, and back to automatic for a task you fixed.
  function moveChoices(task) {
    var s = plannerSettings();
    var need = taskMinutes(task) * MINUTE;
    var mine = (state.plan.when[task.id] || [])[0];
    var out = [];
    var seen = {};
    state.plan.free.forEach(function (f) {
      if (out.length >= 3 || f.end - f.start < need || seen[f.day]) return;
      if (mine && f.start <= mine.start) return; // only later than where it is now
      seen[f.day] = true;
      out.push({ label: planDayLabel(f.start) + " " + clock(new Date(f.start)), run: function () { fixTaskAt(task, f.start); } });
    });
    var today = Plan.workDayOf(Date.now(), s);
    var after = function (label, day) {
      out.push({ label: label, run: function () {
        var before = { start_on: task.start_on || null, auto_schedule: task.auto_schedule !== false, pinned_at: task.pinned_at || null };
        saveTask(task.id, { start_on: Plan.dayKey(day), auto_schedule: true, pinned_at: null });
        toast("Not before " + dayWords(day) + ". It is still placed automatically.", function () { saveTask(task.id, before); });
      } });
    };
    var next = null, monday = null;
    for (var n = 1; n <= 14 && (!next || !monday); n++) {
      var d = Plan.addDays(today, n);
      var dow = new Date(d).getDay();
      if (!next && s.days.indexOf(dow) !== -1) next = d;
      if (!monday && dow === 1) monday = d;
    }
    if (next) after("Not before " + dayWords(next), next);
    if (monday && monday !== next) after("Not before next Monday", monday);
    out.push({ label: "Pick a time…", run: function () { openTask(task); } });
    if (task.auto_schedule === false) out.push({ label: "Place automatically again", run: function () { releaseTask(task); } });
    return out;
  }

  // "tomorrow", "Thu 10": a day inside a sentence.
  function dayWords(day) {
    var label = planDayLabel(day + 12 * 60 * MINUTE);
    return label === "Tomorrow" || label === "Today" ? label.toLowerCase() : label;
  }

  function moveMenu(task) {
    var box = el("div", "prow-menu");
    box.appendChild(el("span", "prow-menu-name", "Move to"));
    moveChoices(task).forEach(function (c) {
      box.appendChild(button(c.label, "btn small", function () { state.moveOpen = null; c.run(); }));
    });
    box.appendChild(button("Cancel", "quiet", function () { state.moveOpen = null; render(); }));
    return box;
  }

  function weekGrid(days, now) {
    var s = plannerSettings();
    var perDay = days.map(function (d0) { return planEntries(d0); });
    // The hours shown: your working hours and any meeting outside them. A stretch of two hours or more with nothing
    // in it on any day (the evening between your two sessions) is folded into a thin break.
    var spans = s.windows.map(function (w) { return { a: w.start, b: w.end }; });
    perDay.forEach(function (list, i) {
      list.forEach(function (e) { spans.push({ a: (e.start - days[i]) / MINUTE, b: (e.end - days[i]) / MINUTE }); });
    });
    spans = spans.map(function (x) { return { a: Math.max(0, Math.floor(x.a / 60) * 60), b: Math.min(36 * 60, Math.ceil(x.b / 60) * 60) }; })
      .sort(function (x, z) { return x.a - z.a; });
    var bands = [];
    spans.forEach(function (x) {
      var last = bands[bands.length - 1];
      if (last && x.a - last.b < 120) last.b = Math.max(last.b, x.b);
      else bands.push({ a: x.a, b: x.b });
    });
    var BREAK = 20;
    var total = 0;
    bands.forEach(function (b, i) { b.top = total; total += (b.b - b.a) / 60 * HOUR_PX + (i < bands.length - 1 ? BREAK : 0); });
    // Where a minute of the day sits on the grid; a minute inside a break sits on the break.
    var yMin = function (m) {
      for (var i = 0; i < bands.length; i++) {
        if (m <= bands[i].b) return bands[i].top + Math.max(0, m - bands[i].a) / 60 * HOUR_PX;
      }
      return total;
    };
    var y = function (ms, d0) { return Math.round(yMin((ms - d0) / MINUTE)); };

    var wrap = el("div", "wk-wrap");
    var grid = el("div", "wk-grid");
    grid.style.setProperty("--wk-days", String(days.length));
    if (days.length > 7) grid.classList.add("wk-two");
    grid.appendChild(el("div", "wk-corner"));
    var today = Plan.workDayOf(now, s);
    var monday = function (d0) { return new Date(d0).getDay() === 1 && d0 !== days[0]; };
    days.forEach(function (d0) {
      var d = new Date(d0);
      var head = el("div", "wk-head" + (d0 === today ? " is-today" : "") + (d0 < today ? " is-gone" : "") + (monday(d0) ? " wk-newweek" : ""));
      head.appendChild(el("span", "wk-dow", d.toLocaleDateString([], { weekday: "short" })));
      head.appendChild(el("span", "wk-dom", String(d.getDate())));
      grid.appendChild(head);
    });
    var cols = [];
    var gutter = el("div", "wk-gutter");
    gutter.style.height = total + "px";
    bands.forEach(function (b) {
      for (var m = b.a; m < b.b; m += 60) {
        var mark = el("div", "wk-hour", pad2((m / 60) % 24) + ":00");
        mark.style.top = Math.round(yMin(m)) + "px";
        gutter.appendChild(mark);
      }
    });
    grid.appendChild(gutter);
    days.forEach(function (d0, i) {
      var col = el("div", "wk-col" + (d0 === today ? " is-today" : "") + (d0 < today ? " is-gone" : "") + (monday(d0) ? " wk-newweek" : ""));
      cols.push(col);
      if (d0 >= today) col.addEventListener("pointerdown", function (ev) { weekNew(ev, col, d0); });
      col.style.height = total + "px";
      bands.forEach(function (b, bi) {
        for (var m = b.a + 60; m < b.b; m += 60) {
          var line = el("div", "wk-line" + (m === 1440 ? " wk-midnight" : ""));
          line.style.top = Math.round(yMin(m)) + "px";
          col.appendChild(line);
        }
        // Time outside your working hours is shaded.
        var edge = b.a;
        s.windows.concat([{ start: b.b, end: b.b }]).forEach(function (w) {
          var upTo = Math.min(Math.max(w.start, b.a), b.b);
          if (upTo > edge) {
            var shade = el("div", "wk-off");
            shade.style.top = Math.round(yMin(edge)) + "px";
            shade.style.height = Math.round((upTo - edge) / 60 * HOUR_PX) + "px";
            col.appendChild(shade);
          }
          edge = Math.max(edge, Math.min(w.end, b.b));
        });
        if (bi < bands.length - 1) {
          var gap = el("div", "wk-break");
          gap.style.top = Math.round(b.top + (b.b - b.a) / 60 * HOUR_PX) + "px";
          gap.style.height = BREAK + "px";
          col.appendChild(gap);
        }
      });
      perDay[i].forEach(function (e) {
        col.appendChild(weekBlock(e, y(e.start, d0), y(e.end, d0) - y(e.start, d0), now));
      });
      if (d0 === today) {
        var nowLine = el("div", "wk-now");
        nowLine.style.top = y(now, d0) + "px";
        col.appendChild(nowLine);
      }
      grid.appendChild(col);
    });
    // v69: the reminders of each day sit in a row under the grid: on the day, not inside the hours.
    var rems = weekReminders(days, today);
    if (rems.some(function (r) { return r.length; })) {
      grid.appendChild(el("div", "wk-foot-corner", "Reminders"));
      days.forEach(function (d0, i) {
        var cell = el("div", "wk-foot" + (d0 === today ? " is-today" : "") + (monday(d0) ? " wk-newweek" : ""));
        rems[i].forEach(function (x) { cell.appendChild(weekReminderChip(x)); });
        grid.appendChild(cell);
      });
    }
    wrap.appendChild(grid);
    wkGeo = { yMin: yMin, bands: bands, total: total, days: days, cols: cols };
    return wrap;
  }

  // On a phone the week is a list for each day instead of a grid.
  function weekLists(days, now) {
    var box = el("div", "wk-lists");
    var firstDay = Plan.workDayOf(now, plannerSettings());
    days.forEach(function (d0) {
      if (d0 < firstDay) return;
      var list = planEntries(d0).filter(function (e) { return inFilter(e) && e.end > now && (!needles.length || entryHit(e)); });
      var sec = el("div", "tsec");
      var head = el("div", "tsec-head");
      head.appendChild(el("span", "tsec-name", planDayLabel(d0 + 12 * 60 * MINUTE, true)));
      head.appendChild(el("span", "count", String(list.filter(function (e) { return e.kind === "task"; }).length)));
      sec.appendChild(head);
      var body = el("div", "tsec-body plan-list");
      list.forEach(function (e) { body.appendChild(planRow(e, now)); });
      if (!list.length) body.appendChild(el("p", "empty plan-empty", "Nothing planned."));
      var dayRems = state.keyDates.filter(function (k) { return k.status === "open" && inFilter(k) && k.on_date === Plan.dayKey(d0); });
      if (dayRems.length) {
        var remBox = el("div", "wk-foot wk-foot-list");
        remBox.appendChild(el("span", "wk-foot-name", "Reminders"));
        dayRems.forEach(function (k) { remBox.appendChild(weekReminderChip({ k: k })); });
        body.appendChild(remBox);
      }
      var addLine = el("div", "wk-add");
      addLine.appendChild(button("Add a task for this day", "quiet", function () {
        var space = state.filter !== "all" ? state.filter : readPref("desk.task-space", "metaculus");
        var task = blankTask(space, "");
        task.start_on = Plan.dayKey(d0);
        showDialog(task, "A new task, not before " + planDayLabel(d0 + 12 * 60 * MINUTE, true) + ". The planner picks the time; choose \"At a fixed time\" to set one.");
      }));
      body.appendChild(addLine);
      sec.appendChild(body);
      box.appendChild(sec);
    });
    return box;
  }

  function weekSideList(title, tasks, note) {
    var sec = el("div", "tsec wk-side");
    var head = el("div", "tsec-head");
    head.appendChild(el("span", "tsec-name", title));
    head.appendChild(el("span", "count", String(tasks.length)));
    sec.appendChild(head);
    var body = el("div", "tsec-body rows with-check");
    if (note) body.appendChild(el("p", "fine wk-note", note));
    tasks.forEach(function (t) { body.appendChild(taskRow(t, "week")); });
    sec.appendChild(body);
    return sec;
  }

  function minutesToClock(m) { return pad2(Math.floor(m / 60) % 24) + ":" + pad2(m % 60); }

  // Your working hours, working days and the daily protected block. Saved for every device.
  function plannerSettingsForm() {
    var s = plannerSettings();
    var box = el("details", "tsec wk-settings");
    box.open = !!state.planSettingsOpen;
    var head = el("summary", "tsec-head");
    head.appendChild(el("span", "tsec-name", "Working hours and the protected block"));
    box.appendChild(head);
    box.addEventListener("toggle", function () { state.planSettingsOpen = box.open; });
    var form = el("form", "wk-form");
    form.autocomplete = "off";
    var rows = [];
    var hoursBox = el("div", "wk-hours");
    var labels = ["Main hours", "Second session", "Third session"];
    for (var i = 0; i < 3; i++) {
      var w = s.windows[i];
      var line = el("div", "wk-hours-row");
      var from = document.createElement("input");
      from.type = "time"; from.step = "900"; from.value = w ? minutesToClock(w.start) : "";
      from.setAttribute("aria-label", labels[i] + ", from");
      from.setAttribute("data-keep", "pl-from-" + i);
      var to = document.createElement("input");
      to.type = "time"; to.step = "900"; to.value = w ? minutesToClock(w.end) : "";
      to.setAttribute("aria-label", labels[i] + ", to");
      to.setAttribute("data-keep", "pl-to-" + i);
      line.appendChild(el("span", "wk-hours-name", labels[i]));
      line.appendChild(from);
      line.appendChild(el("span", "fine", "to"));
      line.appendChild(to);
      hoursBox.appendChild(line);
      rows.push({ from: from, to: to });
    }
    form.appendChild(hoursBox);
    form.appendChild(el("p", "fine", "A session that starts or ends after midnight still counts as part of the day before. Leave a session empty to remove it."));
    var daysBox = el("div", "wk-days");
    var dayTicks = WEEKDAYS.map(function (wd) {
      var lab = el("label", "wk-day");
      var c = document.createElement("input");
      c.type = "checkbox";
      c.checked = s.days.indexOf(wd.d) !== -1;
      lab.appendChild(c);
      lab.appendChild(document.createTextNode(" " + wd.l));
      daysBox.appendChild(lab);
      return { d: wd.d, node: c };
    });
    form.appendChild(daysBox);
    var blockRow = el("div", "td-row wk-block-row");
    var b1 = el("div");
    var l1 = el("label", null, "Protected block each working day");
    var mins = document.createElement("select");
    [0, 30, 45, 60, 90, 120].forEach(function (m) {
      var o = el("option", null, m ? durText(m) : "None");
      o.value = String(m);
      o.selected = m === s.block_minutes;
      mins.appendChild(o);
    });
    if (!mins.querySelector("option[selected]") && [0, 30, 45, 60, 90, 120].indexOf(s.block_minutes) === -1) {
      var extra = el("option", null, durText(s.block_minutes));
      extra.value = String(s.block_minutes); extra.selected = true;
      mins.appendChild(extra);
    }
    mins.id = "pl-block-mins"; l1.htmlFor = "pl-block-mins";
    b1.appendChild(l1); b1.appendChild(mins);
    var b2 = el("div");
    var l2 = el("label", null, "For the tasks of this project");
    var proj = document.createElement("input");
    proj.type = "text"; proj.maxLength = 80; proj.value = s.block_project; proj.id = "pl-block-project";
    proj.setAttribute("data-keep", "pl-block-project");
    l2.htmlFor = "pl-block-project";
    b2.appendChild(l2); b2.appendChild(proj);
    blockRow.appendChild(b1); blockRow.appendChild(b2);
    form.appendChild(blockRow);
    form.appendChild(el("p", "fine", "The first free stretch of each working day is kept for these tasks, one after another, so they move every day."));
    var gapRow = el("div", "td-row wk-block-row");
    var g1 = el("div");
    var gl = el("label", null, "Break between tasks and meetings");
    var gapPick = document.createElement("select");
    var gapChoices = [0, 5, 10, 15, 20, 30];
    if (gapChoices.indexOf(s.buffer_minutes) === -1) gapChoices = gapChoices.concat([s.buffer_minutes]).sort(function (a, b) { return a - b; });
    gapChoices.forEach(function (m) {
      var o = el("option", null, m ? m + " minutes" : "None");
      o.value = String(m);
      o.selected = m === s.buffer_minutes;
      gapPick.appendChild(o);
    });
    gapPick.id = "pl-gap"; gl.htmlFor = "pl-gap";
    g1.appendChild(gl); g1.appendChild(gapPick);
    gapRow.appendChild(g1);
    gapRow.appendChild(el("div"));
    form.appendChild(gapRow);
    form.appendChild(el("p", "fine", "Left free after every task and on both sides of a meeting or a task you fixed at a time."));
    var problem = el("p", "error");
    problem.setAttribute("role", "alert");
    problem.hidden = true;
    form.appendChild(problem);
    var save = el("button", "primary", "Save");
    save.type = "submit";
    form.appendChild(save);
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      problem.hidden = true;
      var windows = [];
      var bad = null;
      var prevEnd = 0;
      rows.forEach(function (r, idx) {
        if (!r.from.value && !r.to.value) return;
        if (!r.from.value || !r.to.value) { bad = labels[idx] + " needs both times."; return; }
        var a = Number(r.from.value.slice(0, 2)) * 60 + Number(r.from.value.slice(3, 5));
        var b = Number(r.to.value.slice(0, 2)) * 60 + Number(r.to.value.slice(3, 5));
        // A session that comes after midnight, or runs past it, is counted on from the day it belongs to.
        if (a < prevEnd) a += 1440;
        if (b <= a) b += 1440;
        if (b - a > 16 * 60 || b > 1440 + 12 * 60) { bad = labels[idx] + " is too long or too late."; return; }
        windows.push({ start: a, end: b });
        prevEnd = b;
      });
      if (!bad && !windows.length) bad = "Give at least your main hours.";
      var days = dayTicks.filter(function (x) { return x.node.checked; }).map(function (x) { return x.d; });
      if (!bad && !days.length) bad = "Tick at least one working day.";
      if (bad) { problem.textContent = bad; problem.hidden = false; return; }
      var row = { id: true, windows: windows, days: days, block_minutes: Number(mins.value), block_project: proj.value.trim(), buffer_minutes: Number(gapPick.value), updated_at: new Date().toISOString() };
      save.disabled = true;
      var res = await sb.from("planner_settings").upsert(row);
      save.disabled = false;
      if (res.error) { problem.textContent = "Not saved: " + res.error.message; problem.hidden = false; return; }
      row.holds = state.planSettings && state.planSettings.holds ? state.planSettings.holds : [];
      state.planSettings = row;
      state.planSettingsOpen = false;
      state.planForm = null;
      toast("Saved. The plan has been made again.", null);
      render();
    });
    box.appendChild(form);
    return box;
  }

  // Draws the Week view; returns how many rows or blocks it shows.
  function renderWeek() {
    var box = $("week-body");
    if (!box) return 0;
    if (state.view !== "week") { box.textContent = ""; return 0; }
    if (state.wkDrag) return state.wkShown || 0; // a block is in your hand: the grid stays as it is until you let go
    box.textContent = "";
    var now = Date.now();
    var s = plannerSettings();
    var days = weekDays();
    var plan = state.plan;

    var tools = el("div", "task-tools wk-tools");
    var title = days.length
      ? shortDate(new Date(days[0])) + " to " + shortDate(new Date(days[days.length - 1]))
      : "No working days";
    tools.appendChild(el("strong", "wk-range", title));
    WEEK_PAGES.forEach(function (p) {
      var b = button(p.label, "filter" + (state.weekPage === p.id ? " on" : ""), function () { state.weekPage = p.id; render(); });
      b.setAttribute("aria-pressed", state.weekPage === p.id ? "true" : "false");
      tools.appendChild(b);
    });
    box.appendChild(tools);

    // What the days on screen hold.
    var from = days.length ? days[0] : now;
    var to = days.length ? Plan.addDays(days[days.length - 1], 1) + 12 * 60 * MINUTE : now;
    var taskMin = 0, taskIds = {}, meetMin = 0;
    plan.slots.forEach(function (x) {
      if (days.indexOf(Plan.workDayOf(x.start, s)) === -1 || !inFilter(x.task)) return;
      taskMin += (x.end - x.start) / MINUTE;
      taskIds[x.task.id] = true;
    });
    planMeetings().forEach(function (m) {
      var a = meetingDate(m).getTime();
      if (days.indexOf(Plan.workDayOf(a, s)) === -1 || meetingEnd(m).getTime() <= now || !inFilter(m)) return;
      meetMin += (meetingEnd(m).getTime() - Math.max(a, now)) / MINUTE;
    });
    var freeMin = 0;
    plan.free.forEach(function (f) { if (days.indexOf(f.day) !== -1) freeMin += (f.end - f.start) / MINUTE; });
    var stats = el("p", "wk-stats");
    var n = Object.keys(taskIds).length;
    stats.appendChild(el("span", null, n + (n === 1 ? " task, " : " tasks, ") + durText(taskMin)));
    stats.appendChild(el("span", null, durText(meetMin) + " in meetings"));
    stats.appendChild(el("span", null, durText(freeMin) + " still free"));
    var lastMeeting = 0;
    planMeetings().forEach(function (m) { lastMeeting = Math.max(lastMeeting, meetingDate(m).getTime()); });
    if (lastMeeting && lastMeeting < to - DAY) stats.appendChild(el("span", "att-quiet", "Meetings are known up to " + shortDate(new Date(lastMeeting))));
    box.appendChild(stats);

    var shown = 0;
    if (!days.length) {
      box.appendChild(el("p", "empty", "There are no working days here. Check your working days below."));
    } else if (window.matchMedia && window.matchMedia("(min-width: 760px)").matches && !needles.length) {
      box.appendChild(weekGrid(days, now));
      days.forEach(function (d0) { shown += planEntries(d0).filter(inFilter).length; });
    } else {
      var lists = weekLists(days, now);
      shown += lists.querySelectorAll(".prow").length;
      box.appendChild(lists);
    }

    var byId = function (id) { return state.tasks.filter(function (t) { return String(t.id) === String(id); })[0]; };
    var show = function (t) { return t && inFilter(t) && (!needles.length || hit(taskParts(t))); };
    var risky = Object.keys(plan.risk).map(byId).filter(show);
    var late = state.tasks.filter(function (t) { return t.status === "open" && t.due_on && daysFrom(t.due_on) < 0 && show(t); });
    var unplaced = plan.unplaced.filter(function (t) { return show(t) && risky.indexOf(t) === -1; });
    var off = plan.off.filter(show);
    var side = el("div", "wk-sides");
    if (risky.length) side.appendChild(weekSideList("No room before the due date", risky, "Shorten them, move something else, or change the date."));
    if (late.length) side.appendChild(weekSideList("Already past the due date", late, null));
    if (unplaced.length) side.appendChild(weekSideList("No room in the next four weeks", unplaced, null));
    if (off.length) side.appendChild(weekSideList("Not on the calendar", off, "You took these off the calendar. Open one to put it back."));
    if (side.children.length) box.appendChild(side);
    shown += risky.length + late.length + unplaced.length + off.length;
    // The form is kept between redraws, so what you are typing in it is never lost.
    var formKey = JSON.stringify(s);
    if (!state.planForm || state.planForm.key !== formKey) state.planForm = { key: formKey, node: plannerSettingsForm() };
    box.appendChild(state.planForm.node);
    state.wkShown = shown;
    return shown;
  }

  // ---------- Meetings ----------

  var RESPONSES = { needsAction: "Not answered", tentative: "Maybe" };

  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function clock(d) { return pad2(d.getHours()) + ":" + pad2(d.getMinutes()); }

  // An all-day event is stored at noon UTC on its date; the date shown is that UTC date.
  function meetingDate(m) {
    var d = new Date(m.starts_at);
    if (m.all_day) return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    return d;
  }

  function meetingEnd(m) {
    return new Date(m.ends_at || m.starts_at);
  }

  function meetingEnded(m, now) {
    return !m.all_day && meetingEnd(m).getTime() <= now;
  }

  function shownMeetings() {
    return state.meetings.filter(function (m) {
      return m.status !== "cancelled" && m.my_response !== "declined" && (state.filter === "all" || m.space === state.filter);
    });
  }

  function dayStart(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }

  // Timed meetings of today that have not finished yet.
  function meetingsLeftToday() {
    var now = Date.now();
    var today = dayStart(new Date());
    return shownMeetings().filter(function (m) {
      return !m.all_day && dayStart(meetingDate(m)) === today && !meetingEnded(m, now);
    }).length;
  }

  function personName(a) {
    var name = String(a.name || "").trim();
    if (name) return name;
    var email = String(a.email || "").trim();
    return email ? email.split("@")[0] : "";
  }

  function httpsLink(url) {
    var href = url ? F.safeUrl(url) : null;
    return href && href.indexOf("https:") === 0 ? href : null;
  }

  // What you owe for this meeting, leaving out anything that is no longer open.
  function openOwed(m) {
    var out = [];
    (Array.isArray(m.owed) ? m.owed : []).forEach(function (o) {
      if (!o) return;
      if (o.kind === "task") {
        var t = state.tasks.filter(function (x) { return x.id === o.id && x.status === "open"; })[0];
        if (t) out.push({ kind: "task", target: t, title: o.title || t.title, why: o.why });
      } else {
        var i = state.items.filter(function (x) { return x.id === o.id; })[0];
        var b = i ? bucket(i) : "closed";
        if (i && b !== "later" && b !== "closed") out.push({ kind: "item", target: i, title: o.title || i.title, why: o.why });
      }
    });
    return out;
  }

  function goToItem(item) {
    clearSearch(); // what you were looking for may not match the search
    state.view = viewFor(item);
    if (state.filter !== "all" && state.filter !== item.space) {
      state.filter = "all";
      writePref("desk.space", "all");
    }
    render();
    var card = onPage('[data-item="' + item.id + '"]');
    if (!card) return;
    for (var p = card.parentElement; p; p = p.parentElement) {
      if (p.tagName === "DETAILS") {
        p.open = true;
        if (p.id) state.folds[p.id] = true; // stays open across redraws
        if (p.getAttribute("data-inbox")) state.openInbox[p.getAttribute("data-inbox")] = true;
      }
    }
    markSpot(function () { return onPage('[data-item="' + item.id + '"]'); });
  }

  // v46: the spot. The thing a link sent you to keeps a tint and an outline for a few seconds, and gets them back
  // when the page is drawn again in that time (new data arriving used to wipe the old flash).
  var spot = null; // { find: function that returns the node, until: time in ms, scrolls: how many times it may still scroll }
  var SPOT_MS = 7000;
  function applySpot() {
    var old = document.querySelectorAll(".spot");
    for (var i = 0; i < old.length; i++) old[i].classList.remove("spot");
    if (!spot) return;
    if (Date.now() > spot.until) { spot = null; return; }
    var node = null;
    try { node = spot.find(); } catch (_) { node = null; }
    if (!node) return;
    for (var p = node.parentElement; p; p = p.parentElement) {
      if (p.tagName === "DETAILS" && !p.open) p.open = true;
    }
    node.classList.add("spot");
    if (spot.scrolls > 0) {
      spot.scrolls--;
      // A tall card is shown from its top; a short one in the middle of the screen.
      var tall = node.getBoundingClientRect().height > window.innerHeight * 0.6;
      node.scrollIntoView({ block: tall ? "start" : "center", behavior: calm ? "auto" : "smooth" });
    }
  }
  function markSpot(find) {
    spot = { find: find, until: Date.now() + SPOT_MS, scrolls: 2 };
    applySpot();
    setTimeout(function () { if (spot && Date.now() >= spot.until) { spot = null; applySpot(); } }, SPOT_MS + 100);
  }
  // The words of a sentence that carry meaning, lower-cased.
  function spotWords(text) {
    var seen = {};
    return String(text || "").toLowerCase().split(/[^a-z0-9à-ÿ$]+/).filter(function (w) {
      if (w.length < 4 || seen[w]) return false;
      seen[w] = true;
      return true;
    });
  }
  // Inside `page`, the visible line that says the most of what `text` says; null when nothing comes close.
  function spotMatch(page, text) {
    var want = spotWords(text);
    if (!page || want.length < 3) return null;
    var best = null;
    var bestScore = 0;
    var lines = page.querySelectorAll("p, li, .row-title, .cv-plain, .change-text");
    for (var i = 0; i < lines.length; i++) {
      var n = lines[i];
      if (!n.offsetParent || n.querySelector("p, li")) continue;
      var have = n.textContent.toLowerCase();
      if (have.length < 12) continue;
      var hits = 0;
      for (var k = 0; k < want.length; k++) if (have.indexOf(want[k]) >= 0) hits++;
      var score = hits / want.length;
      if (hits >= 3 && score > bestScore) { best = n; bestScore = score; }
    }
    return bestScore >= 0.45 ? best : null;
  }

  // Scrolls to a card or row that was just drawn and lights it up for a moment.
  function reveal(node) {
    if (!node) return;
    for (var p = node.parentElement; p; p = p.parentElement) {
      if (p.tagName === "DETAILS") {
        p.open = true;
        if (p.id) state.folds[p.id] = true;
      }
    }
    var sel = null;
    ["data-project", "data-meeting", "data-item", "data-task", "data-run", "data-key"].forEach(function (a) {
      if (!sel && node.getAttribute(a)) sel = "[" + a + '="' + node.getAttribute(a) + '"]';
    });
    markSpot(function () { return sel ? onPage(sel) : (node.isConnected ? node : null); });
  }

  // Opens the Projects tab with this project's page open (a topic opens the project it belongs to).
  function goToProject(project, text) {
    var plan = parentOf(project) || project;
    clearSearch();
    if (state.filter !== "all" && state.filter !== plan.space) {
      state.filter = "all";
      writePref("desk.space", "all");
    }
    state.openProject = plan.id;
    showView("projects");
    // The line of the project page that says what the link said; the project's own row when no line does.
    markSpot(function () {
      var page = onPage('[data-project="' + plan.id + '"]');
      if (!page) return null;
      return (text ? spotMatch(page, text) : null) || page.querySelector(".row-head") || page;
    });
  }

  // Opens Meetings with this meeting's card in view.
  function goToMeeting(meeting) {
    clearSearch();
    if (state.filter !== "all" && state.filter !== meeting.space) {
      state.filter = "all";
      writePref("desk.space", "all");
    }
    if (meetingEnded(meeting, Date.now())) state.folds.earlier = true; // a finished meeting sits in "Earlier today"
    showView("meetings");
    reveal(onPage('[data-meeting="' + meeting.id + '"]'));
  }

  function isLive(m, now) {
    return !m.all_day && meetingDate(m).getTime() <= now && now < meetingEnd(m).getTime();
  }

  // "Now" while it runs, "In 25 min" in the last hour before it starts.
  function timingFlag(m, now) {
    if (m.all_day) return null;
    if (isLive(m, now)) return stateText("Now", "now", "flag flag-3");
    var mins = Math.ceil((meetingDate(m).getTime() - now) / 60000);
    return mins > 0 && mins <= 60 ? stateText("In " + mins + " min", "soon", "flag flag-2") : null;
  }

  // "With Ana, Ben and 3 more", or "" when nobody else is invited.
  function withLine(m) {
    var names = (Array.isArray(m.attendees) ? m.attendees : [])
      .filter(function (a) { return a && !a.self; })
      .map(personName).filter(Boolean);
    if (!names.length) return "";
    var shown = names.slice(0, 5).join(", ");
    if (names.length > 5) shown += " +" + (names.length - 5) + " more";
    return "With " + shown;
  }

  // ---------- Prep brief ----------
  // The meeting-prep function reads the last notes, the notes doc, your to-dos and the projects, and the result is kept on
  // the meeting (prep, prepped_at). It takes up to a minute; the rest of the page stays usable.

  var PREP_FAIL = "The prep brief did not finish. Try again in a minute.";
  var PREP_WHO = { you: "You", them: "Them", both: "Both" };

  function listOf(x) { return Array.isArray(x) ? x.filter(function (y) { return y !== null && y !== undefined; }) : []; }

  // The stored prep of a meeting, or null when it has none.
  function prepOf(m) {
    var p = m && m.prep;
    if (!p || typeof p !== "object" || Array.isArray(p)) return null;
    var has = (typeof p.summary === "string" && p.summary.trim()) ||
      ["last_time", "follow_ups", "to_bring", "to_raise", "questions", "read", "gaps"].some(function (k) { return listOf(p[k]).length; });
    return has ? p : null;
  }

  // Every line of text a prep holds, for search and for leaving out what it already says.
  function prepLines(p) {
    var out = [];
    if (!p) return out;
    ["last_time", "follow_ups", "to_bring", "to_raise"].forEach(function (k) {
      listOf(p[k]).forEach(function (x) { if (x && x.text) out.push({ text: String(x.text), why: x.why ? String(x.why) : "", ref: x.ref || null }); });
    });
    listOf(p.questions).forEach(function (x) { if (typeof x === "string" && x) out.push({ text: x, why: "", ref: null }); });
    return out;
  }

  function canPrep(m) { return !m.all_day && m.status !== "cancelled"; }

  // What the short brief and the "to deliver" list still add once there is a prep: nothing that the prep already says.
  function meetingExtras(m) {
    var p = prepOf(m);
    var brief = m.brief || "";
    var owed = openOwed(m);
    if (!p) return { brief: brief, owed: owed };
    var lines = prepLines(p);
    var said = plain([p.summary].concat(lines.map(function (x) { return x.text; })).join(" \n "));
    var key = {};
    var text = {};
    lines.forEach(function (x) {
      if (x.ref && x.ref.kind) key[x.ref.kind + ":" + String(x.ref.id)] = true;
      text[plain(x.text).trim()] = true;
    });
    if (brief && said.indexOf(plain(brief).trim()) >= 0) brief = "";
    owed = owed.filter(function (o) {
      return !key[o.kind + ":" + String(o.target.id)] && !text[plain(o.title).trim()];
    });
    return { brief: brief, owed: owed };
  }

  // What opening the row shows: "Prep ready", "Context", "3 to deliver", in that order.
  function meetingMore(m, extras) {
    var parts = [];
    if (meetNoteOf(m) || state.meetNotes[m.id]) parts.push("Your notes");
    if (state.prepping[m.id]) parts.push("Preparing");
    else if (prepOf(m)) parts.push("Prep ready");
    if (extras.brief) parts.push("Context");
    if (extras.owed.length) parts.push(extras.owed.length + " to deliver");
    return parts.join(" \u00b7 ");
  }

  // Keeps a prep that the function just returned until a load has it too.
  function mergePreps(rows) {
    Object.keys(state.fresh.preps).forEach(function (id) {
      var f = state.fresh.preps[id];
      var row = rows.filter(function (r) { return String(r.id) === id; })[0];
      var caughtUp = row && (Date.parse(row.prepped_at) || 0) >= (Date.parse(f.prepped_at) || 0);
      if (!row || caughtUp || Date.now() - f.at > 30000) { delete state.fresh.preps[id]; return; }
      row.prep = f.prep;
      row.prepped_at = f.prepped_at;
    });
    return rows;
  }

  // Asks the function to write the prep. Only one try per meeting at a time; a prep you already have stays until a new one arrives.
  async function startPrep(m) {
    if (state.prepping[m.id]) return;
    state.prepping[m.id] = true;
    delete state.prepErr[m.id];
    state.openMeetings[m.id] = true;
    render();
    var res;
    try {
      res = await sb.functions.invoke("meeting-prep", { body: { meeting_id: m.id } });
    } catch (e) {
      res = { error: e };
    }
    var d = res && !res.error ? res.data : null;
    delete state.prepping[m.id];
    if (d && d.ok === true && d.prep && typeof d.prep === "object" && !Array.isArray(d.prep)) {
      var when = typeof d.prepped_at === "string" && d.prepped_at ? d.prepped_at : new Date().toISOString();
      var row = state.meetings.filter(function (x) { return String(x.id) === String(m.id); })[0];
      if (row) {
        row.prep = d.prep;
        row.prepped_at = when;
        state.fresh.preps[String(row.id)] = { prep: d.prep, prepped_at: when, at: Date.now() };
      }
    } else {
      state.prepErr[m.id] = (await failureWords(res, PREP_FAIL)).words;
    }
    render();
  }

  // The Prep brief button of a row, a card or an opened meeting. It always writes a new prep: with one already stored it
  // reads "Prep again", so new notes, tasks and meetings since the last one are picked up. The stored prep stays visible
  // until the new one arrives.
  function prepButton(m, now, small) {
    var busy = !!state.prepping[m.id];
    var quiet = meetingEnded(m, now);
    var b = button(busy ? "Preparing..." : prepOf(m) ? "Prep again" : "Prep brief", "btn" + (small ? " small" : "") + (quiet ? " subtle" : ""), function () {
      startPrep(m);
    });
    b.setAttribute("data-prep", String(m.id));
    b.disabled = busy;
    return b;
  }

  // A line of a prep list: a button to the thing when it is known, plain text when it is not.
  function prepText(x) {
    var go = x.ref ? pointTarget(x.ref, x.text) : null;
    return go ? button(String(x.text), "ref cv-ref", go) : el("span", "cv-plain", String(x.text));
  }

  // One list of a prep, in the two-column pattern of the Today review: the quiet labels share the first column.
  // Without labels the list has one column.
  function prepList(rows, lead) {
    var ul = el("ul", "cv-points prep-list" + (lead ? "" : " prep-one"));
    rows.forEach(function (r) {
      var li = el("li", "cv-point");
      if (lead) li.appendChild(el("span", "att-quiet prep-lead", r.lead || ""));
      var cell = el("span", "prep-cell");
      cell.appendChild(prepText(r));
      if (r.why) cell.appendChild(el("span", "att-quiet prep-why", r.why));
      li.appendChild(cell);
      ul.appendChild(li);
    });
    return ul;
  }

  // The prep of a meeting: the working state, a failure, the prep itself with when it was written and Refresh.
  // Returns null when there is nothing to show.
  // The sentences of a short text. A full stop ends one only before a space and a capital, a digit or a quote, and not
  // after a short form such as "e.g." or a single initial.
  var NOT_AN_END = /(?:^|[\s(])(?:e\.g|i\.e|vs|etc|approx|no|nr|mr|mrs|ms|dr|st|inc|ltd|co|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|[a-z])\.$/i;
  function sentencesOf(text) {
    var out = [];
    var from = 0;
    var re = /[.!?]["')\u201d]?\s+(?=[A-Z0-9"'\u201c(])/g;
    var hit;
    while ((hit = re.exec(text))) {
      var end = hit.index + hit[0].replace(/\s+$/, "").length;
      var piece = text.slice(from, end);
      if (text.charAt(hit.index) === "." && (NOT_AN_END.test(piece) || /\d$/.test(text.slice(from, hit.index)) && /^\d/.test(text.slice(re.lastIndex)))) continue;
      out.push(piece.trim());
      from = re.lastIndex;
    }
    var rest = text.slice(from).trim();
    if (rest) out.push(rest);
    return out;
  }

  // v63: the summary of a prep brief. Separate points are a list: lines that start with "- " when the text has them,
  // otherwise its sentences when there are three or more. One or two sentences stay a paragraph.
  function prepSummary(text) {
    var lines = String(text).split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var isPoint = function (l) { return /^[-*\u2022]\s+/.test(l); };
    var lead = [];
    var points = [];
    if (lines.some(isPoint)) {
      lines.forEach(function (l) { if (isPoint(l)) points.push(l.replace(/^[-*\u2022]\s+/, "")); else if (!points.length) lead.push(l); else points.push(l); });
    } else {
      var parts = sentencesOf(lines.join(" "));
      if (parts.length >= 3) points = parts; else lead = [lines.join(" ")];
    }
    var box = el("div", "prep-summary");
    if (lead.length) box.appendChild(el("p", "gist", lead.join(" ")));
    if (points.length) {
      var ul = el("ul", "prep-points");
      points.forEach(function (x) { ul.appendChild(el("li", null, x)); });
      box.appendChild(ul);
    }
    return box;
  }

  // ---------- Notion log: agenda items from a prep brief (v77) ----------
  // When a prep brief carries the person's Notion meeting log (p.log), two boxes follow the brief: what the log already says
  // for this call, and a checklist of things to put on the agenda. Preview asks the notes-agenda function what would be
  // written and changes nothing; only the Add to Notion button of the preview panel writes. Everything you tick or type is
  // kept in state.agenda, so a redraw does not lose it.

  var AGENDA_MAX = 200;
  var AGENDA_CAP = 15;
  var AGENDA_FAIL = "The Notion log could not be reached. Nothing was added.";
  var agendaSeq = 0;

  function agendaKey(text) { return String(text).replace(/\s+/g, " ").trim().toLowerCase(); }

  function agendaLogItems(p, st) {
    return listOf(p.log && p.log.items).filter(function (x) { return typeof x === "string" && x.trim(); }).concat(st.added);
  }

  // The candidate rows of a brief: what to raise (ticked), then what is still open and what to bring (not ticked), without
  // anything the log already has, at most AGENDA_CAP.
  function agendaRows(p, st) {
    var rows = [];
    var seen = {};
    agendaLogItems(p, st).forEach(function (t) { seen[agendaKey(t)] = true; });
    var take = function (list, kind, on) {
      listOf(list).forEach(function (x) {
        var text = x && typeof x.text === "string" ? x.text.trim() : "";
        if (!text || x.done === true || rows.length >= AGENDA_CAP || seen[agendaKey(text)]) return;
        seen[agendaKey(text)] = true;
        rows.push({ id: ++agendaSeq, text: text.slice(0, AGENDA_MAX), on: on, kind: kind, own: false });
      });
    };
    take(p.to_raise, "Raise", true);
    take(p.follow_ups, "Still open", false);
    take(p.to_bring, "Bring", false);
    return rows;
  }

  // The state of one meeting's box. It is made from the brief the first time, and again when the brief is written anew
  // (the rows you added yourself stay), but never while a call is on its way.
  function agendaState(m, p) {
    var st = state.agenda[m.id];
    var stamp = String(m.prepped_at || "");
    if (st && (st.stamp === stamp || st.busy)) return st;
    if (!st) st = state.agenda[m.id] = { stamp: "", rows: [], own: "", busy: "", error: "", preview: null, done: null, added: [], date: "" };
    var mine = st.rows.filter(function (r) { return r.own; });
    st.stamp = stamp;
    st.preview = null;
    st.error = "";
    st.done = null;
    st.added = [];
    st.date = "";
    st.rows = agendaRows(p, st).concat(mine);
    return st;
  }

  // The checked rows' texts, trimmed and not empty.
  function agendaTexts(st) {
    var ids = [];
    var texts = [];
    st.rows.forEach(function (r) {
      var t = String(r.text).trim().slice(0, AGENDA_MAX);
      if (r.on && t) { ids.push(r.id); texts.push(t); }
    });
    return { ids: ids, texts: texts };
  }

  function agendaFocus(selector) {
    var n = onPage(selector);
    if (n) n.focus({ preventScroll: true });
  }

  // Step 1: ask what would be written. Read-only.
  async function agendaPreview(m, st) {
    var pick = agendaTexts(st);
    if (st.busy || !pick.texts.length) return;
    st.busy = "preview";
    st.error = "";
    st.done = null;
    st.preview = null;
    render();
    var res;
    try {
      res = await sb.functions.invoke("notes-agenda", { body: { meeting_id: m.id, items: pick.texts, mode: "preview" } });
    } catch (e) {
      res = { error: e };
    }
    var d = res && !res.error ? res.data : null;
    st.busy = "";
    if (d && d.ok === true && d.mode === "preview" && Array.isArray(d.will_add)) st.preview = { ids: pick.ids, texts: pick.texts, answer: d };
    else st.error = (await failureWords(res, AGENDA_FAIL)).words;
    render();
    if (st.preview) agendaFocus('[data-agenda-panel="' + m.id + '"]');
  }

  // Step 2: write exactly what was previewed. Only the button of the preview panel gets here.
  async function agendaAdd(m, st) {
    var pv = st.preview;
    if (!pv || st.busy || !pv.answer.will_add.length) return;
    st.busy = "add";
    st.error = "";
    render();
    var res;
    try {
      res = await sb.functions.invoke("notes-agenda", { body: { meeting_id: m.id, items: pv.texts, mode: "add" } }); // NOTION ADD CALL
    } catch (e) {
      res = { error: e };
    }
    var d = res && !res.error ? res.data : null;
    st.busy = "";
    if (d && d.ok === true && d.mode === "add" && typeof d.added === "number") {
      var gone = {};
      pv.ids.forEach(function (id) { gone[id] = true; });
      st.rows = st.rows.filter(function (r) { return !gone[r.id]; });
      st.added = st.added.concat(pv.answer.will_add.filter(function (x) { return typeof x === "string"; }));
      if (typeof d.entry_date === "string" && d.entry_date) st.date = d.entry_date;
      st.done = { n: d.added, url: agendaUrl(d.url), verified: d.verified !== false };
      st.preview = null;
    } else {
      st.error = (await failureWords(res, AGENDA_FAIL)).words;
    }
    render();
  }

  function agendaUrl(url) {
    var href = typeof url === "string" ? httpsLink(url) : null;
    return href && href.indexOf("https://") === 0 ? href : null;
  }

  function agendaList(texts) {
    return prepList(texts.map(function (t) { return { text: t }; }), false);
  }

  // "In your Notion log": the log of the person, and what is already written there for this call.
  function agendaLogBox(p, st) {
    var log = p.log;
    var box = el("div", "sect agenda-log");
    box.appendChild(el("p", "sect-label", "In your Notion log"));
    var name = typeof log.label === "string" && log.label.trim() ? log.label.trim() : "Notion log";
    var href = agendaUrl(log.url);
    var line = el("p", "agenda-name");
    if (href) line.appendChild(linkTo(href, name, "agenda-link")); else line.textContent = name;
    box.appendChild(line);
    var items = agendaLogItems(p, st);
    var day = st.date || (typeof log.date === "string" ? log.date : "");
    if ((log.exists === true || st.added.length) && items.length) {
      box.appendChild(el("p", "fine agenda-had", "Already written for this call (" + (meetingDay(day) || day) + "):"));
      box.appendChild(agendaList(items));
    } else if (log.exists === true || st.added.length) {
      box.appendChild(el("p", "fine agenda-had", "There is an entry for this call, with nothing written in it yet."));
    } else {
      box.appendChild(el("p", "fine agenda-had", "No entry for this call yet."));
    }
    return box;
  }

  // The panel between Preview and Add: where the items would go, what would be added, what is left out.
  function agendaPanel(m, st) {
    var a = st.preview.answer;
    var adding = st.busy === "add";
    var box = el("div", "send-box agenda-panel");
    box.setAttribute("data-agenda-panel", String(m.id));
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "What would be added to the Notion log");
    box.tabIndex = -1;
    var name = a.target && typeof a.target.label === "string" && a.target.label ? a.target.label : "your Notion log";
    var day = typeof a.entry_date === "string" ? (meetingDay(a.entry_date) || a.entry_date) : "";
    var willAdd = a.will_add.filter(function (x) { return typeof x === "string" && x; });
    var skipped = listOf(a.skipped).filter(function (x) { return typeof x === "string" && x; });
    var ask;
    if (!willAdd.length) ask = "Everything you chose is already in the log.";
    else if (a.where === "new_entry") ask = "A new entry for " + day + " will be created at the top of " + name + ".";
    else if (a.where === "existing_entry") ask = "These will be added to the entry for " + day + " in " + name + ".";
    else ask = "These will be added to " + name + ".";
    box.appendChild(el("p", "send-ask", ask));
    if (willAdd.length) {
      box.appendChild(el("p", "fine agenda-head", "Will be added:"));
      box.appendChild(agendaList(willAdd));
    }
    if (skipped.length) {
      box.appendChild(el("p", "fine agenda-head", "Already there, left out:"));
      box.appendChild(agendaList(skipped));
    }
    if (typeof a.note === "string" && a.note.trim()) box.appendChild(el("p", "fine agenda-note", a.note.trim()));
    var foot = el("div", "actions");
    if (willAdd.length) {
      var go = button(adding ? "Adding..." : "Add to Notion", "primary", function () { agendaAdd(m, st); });
      go.disabled = adding;
      foot.appendChild(go);
    }
    var cancel = button(willAdd.length ? "Cancel" : "Close", "btn subtle", function () { st.preview = null; st.error = ""; render(); });
    cancel.disabled = adding;
    foot.appendChild(cancel);
    box.appendChild(foot);
    return box;
  }

  // "Add to the Notion log": the checklist, your own line, Preview, and the panel, the working line, the error or the result.
  function agendaAddBox(m, p, st) {
    var box = el("div", "ins-box agenda-add");
    box.setAttribute("data-agenda", String(m.id));
    box.appendChild(el("p", "sect-label", "Add to the Notion log"));
    var busy = !!st.busy;
    var previewBtn = null;
    // Any change to the rows throws away a preview, a result or an error; the Preview button follows what is ticked.
    var changed = function () {
      if (st.preview || st.done || st.error) {
        st.preview = null;
        st.done = null;
        st.error = "";
        render();
      } else if (previewBtn) {
        previewBtn.disabled = !agendaTexts(st).texts.length;
      }
    };
    if (st.rows.length) {
      box.appendChild(el("p", "fine agenda-hint", "Tick what you want on the agenda for this call and reword any line. Nothing goes to Notion until you press Add to Notion."));
      var ul = el("ul", "agenda-list");
      st.rows.forEach(function (r, i) {
        var li = el("li", "agenda-row");
        var tickBox = el("label", "agenda-tick");
        var tick = document.createElement("input");
        tick.type = "checkbox";
        tick.checked = r.on;
        tick.disabled = busy;
        tick.setAttribute("aria-label", "Include item " + (i + 1) + " (" + r.kind + ")");
        tick.setAttribute("data-keep", "agenda-tick-" + r.id);
        tick.addEventListener("change", function () { r.on = tick.checked; changed(); });
        tickBox.appendChild(tick);
        li.appendChild(tickBox);
        var input = document.createElement("input");
        input.type = "text";
        input.value = r.text;
        input.maxLength = AGENDA_MAX;
        input.readOnly = busy;
        input.autocomplete = "off";
        input.setAttribute("aria-label", "Text of item " + (i + 1) + " (" + r.kind + ")");
        input.setAttribute("data-keep", "agenda-text-" + r.id);
        input.addEventListener("input", function () { r.text = input.value; changed(); });
        li.appendChild(input);
        ul.appendChild(li);
      });
      box.appendChild(ul);
    } else {
      box.appendChild(el("p", "fine agenda-hint", "Nothing in this brief is missing from the log. You can add your own line below."));
    }
    var form = el("form", "ins-form agenda-own");
    var ownId = "agenda-own-" + m.id;
    var lab = el("label", "upd-label", "Add your own");
    lab.setAttribute("for", ownId);
    form.appendChild(lab);
    var line = el("div", "ins-line");
    var own = document.createElement("input");
    own.type = "text";
    own.id = ownId;
    own.setAttribute("data-keep", ownId);
    own.autocomplete = "off";
    own.maxLength = AGENDA_MAX;
    own.value = st.own;
    own.readOnly = busy;
    own.addEventListener("input", function () { st.own = own.value; });
    var addOwn = el("button", "btn", "Add");
    addOwn.type = "submit";
    addOwn.disabled = busy;
    line.appendChild(own);
    line.appendChild(addOwn);
    form.appendChild(line);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var text = st.own.trim().slice(0, AGENDA_MAX);
      if (!text || st.busy) return;
      var same = st.rows.filter(function (r) { return agendaKey(r.text) === agendaKey(text); })[0];
      if (same) same.on = true; else st.rows.push({ id: ++agendaSeq, text: text, on: true, kind: "Your own", own: true });
      st.own = "";
      st.preview = null;
      st.done = null;
      st.error = "";
      render();
      agendaFocus("#" + ownId);
    });
    box.appendChild(form);
    var foot = el("div", "actions");
    previewBtn = button(st.busy === "preview" ? "Checking..." : "Preview", "btn", function () { agendaPreview(m, st); });
    previewBtn.disabled = busy || !agendaTexts(st).texts.length;
    foot.appendChild(previewBtn);
    box.appendChild(foot);
    if (st.busy) {
      var wait = el("p", "run-busy prep-busy", st.busy === "add" ? "Adding to your Notion log..." : "Reading your Notion log...");
      wait.setAttribute("role", "status");
      box.appendChild(wait);
    }
    if (st.error) {
      var bad = el("p", "error agenda-error", st.error);
      bad.setAttribute("role", "alert");
      box.appendChild(bad);
    }
    if (st.preview) box.appendChild(agendaPanel(m, st));
    if (st.done) {
      var done = el("div", "agenda-done");
      done.setAttribute("role", "status");
      var said = el("p", "send-sent", "Added " + st.done.n + " to your Notion log.");
      if (st.done.url) {
        said.appendChild(document.createTextNode(" "));
        said.appendChild(linkTo(st.done.url, "Open the log", "agenda-link"));
      }
      done.appendChild(said);
      if (!st.done.verified) done.appendChild(el("p", "fine", "The Desk could not confirm the items are on the page. Check the log."));
      box.appendChild(done);
    }
    return box;
  }

  // The two boxes, or nothing when the brief has no Notion log.
  function agendaBoxes(m, p) {
    if (!p.log || typeof p.log !== "object" || Array.isArray(p.log)) return [];
    var st = agendaState(m, p);
    return [agendaLogBox(p, st), agendaAddBox(m, p, st)];
  }

  function prepBlock(m) {
    var p = prepOf(m);
    var busy = !!state.prepping[m.id];
    var err = state.prepErr[m.id];
    if (!p && !busy && !err) return null;
    var box = el("div", "prep");
    box.setAttribute("data-prep-box", String(m.id));
    if (busy) {
      var wait = el("p", "run-busy prep-busy", "Reading the last notes, your to-dos and projects...");
      wait.setAttribute("role", "status");
      box.appendChild(wait);
    } else if (err) {
      var bad = el("p", "error prep-error", err + " ");
      bad.setAttribute("role", "alert");
      bad.appendChild(button("Try again", "btn small", function () { startPrep(m); }));
      box.appendChild(bad);
    }
    if (!p) return box;
    var gaps = listOf(p.gaps).filter(function (g) { return typeof g === "string" && g; });
    if (gaps.length) {
      var gb = el("div", "prep-gaps");
      gaps.forEach(function (g) { gb.appendChild(stateText(g, "soon", "prep-gap")); });
      box.appendChild(gb);
    }
    if (typeof p.summary === "string" && p.summary.trim()) box.appendChild(prepSummary(p.summary));
    var section = function (title, node) { box.appendChild(label(title)); box.appendChild(node); };
    var words = function (list) { return listOf(list).filter(function (x) { return x && x.text; }); };
    var last = words(p.last_time);
    if (last.length) {
      var dated = last.some(function (x) { return x.date; });
      section("Last time", prepList(last.map(function (x) { return { text: x.text, lead: meetingDay(x.date) || "" }; }), dated));
    }
    var open = words(p.follow_ups);
    if (open.length) section("Still open", prepList(open.map(function (x) { return { text: x.text, ref: x.ref, lead: PREP_WHO[x.who] || "" }; }), true));
    var bring = words(p.to_bring);
    if (bring.length) section("Bring to this meeting", prepList(bring.map(function (x) { return { text: x.text, ref: x.ref }; }), false));
    var raise = words(p.to_raise);
    if (raise.length) section("Raise", prepList(raise.map(function (x) { return { text: x.text, ref: x.ref, why: x.why }; }), false));
    var ask = listOf(p.questions).filter(function (x) { return typeof x === "string" && x; });
    if (ask.length) section("Ask", prepList(ask.map(function (x) { return { text: x }; }), false));
    var read = listOf(p.read).filter(function (x) { return x && x.label; }).map(function (x) {
      return { text: x.label, when: x.date ? " (" + (meetingDay(x.date) || x.date) + ")" : "", url: agendaUrl(x.url) };
    });
    if (read.length) {
      var readLine = el("p", "att-quiet prep-read", "Read for this: ");
      read.forEach(function (x, i) {
        if (i) readLine.appendChild(document.createTextNode("; "));
        if (x.url) readLine.appendChild(linkTo(x.url, x.text, "prep-read-link")); else readLine.appendChild(document.createTextNode(x.text));
        if (x.when) readLine.appendChild(document.createTextNode(x.when));
      });
      box.appendChild(readLine);
    }
    agendaBoxes(m, p).forEach(function (node) { box.appendChild(node); });
    var foot = el("div", "cv-written");
    var when = m.prepped_at ? noteDate(m.prepped_at) : "";
    if (when) foot.appendChild(el("span", null, "Written " + when));
    var again = button(busy ? "Preparing..." : "Prep again", "btn small", function () { startPrep(m); });
    again.disabled = busy;
    foot.appendChild(again);
    box.appendChild(foot);
    return box;
  }

  // ---------- Your notes for a meeting (v80) ----------
  // What you write for a meeting before it: kept on the meeting (my_notes, my_notes_at), read by the prep brief with its
  // other sources. Written in place; what you type is kept across redraws until you save or cancel.

  var MEET_NOTE_MAX = 8000;

  function meetNoteOf(m) { return typeof m.my_notes === "string" && m.my_notes.trim() ? m.my_notes : ""; }

  function canNote(m) { return m.status !== "cancelled"; }

  // Your notes were changed after the prep brief was written, so the brief has not read them as they are now.
  function notesNewerThanPrep(m) {
    if (!prepOf(m) || !m.my_notes_at || !m.prepped_at) return false;
    return (Date.parse(m.my_notes_at) || 0) > (Date.parse(m.prepped_at) || 0);
  }

  // Keeps notes you just saved until a load has them too.
  function mergeMeetNotes(rows) {
    Object.keys(state.fresh.meetNotes).forEach(function (id) {
      var f = state.fresh.meetNotes[id];
      var row = rows.filter(function (r) { return String(r.id) === id; })[0];
      var caughtUp = row && (Date.parse(row.my_notes_at) || 0) >= (Date.parse(f.my_notes_at) || 0);
      if (!row || caughtUp || Date.now() - f.at > 30000) { delete state.fresh.meetNotes[id]; return; }
      row.my_notes = f.my_notes;
      row.my_notes_at = f.my_notes_at;
    });
    return rows;
  }

  function startMeetNote(m) {
    if (!state.meetNotes[m.id]) state.meetNotes[m.id] = { text: meetNoteOf(m), saving: false, error: "" };
    state.openMeetings[m.id] = true;
    render();
    var box = onPage('[data-keep="meet-note-' + m.id + '"]');
    if (box) box.focus({ preventScroll: true });
  }

  async function saveMeetNote(m) {
    var form = state.meetNotes[m.id];
    if (!form || form.saving) return;
    var text = trimmed(form.text).slice(0, MEET_NOTE_MAX) || null;
    form.saving = true;
    form.error = "";
    render();
    var when = new Date().toISOString();
    var res;
    try {
      res = await sb.from("meetings").update({ my_notes: text, my_notes_at: when }).eq("id", m.id).select("id, my_notes, my_notes_at");
    } catch (err) {
      res = { error: err };
    }
    var saved = res && !res.error && Array.isArray(res.data) ? res.data[0] : null;
    if (!saved) {
      form.saving = false;
      form.error = "Your notes were not saved. Try again.";
      render();
      return;
    }
    var row = state.meetings.filter(function (x) { return sameId(x.id, m.id); })[0];
    if (row) { row.my_notes = saved.my_notes; row.my_notes_at = saved.my_notes_at; }
    state.fresh.meetNotes[String(m.id)] = { my_notes: saved.my_notes, my_notes_at: saved.my_notes_at, at: Date.now() };
    delete state.meetNotes[m.id];
    render();
  }

  // "Your notes" of a meeting: the text with Edit, or the box you write in. Null when there is nothing to show
  // (no notes and not writing): the "Add notes" button stands with the other actions then.
  function meetNotesBlock(m) {
    var form = state.meetNotes[m.id];
    var text = meetNoteOf(m);
    if (!form && !text) return null;
    var box = el("div", "meet-notes");
    box.appendChild(label("Your notes"));
    if (!form) {
      box.appendChild(linkedText("gist pre", text));
      if (notesNewerThanPrep(m)) box.appendChild(stateText("Changed since the prep brief was written. Prep again to have it read them.", "soon", "prep-gap"));
      box.appendChild(button("Edit", "quiet", function () { startMeetNote(m); }));
      return box;
    }
    var area = document.createElement("textarea");
    area.className = "note-edit meet-note-edit";
    area.rows = Math.min(14, Math.max(4, form.text.split("\n").length + 1));
    area.maxLength = MEET_NOTE_MAX;
    area.value = form.text;
    area.placeholder = "What you want from this meeting: points to raise, questions, things to bring.";
    area.setAttribute("aria-label", "Your notes for this meeting");
    area.setAttribute("data-keep", "meet-note-" + m.id);
    area.disabled = !!form.saving;
    area.addEventListener("input", function () { form.text = area.value; });
    box.appendChild(area);
    if (form.error) { var bad = el("p", "error", form.error); bad.setAttribute("role", "alert"); box.appendChild(bad); }
    var acts = el("div", "actions");
    var save = button(form.saving ? "Saving…" : "Save", "primary small", function () { saveMeetNote(m); });
    save.disabled = !!form.saving;
    acts.appendChild(save);
    var cancel = button("Cancel", "btn small subtle", function () { delete state.meetNotes[m.id]; render(); });
    cancel.disabled = !!form.saving;
    acts.appendChild(cancel);
    box.appendChild(acts);
    box.appendChild(el("p", "att-quiet meet-note-hint", "The prep brief reads these with the last notes, your to-dos and projects."));
    return box;
  }

  function addNotesButton(m, small) {
    return button("Add notes", "btn" + (small ? " small" : "") + " subtle", function () { startMeetNote(m); });
  }

  // The fold with your notes, the prep, the brief and what you owe; null when the meeting has none of them.
  function meetingFold(m) {
    var extras = meetingExtras(m);
    var prep = prepBlock(m);
    var notes = canNote(m) ? meetNotesBlock(m) : null;
    if (!prep && !notes && !extras.brief && !extras.owed.length) return null;
    var fold = el("details", "message");
    fold.appendChild(el("summary", null, meetingMore(m, extras) || "Prep brief"));
    var foldBox = foldIn(fold);
    if (notes) foldBox.appendChild(notes);
    if (prep) foldBox.appendChild(prep);
    if (extras.brief) {
      if (prep) foldBox.appendChild(label("Context"));
      foldBox.appendChild(el("p", "gist", extras.brief));
    }
    if (extras.owed.length) foldBox.appendChild(owedBox(extras.owed));
    // The page redraws now and then; remember which folds you opened so they stay open.
    fold.open = !!state.openMeetings[m.id];
    fold.addEventListener("toggle", function () {
      if (fold.open) state.openMeetings[m.id] = true; else delete state.openMeetings[m.id];
    });
    return fold;
  }

  // A meeting as a row: title and who in one quiet line, the state (now, soon, not answered), the time, Prep brief and Join at the right end.
  // Opening it shows the prep, the context, what you owe and the calendar link.
  function meetingCard(m, now) {
    var start = meetingDate(m);
    var live = isLive(m, now);
    var isOpen = !!state.openMeetings[m.id];
    var ended = meetingEnded(m, now);
    var r = makeRow("article", "card meeting" + (live ? " in-progress" : "") + (ended ? " is-quiet" : ""), m.space);
    var node = r.node;
    node.setAttribute("data-meeting", m.id);
    var title = button(m.title || "Meeting", "title row-title", function () {});
    r.main.appendChild(title);
    var extras = meetingExtras(m);
    // What opening the row shows: "Prep ready", "Context", "3 to deliver", or some of them.
    var more = meetingMore(m, extras);
    rowSub(r, [withLine(m) ? el("span", "reason", withLine(m)) : null, m.recurring_event_id ? el("span", "kind-text", "Repeats") : null, more ? el("span", "meet-more", more) : null]);
    var flag = timingFlag(m, now);
    if (flag) r.state.appendChild(flag);
    // Not answered / Maybe: amber when nothing else on the row is loud, plain beside Now or In N min.
    if (RESPONSES[m.my_response]) r.state.appendChild(stateText(RESPONSES[m.my_response], flag ? "" : "soon", "flag flag-2"));
    r.date.appendChild(el("span", "when", m.all_day ? "All day" : clock(start) + " – " + clock(meetingEnd(m))));
    var join = httpsLink(m.join_url);
    var cal = httpsLink(m.event_url);
    var preppable = canPrep(m);
    if (preppable) r.acts.appendChild(prepButton(m, now, true));
    if (join && !ended) r.acts.appendChild(linkTo(join, "Join", "btn small join"));

    var hasMore = !!(preppable || canNote(m) || extras.brief || extras.owed.length || cal || (join && ended));
    // A meeting that does not open shows its whole title
    if (!hasMore) { node.classList.add("full"); return node; }
    rowOpens(r, title, isOpen, function () {
      if (state.openMeetings[m.id]) delete state.openMeetings[m.id]; else state.openMeetings[m.id] = true;
      var fresh = meetingCard(m, Date.now());
      node.replaceWith(fresh);
      fresh.querySelector(".row-title").focus({ preventScroll: true });
    });
    if (isOpen) {
      var box = el("div", "fold-body meeting-open");
      var notes = canNote(m) ? meetNotesBlock(m) : null;
      if (notes) box.appendChild(notes);
      var prep = prepBlock(m);
      if (prep) box.appendChild(prep);
      if (extras.brief) { box.appendChild(label("Context")); box.appendChild(el("p", "gist", extras.brief)); }
      if (extras.owed.length) box.appendChild(owedBox(extras.owed));
      var withPrepButton = preppable && !prep;
      var withNotesButton = canNote(m) && !notes;
      if (withPrepButton || withNotesButton || cal || (join && ended)) {
        var actions = el("div", "actions");
        if (withNotesButton) actions.appendChild(addNotesButton(m, false));
        if (withPrepButton) actions.appendChild(prepButton(m, now, false));
        if (join && ended) actions.appendChild(linkTo(join, "Join", "btn join"));
        if (cal) actions.appendChild(linkTo(cal, "Open in Calendar", "btn"));
        box.appendChild(actions);
      }
      node.appendChild(box);
    }
    return node;
  }

  // "What you owe" for a meeting: each line opens the task or the item.
  function owedBox(owed) {
    var box = el("div", "owed");
    box.appendChild(el("p", "owed-head", "What you owe"));
    owed.forEach(function (o) {
      var row = el("button", "owed-row");
      row.type = "button";
      row.appendChild(el("span", "owed-title", o.title));
      if (o.why) row.appendChild(el("span", "owed-why", o.why));
      row.addEventListener("click", function () {
        if (o.kind === "task") openTask(o.target); else goToItem(o.target);
      });
      box.appendChild(row);
    });
    return box;
  }

  function renderMeetings() {
    var list = $("list-meetings");
    list.textContent = "";
    list.className = "";
    var now = Date.now();
    var today = dayStart(new Date());
    var days = {};
    var order = [];
    shownMeetings().forEach(function (m) {
      if (needles.length && !hit(meetingParts(m))) return;
      var key = dayStart(meetingDate(m));
      var offset = Math.round((key - today) / DAY);
      if (offset < 0 || offset > 7) return;
      if (!days[key]) { days[key] = { offset: offset, key: key, meetings: [] }; order.push(key); }
      days[key].meetings.push(m);
    });
    order.sort(function (a, b) { return a - b; });
    var left = meetingsLeftToday();
    $("n-meetings").textContent = left ? left + " to come today" : "";
    if (!order.length) {
      if (!needles.length) list.appendChild(el("p", "empty", "You have no meetings in the next 7 days."));
      return 0;
    }
    var cardsShown = 0;
    // Today goes in the left column, the following days in the right one (one column on a narrow screen).
    var colLeft = el("div", "meet-col");
    var colRight = el("div", "meet-col");
    list.className = "meet-cols";
    list.appendChild(colLeft);
    list.appendChild(colRight);
    if (!needles.length && days[today] === undefined) {
      var none = el("div", "day-none");
      none.appendChild(el("h3", "theme day", "Today"));
      none.appendChild(el("p", "empty", "No meetings today."));
      colLeft.appendChild(none);
    }
    order.forEach(function (key) {
      var column = key === today ? colLeft : colRight;
      var day = days[key];
      var name = day.offset === 0 ? "Today" : day.offset === 1 ? "Tomorrow"
        : new Date(key).toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" });
      column.appendChild(el("h3", "theme day", name));
      var cards = el("div", "rows");
      var byTime = function (a, b) {
        if (!!a.all_day !== !!b.all_day) return a.all_day ? -1 : 1;
        return meetingDate(a).getTime() - meetingDate(b).getTime();
      };
      var earlier = [];
      day.meetings.sort(byTime).forEach(function (m) {
        cardsShown++;
        if (day.offset === 0 && meetingEnded(m, now)) earlier.push(m);
        else cards.appendChild(meetingCard(m, now));
      });
      if (cards.children.length) column.appendChild(cards);
      if (earlier.length) {
        var fold = el("details", "earlier");
        var head = el("summary", null, "Earlier today · " + earlier.length);
        head.addEventListener("click", function () { state.folds.earlier = !fold.open; });
        fold.appendChild(head);
        var inner = el("div", "rows");
        earlier.forEach(function (m) { inner.appendChild(meetingCard(m, now)); });
        fold.appendChild(inner);
        fold.open = needles.length ? true : !!state.folds.earlier;
        column.appendChild(fold);
      }
    });
    return cardsShown;
  }

  // ---------- Projects ----------

  var STAGES = [
    { id: "in_progress", label: "In progress" },
    { id: "ongoing", label: "Ongoing" },
    { id: "planned", label: "Planned" },
    { id: "idea", label: "Idea" },
    { id: "paused", label: "Paused" },
    { id: "done", label: "Done" },
  ];
  var CHANGE_COLS = "id, project_id, space, changed_on, text, source_label, source_url, origin, created_at";
  var CHANGE_DAYS = 14;   // how far back the page loads changes
  var STRIP_DAYS = 3;     // the "What changed" strip looks at today and the two days before
  var STRIP_FIRST = 5;    // lines shown before "Show all"

  function stageOf(p) {
    return STAGES.some(function (s) { return s.id === p.stage; }) ? p.stage : "idea";
  }

  function stageLabel(p) {
    return STAGES.filter(function (s) { return s.id === stageOf(p); })[0].label;
  }

  function sameId(a, b) {
    return a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);
  }

  function byName(a, b) {
    var x = String(a.name).toLowerCase();
    var y = String(b.name).toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
  }

  function isTopLevel(p) { return p.parent_id === null || p.parent_id === undefined; }
  function isArea(p) { return p.kind === "area"; }
  function parentOf(p) { return isTopLevel(p) ? null : projectById(p.parent_id); }

  function topicsOf(p) {
    return state.projects.filter(function (x) { return sameId(x.parent_id, p.id); }).sort(byName);
  }

  // "Parent › Topic" for a topic, the plain name for anything else.
  function projectLabel(p) {
    var up = parentOf(p);
    return up ? up.name + " › " + p.name : p.name;
  }

  // The project itself and its topics.
  function familyIds(p) {
    return [p.id].concat(topicsOf(p).map(function (t) { return t.id; }));
  }

  function inFamily(p, id) {
    return familyIds(p).some(function (x) { return sameId(x, id); });
  }

  function openTasksOf(p) {
    var ids = familyIds(p);
    return state.tasks.filter(function (t) {
      return t.status === "open" && ids.some(function (id) { return sameId(id, t.project_id); });
    });
  }

  function ownTasksOf(p) {
    return state.tasks.filter(function (t) { return t.status === "open" && sameId(t.project_id, p.id); });
  }

  function unsortedTasks() {
    return state.tasks.filter(function (t) {
      return t.status === "open" && (t.project_id === null || t.project_id === undefined) && inFilter(t);
    });
  }

  function countText(tasks) {
    if (!tasks.length) return "No open tasks";
    var urgent = tasks.filter(function (t) { return t.urgent; }).length;
    return tasks.length + (tasks.length === 1 ? " open task" : " open tasks") + (urgent ? " · " + urgent + " urgent" : "");
  }

  function planDate(day) {
    var d = new Date(day + "T12:00:00");
    var opts = { weekday: "short", day: "numeric", month: "short" };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
    return d.toLocaleDateString([], opts);
  }

  function shortDate(d) {
    return d.getDate() + " " + d.toLocaleDateString([], { month: "short" });
  }

  // A change's day ("2026-11-12") for a line: "12 Nov", with the year when it is not this year.
  function changeDate(day) {
    var d = new Date(day + "T12:00:00");
    if (isNaN(d.getTime())) return "";
    return shortDate(d) + (d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : "");
  }

  function suggestionKey(p, text) {
    return p.id + "\n" + String(text).trim().toLowerCase();
  }

  // Review suggestions you dismissed, kept in this browser: { key: when } with the newest 500.
  var DISMISSED_KEY = "desk.dismissedSuggestions";
  var DISMISSED_MAX = 500;
  var dismissedSug = null;

  function dismissedSuggestions() {
    if (dismissedSug) return dismissedSug;
    var made = {};
    try {
      var parsed = JSON.parse(readPref(DISMISSED_KEY, "{}"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        Object.keys(parsed).forEach(function (k) { if (typeof parsed[k] === "number") made[k] = parsed[k]; });
      }
    } catch (_) { /* unreadable: start empty */ }
    dismissedSug = made;
    return made;
  }

  function dismissSuggestion(p, text) {
    var all = dismissedSuggestions();
    all[suggestionKey(p, text)] = Date.now();
    var keys = Object.keys(all);
    if (keys.length > DISMISSED_MAX) {
      keys.sort(function (a, b) { return all[b] - all[a]; });
      keys.slice(DISMISSED_MAX).forEach(function (k) { delete all[k]; });
    }
    writePref(DISMISSED_KEY, JSON.stringify(all));
    render();
  }

  // The review's suggested tasks, without the ones already a task on this project or already added this session.
  function openSuggestions(p, review, open) {
    var have = {};
    open.forEach(function (t) { have[String(t.title).trim().toLowerCase()] = true; });
    return (Array.isArray(review.suggested_tasks) ? review.suggested_tasks : []).map(function (x) { return String(x || "").trim(); })
      .filter(function (text) {
        var key = suggestionKey(p, text);
        return text && !have[text.toLowerCase()] && !state.doneSuggestions[key] && !dismissedSuggestions()[key];
      });
  }

  function suggestTask(p, text) {
    var task = blankTask(p.space, text);
    task.project = p.name;
    task.project_id = p.id;
    task.context = "Suggested by the review of " + p.name;
    task.fromReview = suggestionKey(p, text);
    showDialog(task, null);
  }

  // Asks Claude to look at the project again. Takes up to a minute; the rest of the page stays usable.
  async function reviewPlan(p) {
    if (state.reviewing[p.id]) return;
    state.reviewing[p.id] = true;
    render();
    var failed = "The review did not finish. Try again in a minute.";
    try {
      var res = await sb.functions.invoke("plan-review", { body: { plan_id: p.id } });
      if (res.error || !res.data || res.data.ok === false || !res.data.plan) {
        notice(failed);
      } else {
        var now = state.projects.filter(function (x) { return x.id === p.id; })[0] || p;
        now.standing = res.data.plan.standing || null;
        now.review = res.data.plan.review || {};
        now.reviewed_at = res.data.plan.reviewed_at || null;
        state.openProject = p.id;
        notice("");
      }
    } catch (_) {
      notice(failed);
    }
    delete state.reviewing[p.id];
    render();
  }

  // ----- The change log -----
  // The text, the source label and the change itself are partly written by a model from other people's content:
  // plain text only, and a source is a link only when its address passes the https check.

  function newestChange(a, b) {
    if (a.changed_on !== b.changed_on) return a.changed_on > b.changed_on ? -1 : 1;
    var x = String(a.created_at || ""), y = String(b.created_at || "");
    return x === y ? 0 : x > y ? -1 : 1;
  }

  // Every change the page knows for a project and its topics (the last 14 days, and its whole log once opened).
  function knownChanges(p) {
    var ids = familyIds(p);
    var seen = {};
    var out = [];
    var entry = state.log[p.id];
    (state.changes || []).concat(entry ? entry.rows : []).forEach(function (c) {
      if (seen[c.id] || !ids.some(function (id) { return sameId(id, c.project_id); })) return;
      seen[c.id] = true;
      out.push(c);
    });
    return out.sort(newestChange);
  }

  function patchChange(id, changes) {
    var all = (state.changes || []).slice();
    Object.keys(state.log).forEach(function (k) { all = all.concat(state.log[k].rows); });
    all.forEach(function (c) { if (sameId(c.id, id)) Object.keys(changes).forEach(function (f) { c[f] = changes[f]; }); });
  }

  // Loads a project's whole log (it and its topics) the first time its page is opened.
  async function fetchLog(p) {
    var entry = state.log[p.id];
    entry.loading = true;
    entry.error = null;
    try {
      var res = await sb.from("project_changes").select(CHANGE_COLS).in("project_id", familyIds(p))
        .order("changed_on", { ascending: false }).order("created_at", { ascending: false }).limit(200);
      if (res.error) throw new Error(res.error.message);
      entry.rows = res.data || [];
    } catch (err) {
      entry.error = err && err.message ? err.message : "unknown error";
    }
    entry.loading = false;
    render();
  }

  function ensureLog(p) {
    if (state.log[p.id]) return;
    state.log[p.id] = { rows: [], loading: true, error: null };
    fetchLog(p);
  }

  async function saveFix() {
    var fix = state.fix;
    if (!fix) return;
    var text = String(fix.text || "").trim();
    if (!text) { fix.error = "Write the corrected text first."; render(); return; }
    state.fix = null;
    patchChange(fix.id, { text: text, origin: "you" });
    render();
    var res = await sb.from("project_changes").update({ text: text, origin: "you" }).eq("id", fix.id);
    if (res.error) {
      notice("That did not save: " + res.error.message);
      state.log = {};
    }
    await load();
  }

  function fixForm(c, where) {
    var form = el("form", "change-fix");
    var ta = document.createElement("textarea");
    ta.className = "fix-text";
    ta.rows = 2;
    ta.maxLength = 2000;
    ta.value = state.fix.text;
    ta.setAttribute("aria-label", "Corrected text");
    ta.addEventListener("input", function () { state.fix.text = ta.value; });
    ta.addEventListener("keydown", function (event) {
      if (event.key === "Escape") { event.preventDefault(); state.fix = null; render(); }
    });
    form.appendChild(ta);
    if (state.fix.error) form.appendChild(el("p", "error", state.fix.error));
    var row = el("div", "actions");
    var save = el("button", "primary small", "Save");
    save.type = "submit";
    row.appendChild(save);
    row.appendChild(button("Cancel", "btn subtle small", function () { state.fix = null; render(); }));
    form.appendChild(row);
    form.addEventListener("submit", function (event) { event.preventDefault(); saveFix(); });
    return form;
  }

  // One line of the change log: where it happened, the words, the source and Correct.
  // `page` is the project whose page it sits on; null in the strip, which names the project instead.
  function changeLine(c, where, page) {
    var line = el("div", "change-line" + (c.origin === "you" ? " is-yours" : ""));
    line.setAttribute("data-change", c.id);
    orgMark(line, c.space);
    var head = el("p", "change-head");
    if (isNewChange(c)) head.appendChild(newMark());
    if (where === "log") head.appendChild(el("span", "meta change-date", changeDate(c.changed_on)));
    var owner = projectById(c.project_id);
    if (!page && owner) head.appendChild(el("span", "change-project", projectLabel(owner)));
    if (page && owner && !sameId(owner.id, page.id)) head.appendChild(el("span", "topic-chip", owner.name));
    if (c.origin === "you") head.appendChild(el("span", "pill pill-yours", "yours"));
    line.appendChild(head);
    var editing = state.fix && sameId(state.fix.id, c.id) && state.fix.where === where;
    if (editing) {
      line.appendChild(fixForm(c, where));
      return line;
    }
    var yours = where === "log" && page && c.origin === "you"; // only your own lines can be edited or removed
    if (yours && state.updEdit && sameId(state.updEdit.id, c.id)) {
      line.appendChild(updateEditForm(c));
      return line;
    }
    var body = el("p", "change-body");
    body.appendChild(el("span", "change-text", String(c.text || "")));
    var href = httpsLink(c.source_url);
    if (href) {
      body.appendChild(document.createTextNode(" "));
      body.appendChild(linkTo(href, (c.source_label ? String(c.source_label) : F.host(href)) + " ↗", "chip"));
    } else if (c.source_label) {
      body.appendChild(el("span", "fine change-source", " " + String(c.source_label)));
    }
    line.appendChild(body);
    if (yours) {
      line.appendChild(yourLineActions(c, page));
      return line;
    }
    var fixBtn = button("Correct", "quiet change-correct", function () {
      state.fix = { id: c.id, where: where, text: String(c.text || ""), error: "" };
      render();
      var ta = onPage('[data-change="' + c.id + '"] .fix-text');
      if (ta) ta.focus();
    });
    fixBtn.setAttribute("aria-label", "Correct this line");
    line.appendChild(fixBtn);
    return line;
  }

  // "What changed": the lines of the most recent day with any, within the last three days.
  function renderChangesStrip() {
    var box = $("project-changes");
    box.textContent = "";
    var back = new Date();
    back.setDate(back.getDate() - (STRIP_DAYS - 1));
    var cutoff = localDay(back);
    var rows = (state.changes || []).filter(function (c) {
      return inFilter(c) && c.changed_on >= cutoff && projectById(c.project_id);
    });
    var day = rows.reduce(function (best, c) { return c.changed_on > best ? c.changed_on : best; }, "");
    var dayName = "";
    if (day) {
      rows = rows.filter(function (c) { return c.changed_on === day; }).sort(newestChange);
      dayName = day === localDay() ? "today" : day === localDay(new Date(Date.now() - DAY)) ? "yesterday" : changeDate(day);
    }
    var bar = makeBar("changes", "What changed", rows.length ? rows.length : 0, dayName ? el("span", "bar-time meta", dayName) : null, false, "project-changes");
    box.appendChild(bar.box);
    var body = el("div", "lines");
    if (!rows.length) {
      body.appendChild(el("p", "empty", "The daily update has not added anything yet."));
    } else {
      var shown = state.changesAll ? rows : rows.slice(0, STRIP_FIRST);
      shown.forEach(function (c) { body.appendChild(changeLine(c, "strip", null)); });
      if (rows.length > STRIP_FIRST) {
        var more = button(state.changesAll ? "Show fewer" : "Show all " + rows.length, "btn small", function () {
          state.changesAll = !state.changesAll;
          render();
        });
        more.setAttribute("aria-expanded", state.changesAll ? "true" : "false");
        body.appendChild(more);
      }
    }
    bar.body.appendChild(body);
  }

  async function addLine() {
    var form = state.addLine;
    if (!form) return;
    var text = String(form.text || "").trim();
    if (!text) { form.error = "Write what changed first."; render(); return; }
    var target = projectById(form.projectId);
    if (!target) return;
    var day = form.date || localDay();
    form.saving = true;
    form.error = "";
    render();
    var res = await sb.from("project_changes")
      .insert({ project_id: target.id, space: target.space, changed_on: day, text: text, origin: "you" })
      .select(CHANGE_COLS).single();
    if (res.error || !res.data) {
      form.saving = false;
      form.error = "Not saved: " + (res.error ? res.error.message : "unknown error");
      render();
      return;
    }
    var page = projectById(form.pageId);
    state.addLine = null;
    state.changes = (state.changes || []).concat([res.data]).sort(newestChange);
    if (page && state.log[page.id]) state.log[page.id].rows = state.log[page.id].rows.concat([res.data]).sort(newestChange);
    render();
  }

  function addLineForm(p) {
    var form = state.addLine;
    var box = el("form", "change-add");
    box.setAttribute("data-add-line", p.id);
    var row = el("div", "td-row");
    var dateBox = el("div");
    var dl = el("label", null, "Date");
    dl.setAttribute("for", "al-date");
    var date = document.createElement("input");
    date.type = "date";
    date.id = "al-date";
    date.value = form.date;
    date.addEventListener("input", function () { form.date = date.value; });
    dateBox.appendChild(dl);
    dateBox.appendChild(date);
    row.appendChild(dateBox);
    var topics = topicsOf(p);
    if (topics.length) {
      var whoBox = el("div");
      var wl = el("label", null, "About");
      wl.setAttribute("for", "al-topic");
      var who = document.createElement("select");
      who.id = "al-topic";
      [p].concat(topics).forEach(function (x) {
        var o = el("option", null, x === p ? p.name : "Topic: " + x.name);
        o.value = String(x.id);
        who.appendChild(o);
      });
      who.value = String(form.projectId);
      who.addEventListener("change", function () { form.projectId = who.value; });
      whoBox.appendChild(wl);
      whoBox.appendChild(who);
      row.appendChild(whoBox);
    }
    box.appendChild(row);
    var tl = el("label", null, "What changed");
    tl.setAttribute("for", "al-text");
    box.appendChild(tl);
    var ta = document.createElement("textarea");
    ta.id = "al-text";
    ta.rows = 2;
    ta.maxLength = 2000;
    ta.value = form.text;
    ta.addEventListener("input", function () { form.text = ta.value; });
    box.appendChild(ta);
    if (form.error) box.appendChild(el("p", "error", form.error));
    var actions = el("div", "actions");
    var save = el("button", "primary small", form.saving ? "Saving…" : "Save");
    save.type = "submit";
    save.disabled = !!form.saving;
    actions.appendChild(save);
    actions.appendChild(button("Cancel", "btn subtle small", function () { state.addLine = null; render(); }));
    box.appendChild(actions);
    box.addEventListener("submit", function (event) { event.preventDefault(); if (!form.saving) addLine(); });
    return box;
  }

  function changeLog(inside, p) {
    inside.appendChild(label("Change log"));
    var entry = state.log[p.id];
    if (!entry || entry.loading) {
      inside.appendChild(el("p", "fine", "Loading the change log…"));
    } else if (entry.error) {
      var bad = el("p", "error", "The change log could not be read: " + entry.error + " ");
      bad.appendChild(button("Try again", "btn small", function () { fetchLog(p); render(); }));
      inside.appendChild(bad);
    }
    if (entry && !entry.loading && !entry.error) {
      var rows = knownChanges(p);
      if (!rows.length) inside.appendChild(el("p", "empty", "Nothing is logged for this yet."));
      var list = el("div", "change-log");
      rows.forEach(function (c) { list.appendChild(changeLine(c, "log", p)); });
      // v46: the whole log is one fold, closed until you open it; the choice is remembered for every project.
      if (rows.length) {
        var fold = el("details", "log-fold");
        var newest = rows[0] && rows[0].changed_on ? ", newest " + shortDate(new Date(rows[0].changed_on + "T12:00:00")) : "";
        fold.appendChild(el("summary", null, rows.length + (rows.length === 1 ? " line" : " lines") + newest));
        fold.open = needles.length ? true : barOpen("log", false);
        fold.addEventListener("toggle", function () { if (!needles.length) setBar("log", fold.open); });
        fold.appendChild(list);
        inside.appendChild(fold);
      }
    }
    if (state.addLine && sameId(state.addLine.pageId, p.id)) {
      inside.appendChild(addLineForm(p));
    } else {
      inside.appendChild(button("Add a line", "btn small", function () {
        state.addLine = { pageId: p.id, projectId: p.id, date: localDay(), text: "", error: "", saving: false };
        render();
        var ta = onPage("#al-text");
        if (ta) ta.focus();
      }));
    }
  }

  // ----- Your own updates, and rewriting how things stand -----
  // An update you write is saved in project_changes (origin "you"), then the project-refresh function rewrites the
  // standing and the Open now list from the log. An update on a topic also refreshes its parent, whose text covers its topics.
  // Nothing here sends anything. What comes back is shown as text only.

  var UPDATE_MAX = 600;
  var REFRESH_FAIL = "The Desk could not rewrite it just now.";

  function updateForm(p) {
    var f = state.upd[p.id];
    if (!f) f = state.upd[p.id] = { text: "", date: localDay(), about: String(p.id), error: "", saving: false };
    return f;
  }

  // The projects to rewrite after a change on `owner`: the owner, then its parent.
  function refreshChain(owner) {
    var up = parentOf(owner);
    return up ? [owner.id, up.id] : [owner.id];
  }

  function changeById(id) {
    var all = (state.changes || []).slice();
    Object.keys(state.log).forEach(function (k) { all = all.concat(state.log[k].rows); });
    return all.filter(function (c) { return sameId(c.id, id); })[0] || null;
  }

  // The words for a text and a date typed into one of the update boxes; "" when both are fine.
  function updateProblem(text, day) {
    if (!text) return "Write the update first.";
    if (text.length > UPDATE_MAX) return "Keep the update to " + UPDATE_MAX + " characters or fewer.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "")) return "Choose the date of the update.";
    if (day > localDay()) return "The date cannot be in the future.";
    return "";
  }

  // Asks project-refresh to rewrite how things stand for each project in `ids`, one after the other. Only one
  // rewrite runs per page: a request made meanwhile is remembered and runs when the first is done. The page stays usable.
  async function refreshProjects(pageId, ids, scratch) {
    var cur = state.refresh[pageId];
    if (cur && cur.busy) {
      if (scratch) return;
      ids.forEach(function (id) { if (cur.next.indexOf(id) < 0) cur.next.push(id); });
      return;
    }
    var rest = ids.slice();
    if (cur && cur.rest && !scratch) cur.rest.forEach(function (id) { if (rest.indexOf(id) < 0) rest.unshift(id); }); // a failed try is not forgotten
    var job = { busy: true, next: [], rest: rest, scratch: !!scratch, error: "" };
    state.refresh[pageId] = job;
    render();
    while (job.rest.length) {
      var body = { project_id: job.rest[0] };
      if (scratch) body.from_scratch = true;
      var res;
      try {
        res = await sb.functions.invoke("project-refresh", { body: body });
      } catch (e) {
        res = { error: e };
      }
      var d = res && !res.error ? res.data : null;
      if (d && d.ok === true && typeof d.standing === "string" && Array.isArray(d.open_now)) {
        var target = projectById(job.rest[0]);
        if (target) {
          target.standing = d.standing;
          target.open_now = d.open_now.filter(function (x) { return typeof x === "string"; });
        }
        job.rest.shift();
        if (job.rest.length) render();
      } else {
        job.error = (await failureWords(res, REFRESH_FAIL)).words;
        break;
      }
    }
    job.busy = false;
    var more = job.next.slice().sort(function (a, b) { return sameId(a, pageId) ? 1 : sameId(b, pageId) ? -1 : 0; });
    if (job.error) {
      job.next = [];
      render();
    } else if (more.length) {
      delete state.refresh[pageId];
      refreshProjects(pageId, more, false);
    } else {
      delete state.refresh[pageId];
      render();
    }
  }

  function standingNote(p) {
    var job = state.refresh[p.id];
    if (!job) return null;
    if (job.busy) {
      var wait = el("p", "run-busy refresh-busy", "Rewriting how things stand...");
      wait.setAttribute("role", "status");
      return wait;
    }
    var bad = el("p", "error refresh-error", "Your change is saved, but how things stand was not rewritten. " + job.error + " ");
    bad.setAttribute("role", "alert");
    bad.appendChild(button("Try again", "btn small", function () { refreshProjects(p.id, job.rest, job.scratch); }));
    return bad;
  }

  async function addUpdate(p) {
    var f = updateForm(p);
    if (f.saving) return;
    var owner = projectById(f.about) || p;
    var text = String(f.text || "").trim();
    var problem = updateProblem(text, f.date);
    if (problem) { f.error = problem; render(); return; }
    f.saving = true;
    f.error = "";
    render();
    var res = await sb.from("project_changes")
      .insert({ project_id: owner.id, space: owner.space, changed_on: f.date, text: text, origin: "you" })
      .select(CHANGE_COLS).single();
    if (res.error || !res.data) {
      f.saving = false;
      f.error = "Not saved: " + (res.error ? res.error.message : "unknown error");
      render();
      return;
    }
    delete state.upd[p.id];
    state.changes = (state.changes || []).concat([res.data]).sort(newestChange);
    if (state.log[p.id]) state.log[p.id].rows = state.log[p.id].rows.concat([res.data]).sort(newestChange);
    render();
    refreshProjects(p.id, refreshChain(owner), false);
  }

  function updateBox(inside, p) {
    var f = updateForm(p);
    var box = el("form", "change-add update-box");
    box.noValidate = true; // the page says what is wrong in its own words
    box.setAttribute("data-update-box", p.id);
    var tl = el("label", "upd-label sect-label", "Add an update");
    tl.setAttribute("for", "upd-text-" + p.id);
    box.appendChild(tl);
    var ta = document.createElement("textarea");
    ta.id = "upd-text-" + p.id;
    ta.setAttribute("data-keep", "upd-text-" + p.id);
    ta.rows = 2;
    ta.maxLength = UPDATE_MAX;
    ta.placeholder = "I sent the acceptance request on Friday";
    ta.value = f.text;
    ta.addEventListener("input", function () { f.text = ta.value; });
    box.appendChild(ta);
    var row = el("div", "td-row upd-row");
    var topics = topicsOf(p);
    if (topics.length) {
      var whoBox = el("div");
      var wl = el("label", null, "About");
      wl.setAttribute("for", "upd-about-" + p.id);
      var who = document.createElement("select");
      who.id = "upd-about-" + p.id;
      [p].concat(topics).forEach(function (x) {
        var o = el("option", null, x === p ? p.name : "Topic: " + x.name);
        o.value = String(x.id);
        who.appendChild(o);
      });
      who.value = f.about;
      who.addEventListener("change", function () { f.about = who.value; });
      whoBox.appendChild(wl);
      whoBox.appendChild(who);
      row.appendChild(whoBox);
    }
    var dateBox = el("div");
    var dl = el("label", null, "Date");
    dl.setAttribute("for", "upd-date-" + p.id);
    var date = document.createElement("input");
    date.type = "date";
    date.id = "upd-date-" + p.id;
    date.max = localDay();
    date.value = f.date;
    date.addEventListener("input", function () { f.date = date.value; });
    dateBox.appendChild(dl);
    dateBox.appendChild(date);
    row.appendChild(dateBox);
    box.appendChild(row);
    if (f.error) {
      var bad = el("p", "error", f.error);
      bad.setAttribute("role", "alert");
      box.appendChild(bad);
    }
    var actions = el("div", "actions");
    var add = el("button", "primary small", f.saving ? "Saving..." : "Add update");
    add.type = "submit";
    add.disabled = f.saving;
    actions.appendChild(add);
    box.appendChild(actions);
    box.addEventListener("submit", function (event) { event.preventDefault(); addUpdate(p); });
    inside.appendChild(box);

    var job = state.refresh[p.id];
    var scratch = el("div", "upd-scratch");
    scratch.appendChild(el("p", "fine", "Rebuilds this text from the change log, your updates, open tasks and reminders only, ignoring the current wording."));
    var again = button("Rewrite from scratch", "btn small subtle", function () { refreshProjects(p.id, [p.id], true); });
    again.disabled = !!(job && job.busy);
    scratch.appendChild(again);
    inside.appendChild(scratch);
  }

  // Edit and Remove on a line of your own in the change log. Remove asks first, in the page's usual way.
  function yourLineActions(c, page) {
    var acts = el("div", "change-acts");
    if (state.updAsk !== null && sameId(state.updAsk, c.id)) {
      acts.appendChild(el("span", "note-ask", "Remove this update?"));
      acts.appendChild(button("Yes, remove", "btn small danger", function () { removeUpdate(c, page); }));
      acts.appendChild(button("Keep", "btn small", function () { state.updAsk = null; render(); }));
      return acts;
    }
    var edit = button("Edit", "btn small subtle upd-edit", function () {
      state.updAsk = null;
      state.fix = null;
      state.updEdit = { id: c.id, pageId: page.id, text: String(c.text || ""), date: c.changed_on, error: "", saving: false };
      render();
      var ta = onPage("#ue-text");
      if (ta) ta.focus();
    });
    edit.setAttribute("aria-label", "Edit this update");
    acts.appendChild(edit);
    var rm = button("Remove", "btn small subtle upd-remove", function () {
      state.updEdit = null;
      state.updAsk = c.id;
      render();
    });
    rm.setAttribute("aria-label", "Remove this update");
    acts.appendChild(rm);
    return acts;
  }

  function updateEditForm(c) {
    var e = state.updEdit;
    var form = el("form", "change-fix");
    form.noValidate = true;
    var ta = document.createElement("textarea");
    ta.id = "ue-text";
    ta.setAttribute("data-keep", "ue-text");
    ta.className = "fix-text";
    ta.rows = 2;
    ta.maxLength = UPDATE_MAX;
    ta.value = e.text;
    ta.setAttribute("aria-label", "Your update");
    ta.addEventListener("input", function () { e.text = ta.value; });
    ta.addEventListener("keydown", function (event) {
      if (event.key === "Escape") { event.preventDefault(); state.updEdit = null; render(); }
    });
    form.appendChild(ta);
    var row = el("div", "td-row upd-row");
    var dateBox = el("div");
    var dl = el("label", null, "Date");
    dl.setAttribute("for", "ue-date");
    var date = document.createElement("input");
    date.type = "date";
    date.id = "ue-date";
    date.max = localDay();
    date.value = e.date;
    date.addEventListener("input", function () { e.date = date.value; });
    dateBox.appendChild(dl);
    dateBox.appendChild(date);
    row.appendChild(dateBox);
    form.appendChild(row);
    if (e.error) {
      var bad = el("p", "error", e.error);
      bad.setAttribute("role", "alert");
      form.appendChild(bad);
    }
    var actions = el("div", "actions");
    var save = el("button", "primary small", e.saving ? "Saving..." : "Save");
    save.type = "submit";
    save.disabled = e.saving;
    actions.appendChild(save);
    actions.appendChild(button("Cancel", "btn subtle small", function () { state.updEdit = null; render(); }));
    form.appendChild(actions);
    form.addEventListener("submit", function (event) { event.preventDefault(); saveUpdate(); });
    return form;
  }

  async function saveUpdate() {
    var e = state.updEdit;
    if (!e || e.saving) return;
    var row = changeById(e.id);
    if (!row || row.origin !== "you") { state.updEdit = null; render(); return; } // only your own lines change here
    var text = String(e.text || "").trim();
    var problem = updateProblem(text, e.date);
    if (problem) { e.error = problem; render(); return; }
    e.saving = true;
    e.error = "";
    render();
    var res = await sb.from("project_changes").update({ text: text, changed_on: e.date }).eq("id", e.id).eq("origin", "you");
    if (res.error) {
      e.saving = false;
      e.error = "Not saved: " + res.error.message;
      render();
      return;
    }
    patchChange(e.id, { text: text, changed_on: e.date });
    state.updEdit = null;
    render();
    var page = projectById(e.pageId);
    var owner = projectById(row.project_id);
    if (page && owner) refreshProjects(page.id, refreshChain(owner), false);
  }

  async function removeUpdate(c, page) {
    var row = changeById(c.id);
    state.updAsk = null;
    if (!row || row.origin !== "you") { render(); return; } // only your own lines are removed here
    var res = await sb.from("project_changes").delete().eq("id", c.id).eq("origin", "you").select("id");
    if (res.error || !Array.isArray(res.data) || !res.data.length) {
      notice("That update was not removed" + (res.error ? ": " + res.error.message : "."));
      render();
      return;
    }
    notice("");
    state.changes = (state.changes || []).filter(function (x) { return !sameId(x.id, c.id); });
    Object.keys(state.log).forEach(function (k) { state.log[k].rows = state.log[k].rows.filter(function (x) { return !sameId(x.id, c.id); }); });
    render();
    var owner = projectById(row.project_id);
    if (owner) refreshProjects(page.id, refreshChain(owner), false);
  }

  // ----- Cards and pages -----

  // True when you added an update of your own after the last review: what that review flagged may no longer hold.
  function reviewOvertaken(p) {
    var at = stampOf(p.reviewed_at);
    if (!at) return false;
    return knownChanges(p).some(function (c) { return c.origin === "you" && stampOf(c.created_at) > at; });
  }

  function lastChangeOf(p) {
    var rows = knownChanges(p);
    return rows.length ? rows[0] : null;
  }

  function cardParts(p) {
    var parts = planParts(p);
    topicsOf(p).forEach(function (t) { parts.push(t.name, t.standing, t.what); });
    knownChanges(p).forEach(function (c) { parts.push(c.text); });
    keyDatesOf(p).forEach(function (k) { if (k.status !== "dropped") parts.push(k.text, k.note); });
    return parts;
  }

  // The words written about the project; the card and the page both start from them.
  function standingText(p) {
    return p.standing || p.what || "";
  }

  function addTaskHere(p) {
    var task = blankTask(p.space, "");
    task.project = projectLabel(p);
    task.project_id = p.id;
    showDialog(task, null);
  }

  function taskGroup(inside, rows, name, withAdd, topic) {
    if (name) {
      var head = el("div", "proj-sub");
      head.appendChild(el("h4", null, name));
      if (withAdd) head.appendChild(button("Add a task", "quiet", function () { addTaskHere(topic); }));
      inside.appendChild(head);
    }
    rows.forEach(function (t) { inside.appendChild(projTaskLine(t)); });
  }

  // v72: a task on a project page is one plain line: tick it off, or open the full task. It never opens in place.
  function projTaskLine(t) {
    var line = el("div", "ptask");
    line.setAttribute("data-task", t.id);
    var tick = document.createElement("input");
    tick.type = "checkbox";
    tick.className = "round ptask-check";
    tick.setAttribute("aria-label", "Mark task done: " + t.title);
    tick.addEventListener("change", function () { if (tick.checked) finishTask(t, line); });
    line.appendChild(tick);
    var title = button(t.title, "ptask-title", function () { openTask(t); });
    title.title = t.title;
    line.appendChild(title);
    if (t.urgent) line.appendChild(pill("Urgent", "now", "ptask-pill"));
    var bits = [];
    var when = planWhenText(t);
    if (when) bits.push(when);
    if (t.due_on) bits.push(duePill(t.due_on).text);
    if (bits.length) line.appendChild(el("span", "ptask-when" + (t.due_on && daysFrom(t.due_on) < 0 ? " att-now" : ""), bits.join(" \u00b7 ")));
    var open = button("Open task", "btn small ptask-open", function () { openTask(t); });
    open.setAttribute("aria-label", "Open task: " + t.title);
    line.appendChild(open);
    return line;
  }

  // A labelled box on an opened project page. The label also keeps its old class (owed-head), so it reads as before.
  function projSect(text, className) {
    var b = sect(text, className);
    if (b.firstChild) b.firstChild.classList.add("owed-head");
    return b;
  }

  // A box whose content wrote its own heading first (key dates, change log): that heading becomes the box label.
  function labelled(box) {
    var first = box.firstChild;
    if (first && first.classList && first.classList.contains("owed-head")) first.classList.add("sect-label");
    return box;
  }

  // v70: the page of a project in two columns. Left: where it stands, what is open, its own tasks, its topics (each
  // opens its own smaller page), then the plan, the review, notes and the history, folded. Right: the next dates and
  // the update box. `nested` is true for a topic's page inside its parent: one column, no topics of its own.
  function projectPage(p, inside, nested) {
    var topics = nested ? [] : topicsOf(p);
    var main = el("div", "pp-main");
    var side = el("div", "pp-side");
    var top = el("div", "actions pp-top");
    top.appendChild(button("Add a task", "btn small", function () { addTaskHere(p); }));
    if (!nested) top.appendChild(button("Add a topic", "btn small", function () { openPlanDialog(null, p); }));
    top.appendChild(button("See tasks", "btn small", function () { state.project = p.id; showView("tasks"); }));
    top.appendChild(button("Edit", "btn small subtle", function () { openPlanDialog(p, null); }));
    inside.appendChild(top);
    var open = openTasksOf(p);
    var review = p.review && typeof p.review === "object" ? p.review : {};

    // Where it stands
    var stands = projSect("Where it stands");
    main.appendChild(stands);
    var standing = standingText(p);
    var working = !!(state.refresh[p.id] && state.refresh[p.id].busy);
    var standNode = standing ? el("p", "gist pre", standing) : el("p", "empty", "Nothing is written down yet.");
    if (working) standNode.classList.add("is-working");
    stands.appendChild(standNode);
    var standNote = standingNote(p);
    if (standNote) stands.appendChild(standNote);

    // Open now
    var nowBox = projSect("Open now");
    main.appendChild(nowBox);
    var now = (Array.isArray(p.open_now) ? p.open_now : []).filter(function (x) { return typeof x === "string" && x.trim(); });
    if (now.length) {
      var ul = el("ul", "plan-steps open-now");
      now.forEach(function (t) { ul.appendChild(el("li", null, t)); });
      if (working) ul.classList.add("is-working");
      nowBox.appendChild(ul);
    } else {
      nowBox.appendChild(el("p", "empty", "Nothing is listed as open right now."));
    }
    var tellBox = sect(null, "sect-tell"); // the update box is the one place on the page where you tell the Desk something: tinted
    updateBox(tellBox, p);
    if (!nested || keyDatesOf(p).length) side.appendChild(projectDates(p)); // a topic without reminders has no dates box
    side.appendChild(tellBox);

    // Tasks
    var tasksSect = el("details", "sect pp-tasks");
    var tKey = p.id + ":tasks";
    tasksSect.open = state.projFold[tKey] !== false; // open until you close it
    tasksSect.addEventListener("toggle", function () { state.projFold[tKey] = tasksSect.open; });
    var tSum = el("summary", "sect-label pp-tasks-head", "Tasks");
    tasksSect.appendChild(tSum);
    main.appendChild(tasksSect);
    var tasksBox = el("div", "rows with-check proj-tasks");
    var ownOnly = topics.length ? ownTasksOf(p) : open;
    tSum.appendChild(el("span", "pp-tasks-count", String(ownOnly.length)));
    if (!ownOnly.length) tasksBox.appendChild(el("p", "empty", open.length ? "No open tasks of its own. Its topics have " + open.length + "." : "You have no open tasks here."));
    var order = function (rows) { return urgentFirst(rows.slice().sort(taskOrder)); };
    if (!topics.length) {
      taskGroup(tasksBox, order(open), "", false);
    } else {
      // The tasks of a topic are on the topic's own page, below.
      taskGroup(tasksBox, order(ownTasksOf(p)), "", false);
    }
    tasksSect.appendChild(tasksBox);

    // Topics: one line each; opening one shows its own page here.
    if (topics.length) {
      var topicsBox = projSect("Topics");
      main.appendChild(topicsBox);
      topics.forEach(function (t) {
        var isOpen = !!state.openTopic[t.id];
        var fold = el("details", "pp-topic");
        fold.setAttribute("data-topic", t.id);
        fold.open = isOpen;
        var sum = el("summary", "pp-topic-head");
        var tm = el("span", "pp-topic-main");
        tm.appendChild(el("strong", "pp-topic-name", t.name));
        var first = standingText(t).split("\n")[0];
        tm.appendChild(el("span", "pp-topic-line", first || "No standing written yet."));
        sum.appendChild(tm);
        var nk = keyDatesOf(t).filter(function (k) { return k.status === "open"; }).sort(byKeyDate)[0];
        sum.appendChild(el("span", "pp-topic-count", countText(openTasksOf(t)) + (nk ? " \u00b7 next " + keyDay(nk.on_date) : "")));
        fold.appendChild(sum);
        fold.addEventListener("toggle", function () {
          if (fold.open === !!state.openTopic[t.id]) return;
          if (fold.open) { state.openTopic[t.id] = true; ensureLog(t); } else delete state.openTopic[t.id];
          render();
        });
        if (isOpen) {
          ensureLog(t);
          var inner = el("div", "pp-topic-body project-page");
          projectPage(t, inner, true);
          fold.appendChild(inner);
        }
        topicsBox.appendChild(fold);
      });
    }

    // The plan
    var planBox = projSect("The plan");
    var planFold = projFold(p, "plan", "The plan");
    planFold.appendChild(planBox);
    main.appendChild(planFold);
    var fields = el("div", "proj-fields");
    if (p.stage) fields.appendChild(el("p", "reason", "Stage: " + stageLabel(p)));
    if (p.what && p.standing) fields.appendChild(el("p", "gist", p.what));
    if (p.next_step) fields.appendChild(el("p", "reason", "Next: " + p.next_step));
    if (p.target_on) fields.appendChild(el("p", "reason", "By " + planDate(p.target_on)));
    if (p.depends_on) fields.appendChild(el("p", "reason", "After: " + p.depends_on));
    if (p.people) fields.appendChild(el("p", "reason", "With: " + p.people));
    if (p.tools) fields.appendChild(el("p", "reason", "Tools: " + p.tools));
    var links = (Array.isArray(p.links) ? p.links : []).map(function (l) {
      return l && httpsLink(l.url) ? { href: httpsLink(l.url), label: l.label || F.host(httpsLink(l.url)) } : null;
    }).filter(Boolean);
    if (links.length) {
      var chips = el("p", "plan-links");
      links.forEach(function (l) { chips.appendChild(linkTo(l.href, l.label + " ↗", "chip")); });
      fields.appendChild(chips);
    }
    if (!fields.children.length) fields.appendChild(el("p", "empty", "No plan details yet. Press Edit to add them."));
    planBox.appendChild(fields);

    // Decisions from your meetings that are about this project or one of its topics
    var names = [p].concat(topics).map(function (x) { return plain(x.name); });
    var decisions = state.items.filter(function (i) {
      return i.lane === "commitment" && i.kind === "decision" && (i.status === "open" || i.status === "snoozed") && i.theme && names.indexOf(plain(i.theme)) >= 0;
    });
    if (decisions.length) {
      var decBox = projSect("Decisions");
      main.appendChild(decBox);
      decisions.forEach(function (d) {
        var row = el("div", "plan-task");
        row.appendChild(button(d.title, "ref", function () { goToItem(d); }));
        decBox.appendChild(row);
      });
    }

    // The review: projects only, not areas and not topics
    if (isTopLevel(p) && !isArea(p)) {
      var rv = projSect("Review");
      var rvFold = projFold(p, "review", "Review");
      rvFold.appendChild(rv);
      main.appendChild(rvFold);
      if (p.reviewed_at) rv.appendChild(el("p", "fine", "Reviewed " + shortDate(new Date(p.reviewed_at)) + (reviewOvertaken(p) ? ". You have added an update since, so this review may be out of date." : "")));
      var steps = Array.isArray(review.next_steps) ? review.next_steps.filter(Boolean) : [];
      var suggested = openSuggestions(p, review, open);
      var sources = (Array.isArray(review.sources) ? review.sources : []).filter(function (x) { return x && x.label; });
      if (steps.length) {
        rv.appendChild(label("Suggested next steps"));
        var sl = el("ul", "plan-steps");
        steps.forEach(function (t) { sl.appendChild(el("li", null, String(t))); });
        rv.appendChild(sl);
      }
      if (suggested.length) {
        rv.appendChild(label("Suggested tasks"));
        suggested.forEach(function (text) {
          var row = el("div", "plan-suggest");
          row.appendChild(el("span", "plan-suggest-text", text));
          row.appendChild(button("Add as task", "btn small", function () { suggestTask(p, text); }));
          row.appendChild(button("Dismiss", "btn small", function () { dismissSuggestion(p, text); }));
          rv.appendChild(row);
        });
      }
      if (sources.length) {
        rv.appendChild(label("From"));
        sources.forEach(function (x) {
          var row = el("p", "plan-source");
          var href = httpsLink(x.url);
          var day = x.date ? new Date(x.date + "T12:00:00") : null;
          var when = day && !isNaN(day.getTime()) ? " · " + shortDate(day) : "";
          if (href) {
            row.appendChild(linkTo(href, x.label + " ↗", "chip"));
            if (when) row.appendChild(document.createTextNode(when));
          } else {
            row.appendChild(document.createTextNode(x.label + when));
          }
          rv.appendChild(row);
        });
      }
      if (review.note) rv.appendChild(el("p", "fine", String(review.note)));
      var again = button(state.reviewing[p.id] ? "Reviewing…" : "Review now", "btn small", function () { reviewPlan(p); });
      again.disabled = !!state.reviewing[p.id];
      var reviewRow = el("p", "plan-links");
      reviewRow.appendChild(again);
      rv.appendChild(reviewRow);
    }

    // Notes tied to this project
    var projectNotes = state.notes.filter(function (n) { return sameId(n.project_id, p.id); }).sort(notesNewest);
    if (projectNotes.length) {
      var notesBox = projSect("Notes");
      var notesFold = projFold(p, "notes", "Notes \u00b7 " + projectNotes.length);
      notesFold.appendChild(notesBox);
      main.appendChild(notesFold);
      projectNotes.slice(0, 3).forEach(function (n) {
        var line = el("div", "plan-note");
        line.appendChild(el("span", "meta", noteDate(n.created_at)));
        line.appendChild(el("p", "plan-note-text", firstLines(n.body)));
        notesBox.appendChild(line);
      });
      var allNotes = el("p", "plan-links");
      allNotes.appendChild(button("All notes", "btn small", function () { showNotesFor(p); }));
      notesBox.appendChild(allNotes);
    }

    var logBox = sect(null);
    changeLog(logBox, p);
    var logFold = projFold(p, "log", "History");
    logFold.appendChild(labelled(logBox));
    main.appendChild(logFold);

    var cols = el("div", "pp-cols" + (nested ? " pp-nested" : ""));
    cols.appendChild(main);
    cols.appendChild(side);
    inside.appendChild(cols);
  }

  // A part of a project page that stays folded until you open it; your choice is kept while the page is open.
  function projFold(p, id, title) {
    var key = p.id + ":" + id;
    var d = el("details", "pp-fold");
    d.open = !!state.projFold[key];
    d.addEventListener("toggle", function () { state.projFold[key] = d.open; });
    d.appendChild(el("summary", null, title));
    return d;
  }

  // The dates of a project (and its topics) in the side column: the next three, each reminder once, then everything
  // (with Add, Edit and the ones the Desk found) in a fold.
  function projectDates(p) {
    var box = sect("Next dates", "pp-dates");
    var mine = keyDatesOf(p);
    var series = reminderSeries(mine.filter(function (k) { return k.status === "open"; }).sort(byKeyDate));
    var soonest = series.slice().sort(function (x, y) { return byKeyDate(x.first, y.first); }).slice(0, 3);
    if (!soonest.length) box.appendChild(el("p", "empty", "No reminders here."));
    soonest.forEach(function (sr) {
      var k = sr.first;
      var n = daysTo(k.on_date);
      var row = el("div", "pp-date" + (n < 0 ? " is-late" : n <= 1 ? " is-due" : ""));
      row.appendChild(el("span", "pp-date-day", n < 0 ? "Overdue" : n === 0 ? "Today" : n === 1 ? "Tomorrow" : keyDay(k.on_date)));
      var m = el("span", "pp-date-main");
      m.appendChild(el("span", "pp-date-text", sr.all.length > 1 ? seriesName(k) : String(k.text || "")));
      var bits = [];
      if (sr.all.length > 1) bits.push("\u21bb " + (sr.all.length - 1) + " more");
      if (k.repeat) bits.push("\u21bb " + REPEAT_WORDS[k.repeat]);
      if (k.hard_limit) bits.push("last day " + keyDay(k.hard_limit));
      if (bits.length) m.appendChild(el("span", "pp-date-sub", bits.join(" \u00b7 ")));
      row.appendChild(m);
      var done = button("Done", "btn small", function () { keyDone(k); });
      done.setAttribute("aria-label", "Done: " + k.text);
      row.appendChild(done);
      box.appendChild(row);
    });
    var found = mine.filter(function (k) { return k.status === "proposed"; }).length;
    var all = projFold(p, "dates", "All reminders here \u00b7 " + mine.filter(function (k) { return k.status === "open"; }).length + (found ? " \u00b7 " + found + " to confirm" : ""));
    if (found || (state.kdForm && sameId(state.kdForm.pageId, p.id)) || (state.kdEdit && mine.some(function (k) { return sameId(k.id, state.kdEdit.id); }))) all.open = true;
    var inner = el("div", "pp-dates-all");
    keyDatesSection(inner, p);
    all.appendChild(inner);
    box.appendChild(all);
    return box;
  }

  // Opens or closes a project row; one project page is open at a time.
  function toggleProject(id) {
    state.openProject = sameId(state.openProject, id) ? null : id;
    render();
    var title = onPage('[data-project="' + id + '"] .row-title');
    if (title) title.focus({ preventScroll: true });
  }

  // How much a project needs you, and the one thing that says why.
  // needs: an urgent or overdue open task, a key date that is due, past or inside its warning, or a review that asks for attention.
  // active: changed in the last 7 days, or has open tasks. quiet: the rest.
  function projectAttention(p) {
    var open = openTasksOf(p);
    var today = localDay();
    var urgent = open.filter(function (t) { return t.urgent; }).length;
    var overdue = open.filter(function (t) { return t.due_on && t.due_on < today; }).length;
    var keys = keyDatesOf(p).filter(function (k) { return k.status === "open"; }).sort(byKeyDate);
    var late = keys.filter(function (k) { return keyTone(k) === "late"; })[0];
    var due = keys.filter(function (k) { return keyTone(k) === "warn"; })[0];
    var near = keys.filter(function (k) { return keyTone(k) === "ahead" && keyInWindow(k); })[0];
    var review = p.review && typeof p.review === "object" ? p.review : {};
    var plural = function (n, one) { return n + " " + one + (n === 1 ? "" : "s"); };
    if (late) return { level: "needs", tone: "now", text: "Reminder " + keyCount(daysTo(late.on_date)) };
    if (overdue) return { level: "needs", tone: "now", text: plural(overdue, "overdue task") };
    if (urgent) return { level: "needs", tone: "now", text: plural(urgent, "urgent task") };
    if (due) return { level: "needs", tone: "soon", text: "Reminder " + (daysTo(due.on_date) === 0 ? "today" : "due, last day " + keyDay(due.hard_limit || due.on_date)) };
    if (!isArea(p) && review.attention && !reviewOvertaken(p)) return { level: "needs", tone: "soon", text: "Review: " + String(review.attention) };
    if (near) return { level: "needs", tone: "soon", text: "Reminder " + keyCount(daysTo(near.on_date)) };
    var last = lastChangeOf(p);
    var week = localDay(new Date(Date.now() - 6 * DAY));
    if (last && last.changed_on >= week) {
      var day = last.changed_on === today ? "today" : last.changed_on === localDay(new Date(Date.now() - DAY)) ? "yesterday" : changeDate(last.changed_on);
      return { level: "active", tone: "", text: "Changed " + day, changed: true };
    }
    if (open.length) return { level: "active", tone: "", text: plural(open.length, "open task") };
    var since = last ? changeDate(last.changed_on) : changeDate(localDay(new Date(Date.now() - CHANGE_DAYS * DAY)));
    return { level: "quiet", tone: "quiet", text: "Quiet since " + since };
  }

  // A project or ongoing area as a row: name and its topics count, the one most important thing, the next key date and the open tasks.
  function projectCard(p) {
    var isOpen = sameId(state.openProject, p.id);
    var att = projectAttention(p);
    var r = makeRow("article", "card plan proj pcard" + (att.level === "quiet" ? " is-quiet" : ""), p.space);
    var node = r.node;
    node.setAttribute("data-project", p.id);
    node.setAttribute("data-kind", isArea(p) ? "area" : "project");
    // v71, as in the mockup. First line: the name, its kind and a short state. Second: the one thing that matters most
    // (why it needs you, else where it stands). Third: its topics. On the right: the next date, then the open tasks.
    var topics = topicsOf(p);
    var line1 = el("div", "pcard-line");
    var title = button(p.name, "title row-title", function () {});
    line1.appendChild(title);
    line1.appendChild(el("span", "rem-chip", isArea(p) ? "Area \u00b7 ongoing" : "Project"));
    if (isNewProject(p)) line1.appendChild(newMark());
    var short = att.level === "needs" ? (att.tone === "now" ? "Needs you" : /^Reminder/.test(att.text) ? "Date near" : "Needs a look")
      : att.level === "quiet" ? att.text : att.changed ? att.text : "";
    if (short) line1.appendChild(stateText(short, att.level === "needs" ? att.tone : "quiet", "pcard-state" + (att.changed && att.text === "Changed today" ? " changed-line is-today" : "")));
    r.main.appendChild(line1);
    var standing = standingText(p).split("\n")[0];
    var why = att.level === "needs" ? att.text.replace(/^Review:\s*/, "") : "";
    var matter = why && !/^Reminder|task/.test(att.text) ? why : standing;
    if (matter) {
      var firstSentence = sentencesOf(matter)[0] || matter;
      var ml = el("p", "pcard-matter", firstSentence);
      ml.title = matter;
      if (standing && matter !== standing) ml.title = standing;
      r.main.appendChild(ml);
    }
    if (topics.length && !isOpen) {
      var tline = el("div", "proj-topics");
      tline.appendChild(el("span", "proj-topics-name", "Topics"));
      topics.forEach(function (t) {
        tline.appendChild(button(t.name, "rem-chip proj-topic-chip", function () {
          state.openProject = p.id;
          state.openTopic[t.id] = true;
          ensureLog(t);
          render();
          reveal(onPage('[data-topic="' + t.id + '"]'));
        }));
      });
      r.main.appendChild(tline);
    }
    var nextKey = keyDatesOf(p).filter(function (k) { return k.status === "open"; }).sort(byKeyDate)[0];
    r.date.appendChild(el("span", "pcard-label", "Next date"));
    var kd = el("span", "pcard-date" + (nextKey ? "" : " is-none"), nextKey ? keyDate(nextKey.on_date) + " \u00b7 " + seriesName(nextKey) : "none");
    if (nextKey) kd.title = "Next reminder: " + nextKey.text;
    r.date.appendChild(kd);
    var n = openTasksOf(p).length;
    var count = el("span", "card-count pcard-count" + (n ? "" : " is-zero"), String(n));
    count.setAttribute("aria-label", countText(openTasksOf(p)));
    r.count.appendChild(count);
    r.count.appendChild(el("span", "pcard-label", n === 1 ? "open task" : "open tasks"));
    rowOpens(r, title, isOpen, function () { toggleProject(p.id); });
    if (isOpen) {
      var inside = el("div", "fold-body project-page");
      projectPage(p, inside);
      node.appendChild(inside);
    }
    return node;
  }

  // A project picker for filing a task: top-level rows, each followed by its topics indented.
  function addProjectOptions(select, space) {
    state.projects.filter(function (p) { return p.space === space && isTopLevel(p); }).sort(byName).forEach(function (p) {
      var o = el("option", null, p.name);
      o.value = String(p.id);
      select.appendChild(o);
      topicsOf(p).forEach(function (t) {
        var to = el("option", null, "    " + t.name);
        to.value = String(t.id);
        select.appendChild(to);
      });
    });
  }

  function unsortedCard(tasks) {
    var isOpen = sameId(state.openProject, "unsorted");
    var r = makeRow("article", "card plan proj unsorted", null);
    var node = r.node;
    node.setAttribute("data-project", "unsorted");
    var title = button("Unsorted", "title row-title", function () {});
    r.main.appendChild(title);
    var looseKeys = unsortedKeys();
    rowSub(r, [el("span", "reason", looseKeys.length ? "Tasks and reminders that are not in a project yet." : "Tasks that are not in a project yet.")]);
    var today = localDay();
    var hot = tasks.filter(function (t) { return t.urgent || (t.due_on && t.due_on < today); }).length;
    r.state.appendChild(hot ? stateText(hot + (hot === 1 ? " urgent or overdue task" : " urgent or overdue tasks"), "now") : stateText(countText(tasks), tasks.length ? "" : "quiet"));
    var count = el("span", "card-count" + (tasks.length ? "" : " is-zero"), String(tasks.length));
    count.setAttribute("aria-label", countText(tasks));
    r.count.appendChild(count);
    rowOpens(r, title, isOpen, function () { toggleProject("unsorted"); });
    if (isOpen) {
      var inside = el("div", "fold-body project-page");
      if (looseKeys.length) {
        var looseBox = sect(null);
        keyDatesSection(looseBox, null);
        inside.appendChild(labelled(looseBox));
      }
      var looseTasks = projSect("Tasks");
      inside.appendChild(looseTasks);
      var list = el("div", "rows with-check proj-tasks");
      urgentFirst(tasks.slice().sort(taskOrder)).forEach(function (t) {
        var wrap = el("div", "unsorted-row");
        wrap.setAttribute("data-unsorted", t.id);
        wrap.appendChild(taskRow(t, "projects"));
        var file = el("div", "unsorted-file");
        var id = "uf-" + t.id;
        var lab = el("label", "fine", "Project");
        lab.setAttribute("for", id);
        var pick = document.createElement("select");
        pick.id = id;
        pick.setAttribute("aria-label", "Project for " + t.title);
        var none = el("option", null, "Choose a project…");
        none.value = "";
        pick.appendChild(none);
        addProjectOptions(pick, t.space);
        pick.value = "";
        pick.addEventListener("change", function () {
          var target = projectById(pick.value);
          if (target) saveTask(t.id, { project_id: target.id });
        });
        file.appendChild(lab);
        file.appendChild(pick);
        wrap.appendChild(file);
        list.appendChild(wrap);
      });
      looseTasks.appendChild(list);
      node.appendChild(inside);
    }
    return { node: node, needs: hot > 0 };
  }

  // Draws the Projects tab, grouped by how much each needs you; returns how many rows it shows.
  function renderProjects() {
    // v70: reminders have a view of their own, so their strip is gone from here.
    $("project-keydates").hidden = true;
    $("project-keydates").textContent = "";
    var keyRows = 0;
    renderChangesStrip();
    var visible = state.projects.filter(function (p) { return isTopLevel(p) && inFilter(p) && hit(cardParts(p)); });
    var rank = function (p) { var c = lastChangeOf(p); return c ? c.changed_on + "|" + String(c.created_at || "") : ""; };
    var newestFirst = function (a, b) {
      var x = rank(a), y = rank(b);
      return x === y ? byName(a, b) : x > y ? -1 : 1;
    };
    var groups = { needs: [], active: [], quiet: [] };
    visible.slice().sort(newestFirst).forEach(function (p) { groups[projectAttention(p).level].push(p); });
    var loose = unsortedTasks();
    var looseKeys = unsortedKeys();
    if (needles.length) {
      loose = hit(["Unsorted"].concat(loose.map(function (t) { return taskParts(t).join(" "); }))) ? loose : [];
      looseKeys = looseKeys.filter(function (k) { return hit([k.text, k.note]); });
    }
    var showUnsorted = loose.length || looseKeys.length;
    var unsorted = showUnsorted ? unsortedCard(loose) : null;
    var list = $("list-proj");
    list.textContent = "";
    var draw = function (level, name, projects, extra) {
      var n = projects.length + (extra ? 1 : 0);
      if (!n) return;
      var g = attnGroup(level, name, n, "projects");
      projects.forEach(function (p) { g.body.appendChild(projectCard(p)); });
      if (extra) g.body.appendChild(extra);
      list.appendChild(g.box);
    };
    // The switch: by organisation (each project a card of its own, quiet ones last, greyed, in a group you can
    // close), or what needs you first across all of them.
    var mode = readPref("desk.proj-view", "org") === "attn" ? "attn" : "org";
    var sw = $("proj-switch");
    sw.textContent = "";
    [["org", "By organisation"], ["attn", "What needs you first"]].forEach(function (x) {
      var bt = button(x[1], "seg" + (mode === x[0] ? " on" : ""), function () { writePref("desk.proj-view", x[0]); render(); });
      bt.setAttribute("aria-pressed", mode === x[0] ? "true" : "false");
      sw.appendChild(bt);
    });
    if (mode === "attn") {
      draw("needs", "Needs you", groups.needs, unsorted && unsorted.needs ? unsorted.node : null);
      draw("active", "Active", groups.active, unsorted && !unsorted.needs ? unsorted.node : null);
      draw("quiet", "Quiet", groups.quiet, null);
      var qd = list.querySelector('details[data-attn="quiet"]');
      if (qd) qd.open = needles.length ? true : barOpen("quiet-projects", true);
    } else {
      Object.keys(ORGS).forEach(function (sp) {
        var mine = function (l) { return l.filter(function (x) { return x.space === sp; }); };
        var lively = mine(groups.needs).concat(mine(groups.active));
        var quiet = mine(groups.quiet);
        if (!lively.length && !quiet.length) return;
        var sec = el("section", "proj-org org-" + sp);
        var head = el("div", "proj-org-head");
        head.appendChild(el("span", "org-tag", spaceLabel(sp)));
        var all = lively.length + quiet.length;
        head.appendChild(el("span", "count", all + (all === 1 ? " project" : " projects and areas")));
        sec.appendChild(head);
        var body = el("div", "rows");
        lively.forEach(function (x) { body.appendChild(projectCard(x)); });
        sec.appendChild(body);
        if (quiet.length) {
          var qf = el("details", "proj-quiet");
          qf.open = needles.length ? true : barOpen("proj-quiet-" + sp, true);
          qf.addEventListener("toggle", function () { setBar("proj-quiet-" + sp, qf.open); });
          var qs = el("summary", "grp-head");
          qs.appendChild(el("h3", "grp-name", "Quiet"));
          qs.appendChild(el("span", "count", String(quiet.length)));
          qf.appendChild(qs);
          var qb = el("div", "rows");
          quiet.forEach(function (x) { qb.appendChild(projectCard(x)); });
          qf.appendChild(qb);
          sec.appendChild(qf);
        }
        list.appendChild(sec);
      });
      if (unsorted) {
        var us = el("section", "proj-org");
        var uh = el("div", "proj-org-head");
        uh.appendChild(el("h3", "grp-name", "Not in a project"));
        us.appendChild(uh);
        var ub = el("div", "rows");
        ub.appendChild(unsorted.node);
        us.appendChild(ub);
        list.appendChild(us);
      }
    }
    var total = visible.length + (showUnsorted ? 1 : 0) + (needles.length ? keyRows : 0);
    var some = state.projects.some(function (p) { return isTopLevel(p) && inFilter(p); });
    $("projects-empty").hidden = some || needles.length > 0 || showUnsorted;
    // The open page loads its change log the first time it is shown.
    var shownOpen = visible.filter(function (p) { return sameId(state.openProject, p.id); })[0];
    if (shownOpen) ensureLog(shownOpen);
    return total;
  }

  var editingPlan = null; // the project in the dialog; null while adding one

  // The "Part of" picker: the top-level rows of the organisation. A row that has topics cannot become a topic.
  function fillParentChoices(space, self, chosen) {
    var pick = $("pd-parent");
    pick.textContent = "";
    var none = el("option", null, "None (a project or area of its own)");
    none.value = "";
    pick.appendChild(none);
    state.projects.filter(function (x) {
      return x.space === space && isTopLevel(x) && !(self && sameId(x.id, self.id));
    }).sort(byName).forEach(function (x) {
      var o = el("option", null, x.name);
      o.value = String(x.id);
      pick.appendChild(o);
    });
    var blocked = !!self && topicsOf(self).length > 0;
    var wanted = blocked || chosen === null || chosen === undefined ? "" : String(chosen);
    pick.value = Array.prototype.some.call(pick.options, function (o) { return o.value === wanted; }) ? wanted : "";
    pick.disabled = blocked;
    $("pd-parent-note").hidden = !blocked;
  }

  function openPlanDialog(p, parent) {
    editingPlan = p || null;
    var asTopic = p ? !isTopLevel(p) : !!parent;
    $("pd-heading").textContent = p ? (asTopic ? "Edit topic" : isArea(p) ? "Edit area" : "Edit project") : parent ? "New topic" : "New project";
    $("pd-space-box").hidden = !!p || !!parent || state.filter !== "all";
    var space = p ? p.space : parent ? parent.space : (state.filter !== "all" ? state.filter : readPref("desk.task-space", "metaculus"));
    $("pd-space").value = space;
    $("pd-name").value = p ? p.name : "";
    $("pd-kind").value = p ? (isArea(p) ? "area" : "project") : parent && isArea(parent) ? "area" : "project";
    fillParentChoices(space, p, p ? p.parent_id : parent ? parent.id : null);
    $("pd-stage").value = p ? stageOf(p) : "idea";
    $("pd-what").value = (p && p.what) || "";
    $("pd-next").value = (p && p.next_step) || "";
    $("pd-target").value = (p && p.target_on) || "";
    $("pd-after").value = (p && p.depends_on) || "";
    $("pd-people").value = (p && p.people) || "";
    $("pd-tools").value = (p && p.tools) || "";
    $("pd-error").hidden = true;
    $("pd-form").querySelector(".dlg-body").scrollTop = 0;
    var dialog = $("plan-dialog");
    if (!dialog.open) dialog.showModal();
  }

  async function savePlan() {
    var problem = $("pd-error");
    problem.hidden = true;
    var name = $("pd-name").value.trim();
    if (!name) return;
    var text = function (id) { return $(id).value.trim() || null; };
    var parent = projectById($("pd-parent").value);
    if (editingPlan && topicsOf(editingPlan).length) parent = null;
    var row = {
      name: name,
      kind: $("pd-kind").value === "area" ? "area" : "project",
      parent_id: parent ? parent.id : null,
      stage: $("pd-stage").value,
      what: text("pd-what"),
      next_step: text("pd-next"),
      target_on: $("pd-target").value || null,
      depends_on: text("pd-after"),
      people: text("pd-people"),
      tools: text("pd-tools"),
      updated_at: new Date().toISOString(),
    };
    if (editingPlan) {
      // Shown at once; if the save fails you are told and the real data comes back.
      var current = state.projects.filter(function (p) { return p.id === editingPlan.id; })[0] || editingPlan;
      Object.keys(row).forEach(function (k) { current[k] = row[k]; });
      $("plan-dialog").close();
      render();
      var res = await sb.from("projects").update(row).eq("id", current.id);
      if (res.error) notice("That did not save: " + res.error.message);
      await load();
      return;
    }
    try {
      row.space = parent ? parent.space : $("pd-space").value;
      row.is_plan = true;
      var made = await sb.from("projects").insert(row);
      if (made.error) throw new Error(made.error.message);
    } catch (err) {
      problem.textContent = "Not saved: " + (err && err.message ? err.message : "unknown error");
      problem.hidden = false;
      return;
    }
    $("plan-dialog").close();
    await load();
  }

  // ---------- Tasks ----------

  var HORIZONS = [
    { id: "today", label: "Today" },
    { id: "week", label: "This week" },
    { id: "weeks", label: "Next 2-3 weeks" },
    { id: "later", label: "Later" },
  ];
  // The sections of the Tasks list. A task sits where the planner has placed it: today, the rest of this week,
  // next week, or later (which also holds what is not on the calendar and what found no room).
  var PLAN_SECTIONS = [
    { id: "today", label: "Today" },
    { id: "week", label: "This week" },
    { id: "next", label: "Next week" },
    { id: "after", label: "In 3 to 4 weeks" },
    { id: "later", label: "Later" },
  ];

  function planSection(task) {
    var list = state.plan && state.plan.when[task.id];
    if (!list || !list.length) return "later";
    var s = plannerSettings();
    var day = Plan.workDayOf(list[0].start, s);
    var today = Plan.workDayOf(Date.now(), s);
    if (day <= today) return "today";
    var nextMonday = Plan.addDays(today, (8 - new Date(today).getDay()) % 7 || 7);
    if (day < nextMonday) return "week";
    if (day < Plan.addDays(nextMonday, 7)) return "next";
    if (day < Plan.addDays(nextMonday, 21)) return "after";
    return "later";
  }

  // In the order of the calendar; what is not on it goes last, by due date.
  function byPlannedTime(a, b) {
    var x = state.plan && state.plan.when[a.id], y = state.plan && state.plan.when[b.id];
    if (x && y) return x[0].start - y[0].start;
    if (x || y) return x ? -1 : 1;
    return taskOrder(a, b);
  }

  var REPEAT_PILL = { daily: "daily", weekly: "weekly", biweekly: "every 2 weeks", monthly: "monthly" };

  // The project of a task as written on its row: "Name", or "Parent \u203a Topic" for a topic.
  function projectName(task) {
    var p = projectById(task.project_id);
    if (p) return projectLabel(p);
    return task.projects && task.projects.name ? task.projects.name : null;
  }

  function localDay(date) {
    var d = date || new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  // Whole days from today to a date ("2026-11-14"); negative when it has passed.
  function daysFrom(day) {
    var due = new Date(day + "T12:00:00");
    var today = new Date(); today.setHours(12, 0, 0, 0);
    return Math.round((due.getTime() - today.getTime()) / DAY);
  }

  function horizonOf(task) {
    return HORIZONS.some(function (h) { return h.id === task.horizon; }) ? task.horizon : "week";
  }

  // The small due-date pill: "overdue 12d", "due today", "due tomorrow", "due Fri", "due 14 Nov".
  function duePill(day) {
    var n = daysFrom(day);
    var d = new Date(day + "T12:00:00");
    if (n < 0) return { text: "overdue " + (-n) + "d", tone: "pill-late" };
    if (n === 0) return { text: "due today", tone: "pill-today" };
    if (n === 1) return { text: "due tomorrow", tone: "" };
    if (n <= 6) return { text: "due " + d.toLocaleDateString([], { weekday: "short" }), tone: "" };
    return { text: "due " + shortDate(d), tone: "" };
  }

  // A sentence for a task that is long overdue.
  function lateNote(task) {
    if (task.status !== "open" || !task.due_on) return null;
    var late = -daysFrom(task.due_on);
    if (late < 7) return null;
    var text = "Overdue by " + late + " days (was due " + shortDate(new Date(task.due_on + "T12:00:00")) + ").";
    if (task.slips >= 2 && task.first_due_on) text += " First due " + shortDate(new Date(task.first_due_on + "T12:00:00")) + ".";
    return text;
  }

  // What a task's row says about it. The pills are what needs you, in this order, at most two on the row:
  // Urgent, overdue, slipped, and a run that is on it. The rest goes in the open details.
  function taskPills(task) {
    var open = task.status === "open";
    var out = [];
    if (!open) return out;
    if (task.urgent) out.push(pill("Urgent", "now", "pill-urgent"));
    if (task.due_on && daysFrom(task.due_on) < 0) out.push(pill(duePill(task.due_on).text, "now", "pill-late"));
    var risk = planRiskPill(task);
    if (risk) out.push(risk);
    if (task.slips >= 2) out.push(pill("slipped " + task.slips + "x", "soon", "pill-slip"));
    var live = activeRunOf(task.id);
    if (live) out.push(pill(live.status === "needs_you" ? "Needs you" : "Working", live.status === "needs_you" ? "now" : "", "run-st-" + live.status));
    return out;
  }

  // The quiet line under the title: the project (a button that shows its tasks, in Tasks), how it repeats, its steps, and the
  // first line of its background.
  // The project of a task as a chip with its organisation's dot; in Tasks and Today it shows that project's tasks.
  function projectChip(task, where) {
    var name = projectName(task);
    if (!name) return null;
    var chip;
    if (where === "tasks" || where === "today") {
      chip = button(name, "project-chip org-" + task.space, function (event) {
        event.stopPropagation();
        state.project = task.project_id;
        if (where === "today") showView("tasks"); else render();
      });
      chip.title = "Show the tasks of this project";
    } else {
      chip = el("span", "project-chip org-" + task.space, name);
    }
    chip.insertBefore(orgDot(task.space), chip.firstChild);
    return chip;
  }

  function taskSub(task, where) {
    var parts = [];
    // v77: the task's number leads the second line, so a task can be named by it.
    if (taskNo(task)) parts.push(el("span", "task-no", taskNo(task)));
    var asked = askedNode(task);
    if (asked) parts.push(asked);
    if (task.status === "open") {
      var planned = planWhenText(task);
      if (planned) parts.push(el("span", "plan-when", planned + " · " + durText(task.est_minutes || 60)));
      else if (task.auto_schedule === false) parts.push(el("span", "plan-when", "not on the calendar"));
    }
    if (task.repeat && REPEAT_PILL[task.repeat]) parts.push(el("span", "repeat-text", "repeats " + REPEAT_PILL[task.repeat]));
    var steps = Array.isArray(task.steps) ? task.steps : [];
    if (steps.length && task.status === "open") parts.push(el("span", "steps-text", steps.filter(function (x) { return x.done; }).length + " of " + steps.length + " steps"));
    return parts;
  }

  // The first line of the background, for the one muted line under the pills.
  function why(task) {
    var lines = String(task.context || "").split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
    return lines.length ? lines[0] : "";
  }

  // The source line ("From: ...") shared by the task dialog and the open task. False when the item is gone.
  function writeSource(node, itemId) {
    node.textContent = "";
    node.hidden = true;
    var from = sourceItemOf(itemId);
    if (!from) return false;
    node.hidden = false;
    var lead = fromNotes(from) ? (from.kind === "promise" ? "From your promise in a meeting: " : from.kind === "decision" ? "From a decision in a meeting: " : "From a meeting: ")
      : from.lane === "commitment" ? "From your promise: " : "From: ";
    node.appendChild(document.createTextNode(lead + from.title + " "));
    sourceLinks(from).forEach(function (link) {
      node.appendChild(linkTo(link.href, link.label + " ↗", "chip"));
      node.appendChild(document.createTextNode(" "));
    });
    return true;
  }

  // One line of related work: another task, a suggestion or an inbox item.
  function relatedRow(r, inDialog) {
    var row = el("div", "td-link");
    var kind = r.kind === "task" ? "Task" : r.lane === "commitment" ? "Suggested" : "Inbox";
    row.appendChild(el("span", "kind", kind));
    var target = r.kind === "task"
      ? state.tasks.filter(function (t) { return t.id === r.id && t.status === "open"; })[0]
      : state.items.filter(function (i) { return i.id === r.id && (i.status === "open" || i.status === "snoozed"); })[0];
    if (!target) {
      row.appendChild(el("span", "closed-ref", r.title + " (closed)"));
    } else if (r.kind === "task") {
      row.appendChild(button(r.title, "ref", function () { if (inDialog) openTask(target); else goToTask(target); }));
    } else {
      row.appendChild(button(r.title, "ref", function () {
        if (inDialog) $("task-dialog").close();
        goToItem(target);
      }));
    }
    return row;
  }

  function label(text) {
    return el("p", "owed-head", text);
  }

  // The steps of an opened task, in a fold that is closed until you open it. The line says how far along they are, so
  // it reads without opening. Whether it is open is kept for the page session, so a tick or a new step does not close it.
  function stepsFold(task, steps, canAdd) {
    var done = steps.filter(function (x) { return x && x.done; }).length;
    var fold = el("details", "message steps-fold");
    fold.setAttribute("data-steps", task.id);
    fold.appendChild(el("summary", null, steps.length ? "Steps · " + done + " of " + steps.length + " done" : "Steps · none yet"));
    var inner = foldIn(fold);
    steps.forEach(function (step, i) {
      var line = el("label", "tstep" + (step.done ? " is-done" : ""));
      var tick = document.createElement("input");
      tick.type = "checkbox";
      tick.checked = !!step.done;
      tick.addEventListener("change", function () {
        var next = steps.map(function (x, j) { return { text: String(x.text || ""), done: j === i ? tick.checked : !!x.done }; });
        saveTask(task.id, { steps: next });
      });
      line.appendChild(tick);
      line.appendChild(el("span", null, step.text));
      inner.appendChild(line);
    });
    if (canAdd) {
      var add = el("div", "td-row td-addlink");
      var field = document.createElement("input");
      field.type = "text";
      field.maxLength = 200;
      field.placeholder = "Add a step";
      field.setAttribute("aria-label", "New step");
      var put = function () {
        var text = field.value.trim();
        if (!text) return;
        state.openSteps[task.id] = true;
        saveTask(task.id, { steps: steps.map(function (x) { return { text: String(x.text || ""), done: !!x.done }; }).concat([{ text: text, done: false }]) });
      };
      field.addEventListener("keydown", function (event) {
        if (event.key === "Enter") { event.preventDefault(); put(); }
      });
      add.appendChild(field);
      add.appendChild(button("Add step", "btn", put));
      inner.appendChild(add);
    }
    fold.open = !!state.openSteps[task.id];
    fold.addEventListener("toggle", function () {
      if (fold.open) state.openSteps[task.id] = true; else delete state.openSteps[task.id];
    });
    return fold;
  }

  // What you see when you open a task in the list: everything it holds, read-only.
  function taskDetails(task, row, where, extra) {
    if (isCard(where)) return taskCard(task, row, where, extra);
    var open = task.status === "open";
    var lay = false;
    var box = el("div", "fold-body task-open");
    var any = false;
    var tags = el("p", "fine task-tags");
    tags.appendChild(el("span", null, spaceLabel(task.space)));
    (extra || []).forEach(function (x) { tags.appendChild(document.createTextNode(" · ")); tags.appendChild(x); });
    box.appendChild(tags);
    var late = lateNote(task);
    if (late) box.appendChild(el("p", "trow-late", late));
    if (task.context) {
      any = true;
      if (lay) {
        var ctx = sect("Summary");
        ctx.appendChild(linkedText("gist pre", task.context));
        box.appendChild(ctx);
      } else box.appendChild(linkedText("gist pre", task.context));
    }
    // Where the task came from, right under its background: the message it was made from, in a fold, with its link.
    var sourced = taskSourceNodes(task);
    if (sourced.length) {
      any = true;
      if (lay) {
        var from = sect(null, "sect-fold");
        sourced.forEach(function (n) { from.appendChild(n); });
        box.appendChild(from);
      } else sourced.forEach(function (n) { box.appendChild(n); });
    }
    var steps = Array.isArray(task.steps) ? task.steps : [];
    if (steps.length) any = true;
    if (steps.length || open) {
      var stepsNode = stepsFold(task, steps, open);
      if (lay) { var stepsBox = sect(null, "sect-fold"); stepsBox.appendChild(stepsNode); box.appendChild(stepsBox); }
      else box.appendChild(stepsNode);
    }
    if (task.notes) {
      any = true;
      if (lay) {
        var notesBox = sect("Notes");
        notesBox.appendChild(linkedText("gist pre", task.notes));
        box.appendChild(notesBox);
      } else { box.appendChild(label("Notes")); box.appendChild(linkedText("gist pre", task.notes)); }
    }
    var links = (Array.isArray(task.links) ? task.links : []).map(function (l) {
      var href = l && l.url ? F.safeUrl(l.url) : null;
      return href ? { href: href, label: l.label || F.host(href) } : null;
    }).filter(Boolean);
    if (links.length) {
      any = true;
      var linksBox = lay ? sect("Links") : box;
      if (!lay) box.appendChild(label("Links"));
      var chips = el("p", "plan-links");
      links.forEach(function (l) { chips.appendChild(linkTo(l.href, l.label + " ↗", "chip")); });
      linksBox.appendChild(chips);
      if (lay) box.appendChild(linksBox);
    }
    var related = Array.isArray(task.related) ? task.related : [];
    if (related.length) {
      any = true;
      var relBox = lay ? sect("Related work") : box;
      if (!lay) box.appendChild(label("Related work"));
      related.forEach(function (r) { relBox.appendChild(relatedRow(r, false)); });
      if (lay) box.appendChild(relBox);
    }
    if (!any) box.appendChild(el("p", "empty", "Nothing more written down yet."));

    if (open && !lay && !startShown("task", task.id)) box.appendChild(instructBox("task", task.id, where));
    var actions = el("div", "actions");
    actions.appendChild(button("Edit", "btn", function () { openTask(task); }));
    if (open) {
      actions.appendChild(button("Done", "btn", function () { finishTask(task, row); }));
      var begin = planControl(task, "btn");
      if (begin) actions.appendChild(begin);
      var dropBtn = button("Drop", "btn subtle", function () {
        saveTask(task.id, { status: "dropped", done_at: new Date().toISOString() });
        toast("Task dropped.", function () { saveTask(task.id, { status: "open", done_at: null }); });
      });
      if (!lay) actions.appendChild(dropBtn);
      var urgentBox = el("label", "task-urgent");
      var urgentTick = document.createElement("input");
      urgentTick.type = "checkbox";
      urgentTick.checked = !!task.urgent;
      urgentTick.addEventListener("change", function () { saveTask(task.id, { urgent: urgentTick.checked }); });
      urgentBox.appendChild(urgentTick);
      urgentBox.appendChild(document.createTextNode(" Urgent"));
      actions.appendChild(urgentBox);
      var when = document.createElement("select");
      when.className = "task-when";
      when.setAttribute("aria-label", "Move task");
      HORIZONS.forEach(function (h) {
        var o = el("option", null, "Move to: " + h.label);
        o.value = h.id;
        o.selected = horizonOf(task) === h.id;
        when.appendChild(o);
      });
      when.addEventListener("change", function () { saveTask(task.id, { horizon: when.value }); });
      actions.appendChild(when);
      if (lay) actions.appendChild(dropBtn); // the quiet one goes last
    }
    if (lay) {
      var doBox = sect("What you can do", "sect-do");
      doBox.appendChild(actions);
      box.appendChild(doBox);
      if (open && !startShown("task", task.id)) box.appendChild(instructBox("task", task.id, where));
    } else box.appendChild(actions);
    return box;
  }

  function taskRow(task, where) {
    var isOpen = !!state.openTasks[task.id];
    var open = task.status === "open";
    var r = makeRow("div", "trow full" + (task.status === "done" ? " is-done is-quiet" : "") + (task.urgent && open ? " is-urgent" : ""), task.space);
    var row = r.node;
    row.setAttribute("data-task", task.id);
    if (isFreshTask(task)) row.classList.add("is-new");
    var tick = document.createElement("input");
    tick.type = "checkbox";
    tick.className = "round row-check";
    tick.checked = task.status === "done";
    tick.setAttribute("aria-label", task.status === "done" ? "Reopen task" : "Mark task done");
    tick.addEventListener("change", async function () {
      if (!tick.checked) { saveTask(task.id, { status: "open", done_at: null }); return; }
      finishTask(task, row);
    });
    r.head.insertBefore(tick, r.main);

    var title = button(task.title, "task-title row-title", function () {});
    r.main.appendChild(title);
    rowSub(r, taskSub(task, where));
    var all = taskPills(task);
    all.slice(0, 2).forEach(function (x) { r.state.appendChild(x); });
    var pchip = projectChip(task, where);
    if (pchip) r.date.appendChild(pchip);
    if (open && task.due_on) {
      var due = duePill(task.due_on);
      var n = daysFrom(task.due_on);
      // The date is loud only when nothing else on the row is.
      var tone = !all.length && n === 0 ? " att-soon" : "";
      r.date.appendChild(el("span", "due" + tone, due.text.replace(/^overdue \d+d$/, "due " + shortDate(new Date(task.due_on + "T12:00:00")))));
    }
    if (isOpen) row.appendChild(taskDetails(task, row, where, all.slice(2)));
    if (open && isOpen) {
      var prepared = startPanel("task", task.id, where);
      if (prepared) row.appendChild(prepared);
    }
    // v79: the plan belongs to the opened task; a collapsed task shows only its line.
    if (open && isOpen) {
      var planBox = planPanel(task, where);
      if (planBox) row.appendChild(planBox);
    }

    // Tapping the row opens or closes it in place. Controls inside it do their own thing.
    rowOpens(r, title, isOpen, function (event) {
      if (state.openTasks[task.id]) delete state.openTasks[task.id]; else state.openTasks[task.id] = true;
      var fresh = taskRow(task, where);
      row.replaceWith(fresh);
      if (event.target.classList.contains("task-title")) fresh.querySelector(".task-title").focus({ preventScroll: true });
    });
    return row;
  }

  // Jumps to a task in the list and opens it.
  function goToTask(task) {
    clearSearch();
    state.view = "tasks";
    if (state.filter !== "all" && state.filter !== task.space) {
      state.filter = "all";
      writePref("desk.space", "all");
    }
    state.project = null;
    state.openSections[planSection(task)] = true;
    state.openTasks[task.id] = true;
    render();
    var row = onPage('[data-task="' + task.id + '"]');
    if (!row) return;
    markSpot(function () { return onPage('[data-task="' + task.id + '"]'); });
  }

  // Tasks with a date first, by date; then the rest, newest first.
  // Urgent tasks come first; inside each group the order above holds.
  function urgentFirst(rows) {
    return rows.filter(function (t) { return t.urgent; }).concat(rows.filter(function (t) { return !t.urgent; }));
  }

  function taskOrder(a, b) {
    if (a.due_on && b.due_on) return a.due_on < b.due_on ? -1 : a.due_on > b.due_on ? 1 : 0;
    if (a.due_on !== b.due_on) return a.due_on ? -1 : 1;
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  }

  // One section as a card: a heading with a count and a caret, then its rows.
  function taskSection(id, name, rows, collapsible) {
    var box = el(collapsible ? "details" : "div", "tsec");
    box.setAttribute("data-section", id);
    var head = el(collapsible ? "summary" : "div", "tsec-head");
    head.appendChild(el("span", "tsec-name", name));
    if (rows.some(isFreshTask)) head.appendChild(newDot());
    head.appendChild(el("span", "count", String(rows.length)));
    box.appendChild(head);
    var body = el("div", "tsec-body rows with-check");
    if (!rows.length) body.appendChild(el("p", "empty", "Nothing here"));
    rows.forEach(function (t) { body.appendChild(taskRow(t, "tasks")); });
    box.appendChild(body);
    if (collapsible) {
      box.open = needles.length ? true : !!state.openSections[id];
      head.addEventListener("click", function () { state.openSections[id] = !box.open; });
    }
    return box;
  }

  // True when the task is in this project or in one of its topics.
  function inProject(t, id) {
    if (sameId(t.project_id, id)) return true;
    var own = projectById(t.project_id);
    return !!own && sameId(own.parent_id, id);
  }

  // Draws the Tasks list; returns how many rows it shows.
  function renderTasks() {
    var list = $("list-tasks");
    list.textContent = "";
    var inSpace = state.tasks.filter(function (t) { return state.filter === "all" || t.space === state.filter; });
    var openInSpace = inSpace.filter(function (t) { return t.status === "open"; });
    if (state.project && !state.projects.some(function (p) { return sameId(p.id, state.project) && (state.filter === "all" || p.space === state.filter); })) {
      state.project = null;
    }
    var mine = inSpace.filter(function (t) { return !state.project || inProject(t, state.project); });
    $("n-tasks").textContent = mine.filter(function (t) { return t.status === "open"; }).length || "";
    var shown = needles.length ? mine.filter(function (t) { return hit(taskParts(t)); }) : mine;
    var open = shown.filter(function (t) { return t.status === "open"; });

    // List or by day, then one chip per project with open tasks.
    var tools = $("task-tools");
    tools.textContent = "";
    [{ id: "list", label: "List" }, { id: "days", label: "By day" }].forEach(function (m) {
      var b = button(m.label, "filter" + (state.taskMode === m.id ? " on" : ""), function () {
        state.taskMode = m.id;
        writePref("desk.task-mode", m.id);
        render();
      });
      b.setAttribute("aria-pressed", state.taskMode === m.id ? "true" : "false");
      tools.appendChild(b);
    });
    tools.appendChild(el("span", "gap"));
    // v46: the projects are one list to pick from, not a row of buttons.
    var pick = document.createElement("select");
    pick.className = "project-pick" + (state.project ? " on" : "");
    pick.setAttribute("aria-label", "Show the tasks of one project");
    var every = el("option", null, "All projects");
    every.value = "";
    pick.appendChild(every);
    state.projects.forEach(function (p) {
      if (state.filter !== "all" && p.space !== state.filter) return;
      var n = openInSpace.filter(function (t) { return inProject(t, p.id); }).length;
      if (!n && !sameId(state.project, p.id)) return;
      var o = el("option", null, projectLabel(p) + " (" + n + ")");
      o.value = String(p.id);
      o.selected = sameId(state.project, p.id);
      pick.appendChild(o);
    });
    pick.addEventListener("change", function () {
      state.project = pick.value ? Number(pick.value) : null;
      render();
    });
    tools.appendChild(pick);

    var group = function (id, name, rows) {
      if (!rows.length) return;
      list.appendChild(taskSection(id, name, rows, false));
    };
    if (state.taskMode === "days") {
      var today = localDay();
      var byCreated = function (a, b) { return a.created_at < b.created_at ? -1 : 1; };
      group("overdue", "Overdue", urgentFirst(open.filter(function (t) { return t.due_on && t.due_on < today; }).sort(function (a, b) { return a.due_on < b.due_on ? -1 : 1; })));
      var days = {};
      open.forEach(function (t) { if (t.due_on && t.due_on >= today) (days[t.due_on] = days[t.due_on] || []).push(t); });
      Object.keys(days).sort().forEach(function (day) {
        var d = new Date(day + "T12:00:00");
        var name = d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" });
        group(day, day === today ? "Today · " + name : name, urgentFirst(days[day].sort(byCreated)));
      });
      group("nodate", "No date", urgentFirst(open.filter(function (t) { return !t.due_on; })));
    } else {
      // The sections follow the calendar: where the planner has put each task. They rearrange as the plan does.
      PLAN_SECTIONS.forEach(function (h) {
        var rows = open.filter(function (t) { return planSection(t) === h.id; }).sort(byPlannedTime);
        if (needles.length && !rows.length) return;
        list.appendChild(taskSection(h.id, h.label, rows, true));
      });
    }
    if (!open.length && !needles.length && state.taskMode === "days") list.appendChild(el("p", "empty", state.project ? "No open tasks in this project." : "No open tasks."));

    var done = shown.filter(function (t) { return t.status === "done"; });
    var doneList = $("list-tasks-done");
    doneList.textContent = "";
    done.forEach(function (t) { doneList.appendChild(taskRow(t, "done")); });
    $("n-tasks-done").textContent = done.length ? String(done.length) : "";
    $("box-tasks-done").hidden = !done.length;
    return open.length + done.length;
  }

  // Ticking a task off: stamp the row, fold it away, then say so (with Undo unless it repeats,
  // because a repeating task has already produced its next occurrence).
  async function finishTask(task, row) {
    var saving = sb.from("tasks").update({ status: "done", done_at: new Date().toISOString() }).eq("id", task.id);
    await leave(row || onPage('[data-task="' + task.id + '"]'), "✓ Done", "ok");
    task.status = "done";
    task.done_at = new Date().toISOString();
    render();
    var res = await saving;
    if (res.error) notice("That did not save: " + res.error.message);
    else if (task.repeat) toast("Task done. The next one has been added.", null);
    else toast("Task done.", function () { saveTask(task.id, { status: "open", done_at: null }); });
    await load();
  }

  async function saveTask(id, changes) {
    var task = state.tasks.filter(function (t) { return t.id === id; })[0];
    if (task) {
      Object.keys(changes).forEach(function (k) { task[k] = changes[k]; });
      render();
    }
    var res = await sb.from("tasks").update(changes).eq("id", id);
    if (res.error) notice("That did not save: " + res.error.message);
    await load();
  }

  // Finds the project by name in that organisation, or creates it.
  async function projectId(space, name) {
    var wanted = String(name || "").trim();
    if (!wanted) return null;
    for (var i = 0; i < state.projects.length; i++) {
      var p = state.projects[i];
      if (p.space === space && isTopLevel(p) && p.name.toLowerCase() === wanted.toLowerCase()) return p.id;
    }
    var made = await sb.from("projects").insert({ space: space, name: wanted, kind: "project", parent_id: null }).select("id").single();
    if (made.error) throw new Error(made.error.message);
    return made.data.id;
  }

  // Asks Claude to work out what a task is from one line or from an item. Suggests only.
  async function suggest(body) {
    try {
      var res = await sb.functions.invoke("task-suggest", { body: body });
      if (res.error || !res.data || !res.data.ok) return null;
      return res.data.suggestion;
    } catch (_) {
      return null;
    }
  }

  // ----- The task you can open -----

  var draft = null; // the task shown in the dialog; id is null until it is saved

  // The project picker: this organisation's projects with their topics indented beneath, "No project", and "New project…".
  // A task can be saved without a project (it lands in Unsorted). A suggested name that does not exist yet arrives
  // selected as a new project.
  function fillProjectChoices(space, chosen, chosenId) {
    var pick = $("td-project");
    var fresh = $("td-project-new");
    pick.textContent = "";
    var none = el("option", null, "No project");
    none.value = "";
    pick.appendChild(none);
    addProjectOptions(pick, space);
    var wanted = "";
    var byId = chosenId !== null && chosenId !== undefined ? projectById(chosenId) : null;
    if (byId && byId.space === space) {
      wanted = String(byId.id);
    } else if (chosen) {
      var low = String(chosen).toLowerCase();
      var found = state.projects.filter(function (p) { return p.space === space && isTopLevel(p) && p.name.toLowerCase() === low; })[0] ||
        state.projects.filter(function (p) { return p.space === space && (p.name.toLowerCase() === low || projectLabel(p).toLowerCase() === low); })[0];
      if (found) wanted = String(found.id);
    }
    var newOpt = el("option", null, "New project…");
    newOpt.value = "__new__";
    pick.appendChild(newOpt);
    var isNew = !wanted && !!chosen;
    pick.value = isNew ? "__new__" : wanted;
    fresh.value = isNew ? chosen : "";
    fresh.hidden = !isNew;
  }

  // The project the form stands on: an id, or the name of a project to create, or nothing.
  async function chosenProjectId(space) {
    var v = $("td-project").value;
    if (v === "__new__") return await projectId(space, $("td-project-new").value);
    var p = v ? projectById(v) : null;
    return p ? p.id : null;
  }

  function drawLinks() {
    var box = $("td-links");
    box.textContent = "";
    draft.links.forEach(function (link, i) {
      var row = el("div", "td-link");
      row.appendChild(linkTo(link.url, (link.label || F.host(link.url)) + " ↗", "chip"));
      row.appendChild(button("Remove", "quiet", function () { draft.links.splice(i, 1); drawLinks(); }));
      box.appendChild(row);
    });
    if (!draft.links.length) box.appendChild(el("p", "empty", "No links yet."));
  }

  function drawSteps() {
    var box = $("td-steps");
    box.textContent = "";
    draft.steps.forEach(function (step, i) {
      var row = el("label", "td-step" + (step.done ? " is-done" : ""));
      var tick = document.createElement("input");
      tick.type = "checkbox";
      tick.checked = !!step.done;
      tick.addEventListener("change", function () {
        step.done = tick.checked;
        row.className = "td-step" + (step.done ? " is-done" : "");
        // On a saved task a tick is kept straight away; on a new one it is saved with the task.
        if (draft.id) sb.from("tasks").update({ steps: draft.steps }).eq("id", draft.id).then(function () { load(); });
      });
      row.appendChild(tick);
      row.appendChild(el("span", null, step.text));
      row.appendChild(button("Remove", "quiet", function (event) { event.preventDefault(); draft.steps.splice(i, 1); drawSteps(); }));
      box.appendChild(row);
    });
    if (!draft.steps.length) box.appendChild(el("p", "empty", "No steps."));
  }

  function addStep() {
    var text = $("td-step-text").value.trim();
    if (!text) return;
    draft.steps.push({ text: text, done: false });
    $("td-step-text").value = "";
    drawSteps();
  }

  // Other open tasks, asks and promises about the same thing. Each opens what it points to.
  function drawRelated() {
    var box = $("td-related");
    box.textContent = "";
    $("td-related-box").hidden = !draft.related.length;
    draft.related.forEach(function (r) { box.appendChild(relatedRow(r, true)); });
  }

  // True when the task has anything filled in that lives under "More".
  function hasMore(task) {
    return !!(task.repeat || task.context || task.notes || task.source_item_id ||
      (task.steps && task.steps.length) || (task.links && task.links.length) || (task.related && task.related.length));
  }

  // "2026-12-10T15:00" in your own time zone, for a date-and-time box.
  function localStamp(d) {
    return localDay(d) + "T" + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  function fillEstChoices(minutes) {
    var pick = $("td-est");
    pick.textContent = "";
    var all = EST_CHOICES.indexOf(minutes) === -1 ? EST_CHOICES.concat([minutes]).sort(function (a, b) { return a - b; }) : EST_CHOICES;
    all.forEach(function (m) {
      var o = el("option", null, durText(m));
      o.value = String(m);
      o.selected = m === minutes;
      pick.appendChild(o);
    });
  }

  function showPinBox() {
    $("td-pin-box").hidden = $("td-sched").value !== "fixed";
  }

  function showDialog(task, hint) {
    draft = task;
    $("td-heading").textContent = task.id ? "Task " + taskNo(task) : "New task";
    $("td-hint").hidden = !hint;
    $("td-hint").textContent = hint || "";
    $("td-title").value = task.title || "";
    $("td-space").value = task.space;
    $("td-horizon").value = task.horizon || "week";
    $("td-urgent").checked = !!task.urgent;
    $("td-due").value = task.due_on || "";
    fillEstChoices(task.est_minutes || 60);
    $("td-hard").checked = !!task.deadline_hard;
    $("td-start-on").value = task.start_on || "";
    $("td-sched").value = task.auto_schedule === false ? (task.pinned_at ? "fixed" : "off") : "auto";
    $("td-pin").value = task.pinned_at ? localStamp(new Date(task.pinned_at)) : "";
    showPinBox();
    var plannedAt = task.id && task.status === "open" ? planWhenText(task) : null;
    $("td-when").hidden = !plannedAt;
    $("td-when").textContent = plannedAt ? "Planned: " + plannedAt + "." : "";
    $("td-repeat").value = task.repeat || "";
    $("td-context").value = task.context || "";
    $("td-notes").value = task.notes || "";
    $("td-link-label").value = "";
    $("td-link-url").value = "";
    $("td-error").hidden = true;
    $("td-step-text").value = "";
    fillProjectChoices(task.space, task.project || "", task.project_id);
    drawLinks();
    drawSteps();
    drawRelated();

    writeSource($("td-source"), task.source_item_id);
    // v77: a typed task matched to a suggestion from your meetings can be set free of it before saving.
    if (!task.id && task.matched && task.source_item_id) {
      $("td-source").appendChild(button("Not this one", "quiet", function () {
        var drop = task.matchLinks || [];
        task.links = task.links.filter(function (l) { return drop.indexOf(l.url) < 0; });
        task.source_item_id = null;
        task.matched = false;
        writeSource($("td-source"), null);
        drawLinks();
        drawPageContext(task);
      }));
    }
    $("td-body").scrollTop = 0;
    $("td-extra").hidden = !task.id || task.status !== "open";
    $("td-asked").value = task.asked_by || "";
    var guess = task.id ? askedParts({ source_item_id: task.source_item_id }) : null;
    $("td-asked").placeholder = guess ? guess.lead + guess.name + (guess.lead ? "" : " (from the message)") : "Nobody in particular";
    $("td-space-box").hidden = !!task.id; // a task stays in its organisation
    draft.hardWas = !!task.id && !!task.deadline_hard ? (task.due_on || null) : undefined;
    draft.hardOk = false;
    drawPageDueChips();
    drawPageContext(task);
    var dialog = $("task-dialog");
    if (!dialog.open) dialog.showModal();
    drawPageStart();
  }

  function openTask(task) {
    showDialog({
      id: task.id, status: task.status, space: task.space, title: task.title, project: "", project_id: task.project_id === undefined ? null : task.project_id,
      horizon: task.horizon, urgent: !!task.urgent, due_on: task.due_on, repeat: task.repeat, context: task.context, notes: task.notes,
      est_minutes: task.est_minutes || 60, deadline_hard: !!task.deadline_hard, start_on: task.start_on || null,
      auto_schedule: task.auto_schedule !== false, pinned_at: task.pinned_at || null,
      links: Array.isArray(task.links) ? task.links.slice() : [], source_item_id: task.source_item_id,
      steps: (Array.isArray(task.steps) ? task.steps : []).map(function (x) { return { text: String(x.text || ""), done: !!x.done }; }),
      related: Array.isArray(task.related) ? task.related.slice() : [],
      asked_by: task.asked_by || "", created_at: task.created_at,
    });
  }

  function blankTask(space, title) {
    return { id: null, status: "open", space: space, title: title || "", project: "", project_id: null, horizon: "week", urgent: false, due_on: null, repeat: null, context: "", notes: "", links: [], steps: [], related: [], source_item_id: null,
      est_minutes: 60, deadline_hard: false, start_on: null, auto_schedule: true, pinned_at: null };
  }

  function withSuggestion(task, s) {
    if (!s) return task;
    task.title = s.title || task.title;
    task.space = s.space || task.space;
    task.project = s.project || "";
    task.project_id = null;
    task.horizon = s.horizon || task.horizon;
    task.due_on = s.due_on || task.due_on;
    task.repeat = s.repeat || null;
    task.context = s.context || "";
    task.steps = (s.steps || []).map(function (text) { return { text: String(text), done: false }; });
    task.related = Array.isArray(s.related) ? s.related : [];
    return task;
  }

  // v77: a task you typed that is the same action as an open suggestion from your meeting notes is made from that
  // suggestion: it keeps the notes' and Granola's context, and the suggestion closes when the task is saved.
  function withMeeting(task, s) {
    var m = s && s.meeting;
    if (!m || task.source_item_id) return task;
    var item = state.items.filter(function (i) { return sameId(i.id, m.item_id); })[0];
    if (!item || item.space !== task.space || !fromNotes(item) || (item.status !== "open" && item.status !== "snoozed")) return task;
    task.source_item_id = item.id;
    task.matched = true;
    task.matchLinks = [];
    sourceLinks(item).forEach(function (link) {
      task.links.push({ label: link.name || link.label, url: link.href });
      task.matchLinks.push(link.href);
    });
    if (!task.due_on && item.due_on) task.due_on = item.due_on;
    return task;
  }

  function typedHint(task, s) {
    if (!s) return "Could not get a suggestion. Fill in what you need, then save.";
    return task.matched ? "Suggested from what you typed. It is the same as a suggestion from your meetings, so it keeps that meeting's notes. Change anything, then save."
      : "Suggested from what you typed. Change anything, then save.";
  }

  // `startSteps` are the steps of a Start; they are added to the ones the suggestion brings.
  async function taskFromItem(item, trigger, startSteps, planNote) {
    var triggerLabel = trigger ? trigger.textContent : "";
    if (trigger) { trigger.disabled = true; trigger.textContent = "Working it out…"; }
    var task = blankTask(item.space, item.title);
    task.source_item_id = item.id;
    task.planNote = planNote ? trimmed(planNote) : ""; // an instruction to carry into the plan once the task is saved
    task.due_on = item.due_on || null;
    task.context = item.summary || "";
    if (fromNotes(item)) {
      // Everything each source says goes into the background, in case no suggestion comes back.
      var extra = sourcesOf(item).filter(function (x) { return x.detail && x.detail !== item.summary; })
        .map(function (x) { return x.label + ": " + x.detail; });
      if (extra.length) task.context = [task.context].concat(extra).filter(Boolean).join("\n");
    }
    sourceLinks(item).forEach(function (link) {
      task.links.push({ label: link.name || link.label, url: link.href });
    });
    var s = await suggest({ item_id: item.id });
    if (s) s.space = item.space;
    var basis = !fromNotes(item) ? "the message" : sourcesOf(item).length > 1 ? "what the notes and Granola say" : "your meeting notes";
    withSuggestion(task, s);
    if (startSteps && startSteps.length) task.steps = mergeSteps(task.steps, startSteps);
    showDialog(task, s ? "Suggested from " + basis + ". Change anything, then save." : "Could not get a suggestion, so this is filled in from the item. Change anything, then save.");
    if (trigger) { trigger.disabled = false; trigger.textContent = triggerLabel; }
  }

  // A suggested task that has become a task leaves the tray (the task keeps its link to it).
  async function closeSuggestion(id) {
    var item = state.items.filter(function (i) { return i.id === id; })[0];
    if (!item || viewFor(item) !== "tasks" || (item.status !== "open" && item.status !== "snoozed")) return;
    item.status = "done";
    item.closed_by = "user";
    item.closed_at = new Date().toISOString();
    item.snooze_until = null;
    var res = await sb.rpc("set_item_state", { p_item: id, p_action: "done", p_until: null });
    if (res.error) notice("The task was saved, but the suggestion did not close: " + res.error.message);
  }

  async function saveDraft() {
    var problem = $("td-error");
    problem.hidden = true;
    var title = $("td-title").value.replace(/\s+/g, " ").trim();
    if (!title) return;
    // A due date that cannot move: changing it takes a second, deliberate Save.
    var dueNow = $("td-due").value || null;
    if (draft.hardWas !== undefined && draft.hardWas && dueNow !== draft.hardWas && !draft.hardOk) {
      draft.hardOk = true;
      problem.textContent = "This due date was marked as one that cannot move (" + dayName(draft.hardWas) + "). Press Save again to change it, or put it back.";
      problem.hidden = false;
      $("td-body").scrollTop = 0;
      return;
    }
    var space = $("td-space").value;
    var planAfter = null; // the new task to plan right after it is saved, with your instruction as the note
    var sched = $("td-sched").value;
    if (sched === "fixed" && (!$("td-pin").value || isNaN(new Date($("td-pin").value).getTime()))) {
      problem.textContent = "Give the fixed time, or choose another way to put it on the calendar.";
      problem.hidden = false;
      return;
    }
    try {
      var row = {
        space: space,
        title: title,
        project_id: await chosenProjectId(space),
        horizon: $("td-horizon").value,
        urgent: $("td-urgent").checked,
        due_on: $("td-due").value || null,
        asked_by: $("td-asked").value.trim() || null,
        est_minutes: Number($("td-est").value) || 60,
        deadline_hard: $("td-hard").checked && !!$("td-due").value,
        start_on: $("td-start-on").value || null,
        auto_schedule: sched === "auto",
        pinned_at: sched === "fixed" ? new Date($("td-pin").value).toISOString() : null,
        repeat: $("td-repeat").value || null,
        context: $("td-context").value.trim() || null,
        notes: $("td-notes").value.trim() || null,
        links: draft.links,
        steps: draft.steps,
        related: draft.related,
      };
      var res;
      if (draft.id) {
        res = await sb.from("tasks").update(row).eq("id", draft.id);
      } else {
        if (draft.source_item_id) row.source_item_id = draft.source_item_id;
        if (draft.keyDateId) {
          res = await sb.from("tasks").insert(row).select("id").single();
          if (!res.error && res.data) await linkKeyTask(draft.keyDateId, res.data.id);
        } else if (draft.planNote) {
          res = await sb.from("tasks").insert(row).select("id").single();
          if (!res.error && res.data) planAfter = { id: res.data.id, note: draft.planNote };
        } else {
          res = await sb.from("tasks").insert(row);
        }
        if (!res.error && draft.source_item_id) await closeSuggestion(draft.source_item_id);
        if (!res.error && draft.fromReview) state.doneSuggestions[draft.fromReview] = true;
      }
      if (res.error) throw new Error(res.error.message);
    } catch (err) {
      problem.textContent = "Not saved: " + (err && err.message ? err.message : "unknown error");
      problem.hidden = false;
      return;
    }
    $("task-dialog").close();
    await load();
    if (planAfter) {
      var made = state.tasks.filter(function (t) { return String(t.id) === String(planAfter.id); })[0];
      if (made) {
        goToTask(made);
        planTask(made.id, null, planAfter.note);
      }
    }
  }

  // A notice that load() wrote is cleared by the next good load; a notice about a failed save stays
  // until something else replaces it, so a reload right after the failure does not wipe it.
  function notice(text, fromLoad) {
    state.noticeFromLoad = !!fromLoad && !!text;
    var n = $("notice");
    n.hidden = !text;
    n.textContent = text || "";
  }

  // ---------- Notes ----------

  var NOTE_LINES = 6; // a note is cut after this many lines until you open it

  function noteDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.getDate() + " " + d.toLocaleDateString([], { month: "short" }) + ", " + clock(d);
  }

  function noteById(id) {
    return state.notes.filter(function (n) { return n.id === id; })[0] || null;
  }

  function projectById(id) {
    if (id === null || id === undefined) return null;
    return state.projects.filter(function (p) { return String(p.id) === String(id); })[0] || null;
  }

  function notesNewest(a, b) {
    return (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0);
  }

  // Fills a plan picker with "No plan" and the plans and projects of one organisation, plans first.
  function planOptions(select, space, chosen) {
    select.textContent = "";
    var none = el("option", null, "No plan");
    none.value = "";
    select.appendChild(none);
    state.projects.filter(function (p) { return p.space === space; }).sort(function (a, b) {
      if (!!a.is_plan !== !!b.is_plan) return a.is_plan ? -1 : 1;
      return String(a.name).toLowerCase() < String(b.name).toLowerCase() ? -1 : 1;
    }).forEach(function (p) {
      var o = el("option", null, projectLabel(p));
      o.value = String(p.id);
      select.appendChild(o);
    });
    var wanted = chosen === null || chosen === undefined ? "" : String(chosen);
    select.value = Array.prototype.some.call(select.options, function (o) { return o.value === wanted; }) ? wanted : "";
  }

  // The id to store for a picker's value (the project's own id, whatever its type).
  function planChoice(select) {
    var p = projectById(select.value);
    return p ? p.id : null;
  }

  // Makes a box taller as you type, up to about six lines.
  function grow(box) {
    box.style.height = "auto";
    var cs = getComputedStyle(box);
    var line = parseFloat(cs.lineHeight);
    if (isNaN(line)) line = parseFloat(cs.fontSize) * 1.45;
    var pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    var edge = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    var most = line * NOTE_LINES + pad + edge;
    var want = box.scrollHeight + edge;
    box.style.height = Math.min(want, most) + "px";
    box.style.overflowY = want > most ? "auto" : "hidden";
  }

  var noteFormFilter = null; // the filter the forms were last set up for
  var notePlanKey = "";

  function fillSpaceChoices(space) {
    if (space.options.length) return;
    [["", "Choose organisation"], ["metaculus", "Metaculus"], ["cea", "CEA"], ["personal", "Personal"]].forEach(function (x) {
      var o = el("option", null, x[1]);
      o.value = x[0];
      space.appendChild(o);
    });
    space.options[0].disabled = true;
  }

  // The writing boxes (Notes and the quick note on Today): organisation preset from the filter, plans of that organisation.
  function syncNoteForm() {
    var space = $("note-space");
    var quick = $("cvnote-space");
    fillSpaceChoices(space);
    fillSpaceChoices(quick);
    if (noteFormFilter !== state.filter) {
      noteFormFilter = state.filter;
      space.value = quick.value = state.filter !== "all" ? state.filter : (state.noteSpace || "");
    }
    space.options[0].hidden = quick.options[0].hidden = state.filter !== "all";
    var plans = $("note-plan");
    var key = space.value + "|" + state.projects.filter(function (p) { return p.space === space.value; })
      .map(function (p) { return p.id + ":" + p.name + ":" + !!p.is_plan; }).join("|");
    if (key !== notePlanKey) {
      notePlanKey = key;
      planOptions(plans, space.value, plans.value);
    }
  }

  // Saves the note in the Notes box, or in the quick note on Today when `quick` is true.
  async function saveNote(quick) {
    var pre = quick ? "cvnote-" : "note-";
    var problem = $(pre + "error");
    problem.hidden = true;
    var box = $(pre + "body");
    var body = box.value.trim();
    if (!body) { box.focus(); return; }
    var space = $(pre + "space").value;
    if (!space) {
      problem.textContent = "Choose an organisation first.";
      problem.hidden = false;
      $(pre + "space").focus();
      return;
    }
    var projectIdValue = quick ? null : planChoice($("note-plan"));
    state.noteSpace = space;
    var stamp = new Date().toISOString();
    // Shown at once; if the save fails you are told and the words go back into the box.
    var temp = { id: "new-" + Date.now(), temp: true, pending: true, space: space, project_id: projectIdValue, body: body, pinned: false, created_at: stamp, updated_at: stamp };
    state.notes.unshift(temp);
    box.value = "";
    grow(box);
    if (!quick) $("note-plan").value = "";
    render();
    var res = await sb.from("notes").insert({ space: space, project_id: projectIdValue, body: body, pinned: false }).select("id, space, project_id, body, pinned, created_at, updated_at").single();
    var at = state.notes.indexOf(temp);
    var failed = null;
    if (res.error || !res.data) {
      if (at >= 0) state.notes.splice(at, 1);
      failed = "That did not save: " + (res.error ? res.error.message : "unknown error");
      if (!box.value) { box.value = body; grow(box); }
    } else if (at >= 0) {
      state.notes[at] = res.data;
    }
    if (quick && !failed) {
      var ok = $("cvnote-ok");
      ok.hidden = false;
      clearTimeout(state.noteOkTimer);
      state.noteOkTimer = setTimeout(function () { ok.hidden = true; }, 4000);
    }
    render();
    await load();
    if (failed) notice(failed); // after the reload, which clears notices
  }

  async function updateNote(id, changes) {
    var n = noteById(id);
    if (n) { Object.keys(changes).forEach(function (k) { n[k] = changes[k]; }); render(); }
    var res = await sb.from("notes").update(changes).eq("id", id);
    await load();
    if (res.error) notice("That did not save: " + res.error.message);
  }

  async function deleteNote(id) {
    state.noteAsk = null;
    delete state.openNotes[id];
    state.notes = state.notes.filter(function (n) { return n.id !== id; });
    render();
    var res = await sb.from("notes").delete().eq("id", id);
    await load();
    if (res.error) notice("That did not save: " + res.error.message);
  }

  // The top line of a note: its project, Pinned and the date, all quiet. The organisation is the bar on its left edge.
  function noteTop(n) {
    var top = el("div", "card-top");
    var plan = projectById(n.project_id);
    if (plan) top.appendChild(el("span", "kind-text", projectLabel(plan)));
    if (n.pinned) top.appendChild(el("span", "pin-flag", "Pinned"));
    top.appendChild(el("span", "meta note-date", noteDate(n.created_at)));
    return top;
  }

  // The card turns into a box for the words and a plan picker, in place.
  function editNote(n) {
    var id = n.id;
    var node = el("article", "tile card note editing");
    node.setAttribute("data-note", id);
    orgMark(node, n.space);
    node.appendChild(noteTop(n));
    var ta = el("textarea", "note-edit");
    ta.value = n.body;
    ta.rows = 3;
    ta.maxLength = 20000;
    ta.setAttribute("aria-label", "Edit note");
    ta.addEventListener("input", function () { grow(ta); });
    node.appendChild(ta);
    var row = el("div", "note-row");
    var pick = document.createElement("select");
    pick.setAttribute("aria-label", "Plan");
    planOptions(pick, n.space, n.project_id);
    row.appendChild(pick);
    var save = function () {
      var body = ta.value.trim();
      if (!body) { ta.focus(); return; }
      var current = noteById(id);
      state.noteEdit = null;
      if (!current) { notice("That note is gone."); render(); return; }
      updateNote(id, { body: body, project_id: planChoice(pick), updated_at: new Date().toISOString() });
    };
    ta.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); save(); }
    });
    row.appendChild(button("Save", "primary", save));
    row.appendChild(button("Cancel", "btn subtle", function () { state.noteEdit = null; render(); }));
    node.appendChild(row);
    state.noteEdit = { id: id, node: node };
    render();
    grow(ta);
    ta.focus();
  }

  function noteIsLong(body) {
    return body.length > 100 || body.split("\n").length > NOTE_LINES;
  }

  function noteCard(n) {
    if (state.noteEdit && state.noteEdit.id === n.id) return state.noteEdit.node; // keeps what you are typing
    var node = el("article", "tile card note" + (n.pinned ? " is-pinned" : ""));
    node.setAttribute("data-note", n.id);
    orgMark(node, n.space);
    node.appendChild(noteTop(n));
    var long = noteIsLong(n.body);
    var open = long && !!state.openNotes[n.id];
    if (open) {
      var full = el("div", "fold-body");
      full.appendChild(el("p", "note-text", n.body));
      node.appendChild(full);
    } else {
      node.appendChild(el("p", "note-text" + (long ? " clamped" : ""), n.body));
    }
    if (long) {
      node.appendChild(button(open ? "Show less" : "Show all", "quiet note-more", function () {
        if (state.openNotes[n.id]) delete state.openNotes[n.id]; else state.openNotes[n.id] = true;
        node.replaceWith(noteCard(n));
        fitNotes();
      }));
    }
    var actions = el("div", "actions");
    if (state.noteAsk === n.id) {
      actions.appendChild(el("span", "note-ask", "Delete this note?"));
      actions.appendChild(button("Delete", "btn danger", function () { deleteNote(n.id); }));
      actions.appendChild(button("Keep", "btn", function () { state.noteAsk = null; render(); }));
    } else {
      var pin = button(n.pinned ? "Unpin" : "Pin", "btn", function () {
        updateNote(n.id, { pinned: !n.pinned, updated_at: new Date().toISOString() });
      });
      var edit = button("Edit", "btn", function () { editNote(n); });
      var del = button("Delete", "btn subtle", function () { state.noteAsk = n.id; render(); });
      if (n.temp) { pin.disabled = true; edit.disabled = true; del.disabled = true; }
      actions.appendChild(pin);
      actions.appendChild(edit);
      actions.appendChild(del);
    }
    node.appendChild(actions);
    return node;
  }

  // "Show all" only where the text really is cut; this needs the notes to be on screen.
  function fitNotes() {
    document.querySelectorAll("#list-notes .note-text.clamped").forEach(function (t) {
      var more = t.parentElement.querySelector(".note-more");
      if (more) more.hidden = t.scrollHeight <= t.clientHeight + 1;
    });
  }

  // Draws the Notes list: pinned first, then the rest, newest first. Returns how many notes it shows.
  function renderNotes() {
    syncNoteForm();
    var list = $("list-notes");
    var active = document.activeElement;
    var keepFocus = state.noteEdit && state.noteEdit.node.contains(active) ? active : null;
    list.textContent = "";
    var shown = state.notes.filter(function (n) {
      if (state.filter !== "all" && n.space !== state.filter) return false;
      var plan = projectById(n.project_id);
      return hit([n.body, plan && plan.name]);
    }).sort(function (a, b) {
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
      return notesNewest(a, b);
    });
    shown.forEach(function (n) { list.appendChild(noteCard(n)); });
    if (!shown.length && !needles.length) list.appendChild(el("p", "empty", "No notes here yet."));
    if (keepFocus) keepFocus.focus({ preventScroll: true });
    return shown.length;
  }

  // ---------- Update sign on the organisations ----------

  var LOOKED_KEY = "desk.looked.";
  var lookedMemory = {}; // organisation -> when you last looked at it; used when the browser will not store it

  function lookedAt(space) {
    var stored = parseInt(readPref(LOOKED_KEY + space, ""), 10);
    var mem = lookedMemory[space] || 0;
    return Math.max(isNaN(stored) ? 0 : stored, mem);
  }

  // Looking at an organisation means it is the chosen one (or All is chosen) while the page is showing.
  function markLooked() {
    if (document.hidden) return;
    var now = Date.now();
    writePref(VISIT_ACTIVE_KEY, String(now));
    SPACES.forEach(function (s) {
      if (s.id === "all" || (state.filter !== "all" && state.filter !== s.id)) return;
      lookedMemory[s.id] = now;
      writePref(LOOKED_KEY + s.id, String(now));
    });
  }

  function stampOf(iso) {
    var t = Date.parse(iso);
    return isNaN(t) ? 0 : t;
  }

  // True when this organisation has something that needs you that is newer than your last look:
  // an open item in "Needs you", a run waiting for you, a run that has finished, or a key date that needs you.
  function hasUpdates(space) {
    var since = lookedAt(space);
    if (!since) return false; // never looked yet: nothing counts as new
    var item = state.items.some(function (i) {
      return i.space === space && i.status === "open" && i.lane === "waiting" && stampOf(i.created_at) > since;
    });
    if (item) return true;
    var run = state.runs.some(function (r) {
      if (r.space !== space) return false;
      var t = r.status === "needs_you" ? stampOf(r.updated_at || r.finished_at)
        : (r.status === "done" || r.status === "failed") ? stampOf(r.finished_at || r.updated_at) : 0;
      return t > since;
    });
    return run || keyDatesNeedYou(space, since);
  }

  // On the first visit nothing is new: every organisation starts as looked at.
  function startLooked() {
    var now = Date.now();
    SPACES.forEach(function (s) {
      if (s.id !== "all" && !lookedAt(s.id)) { lookedMemory[s.id] = now; writePref(LOOKED_KEY + s.id, String(now)); }
    });
  }


  // ---------- New since your last visit ----------
  // A visit starts when the page loads, or when it shows again after 30 minutes or more hidden. The moment you last looked
  // at each organisation is taken then, before looking again overwrites it. It is kept in this browser, so a reload within
  // the visit keeps the same moment. Nothing here touches the database.

  var VISIT_KEY = "desk.visit";
  var VISIT_ACTIVE_KEY = "desk.visit.active";
  var VISIT_GAP = 30 * 60 * 1000;
  var visitSince = {}; // organisation -> when you last looked before this visit; 0 or missing: nothing counts as new
  var hiddenAt = 0;

  function visitSpaces() {
    return SPACES.filter(function (s) { return s.id !== "all"; }).map(function (s) { return s.id; });
  }

  function saveVisit() {
    writePref(VISIT_KEY, JSON.stringify({ since: visitSince }));
  }

  // Must run before markLooked, which overwrites the moments it reads.
  function beginVisit() {
    visitSince = {};
    visitSpaces().forEach(function (id) { visitSince[id] = lookedAt(id); });
    saveVisit();
  }

  function startVisit() {
    var saved = null;
    try { saved = JSON.parse(readPref(VISIT_KEY, "")); } catch (_) { saved = null; }
    var active = parseInt(readPref(VISIT_ACTIVE_KEY, ""), 10);
    if (saved && saved.since && typeof saved.since === "object" && !isNaN(active) && Date.now() - active < VISIT_GAP) {
      visitSince = {};
      visitSpaces().forEach(function (id) { visitSince[id] = Number(saved.since[id]) || 0; });
    } else {
      beginVisit();
    }
  }

  // Ends the comparison for the organisations in the filter: from now on only what comes later is new.
  function markAllSeen() {
    var now = Date.now();
    visitSpaces().forEach(function (id) {
      if (state.filter === "all" || state.filter === id) visitSince[id] = now;
    });
    saveVisit();
    render();
  }

  function newSince(space) { return visitSince[space] || 0; }

  function changeStamp(c) {
    var t = stampOf(c.created_at);
    if (t) return t;
    var d = dayDate(c.changed_on);
    return d ? new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() : 0;
  }

  function isNewChange(c) {
    var since = newSince(c.space);
    return !!since && c.origin !== "you" && changeStamp(c) > since;
  }

  function isNewItem(item) {
    var since = newSince(item.space);
    if (!since || stampOf(item.created_at) <= since) return false;
    var b = bucket(item);
    return b === "waiting" || b === "commit";
  }

  function runStamp(r) {
    return r.status === "needs_you" ? stampOf(r.updated_at || r.finished_at)
      : (r.status === "done" || r.status === "failed") ? stampOf(r.finished_at || r.updated_at) : 0;
  }

  function isNewRun(r) {
    var since = newSince(r.space);
    return !!since && runStamp(r) > since;
  }

  function isNewProject(p) {
    return knownChanges(p).some(isNewChange);
  }

  // v46: the dot. Anything that arrived since your last visit carries the same dot as the organisations do:
  // an inbox item of any kind (needs you, FYI, suggested task) and a task. A section that holds one carries it too.
  function isFreshItem(item) {
    var since = newSince(item.space);
    if (!since || stampOf(item.created_at) <= since) return false;
    var b = bucket(item);
    return b === "waiting" || b === "look" || b === "commit";
  }
  function isFreshTask(task) {
    var since = newSince(task.space);
    return !!since && task.status === "open" && stampOf(task.created_at) > since;
  }
  function newDot() {
    var dot = el("span", "new-dot");
    dot.setAttribute("role", "img");
    dot.setAttribute("aria-label", "new since your last visit");
    return dot;
  }

  // The small quiet marker that goes first in a row's quiet line.
  function newMark() {
    return el("span", "new-mark", "New");
  }

  // What is new in one organisation since the visit began, by kind.
  function newCounts(space) {
    var since = newSince(space);
    var c = { need: 0, sug: 0, runNeed: 0, runDone: 0, changes: 0, keys: 0 };
    if (!since) return c;
    state.items.forEach(function (i) {
      if (i.space !== space || stampOf(i.created_at) <= since) return;
      var b = bucket(i);
      if (b === "waiting") c.need++;
      else if (b === "commit") c.sug++;
    });
    state.runs.forEach(function (r) {
      if (r.space !== space || runStamp(r) <= since) return;
      if (r.status === "needs_you") c.runNeed++; else c.runDone++;
    });
    c.changes = (state.changes || []).filter(function (x) { return x.space === space && projectById(x.project_id) && isNewChange(x); }).length;
    c.keys = keyDatesNeedYouList(space, since).length;
    return c;
  }

  // "yesterday 18:40", "today 09:05", "Mon 18:40" or "12 Nov 18:40".
  function visitWords(ts) {
    var d = new Date(ts);
    var day = localDay(d);
    var words = day === localDay() ? "today" : day === localDay(new Date(Date.now() - DAY)) ? "yesterday"
      : Date.now() - ts < 6 * DAY ? d.toLocaleDateString([], { weekday: "short" }) : shortDate(d);
    return words + " " + clock(d);
  }

  // The counts, each a button that goes to the view that shows them.
  var NEW_KINDS = [
    { key: "need", view: "inbox", text: function (n) { return n + (n === 1 ? " needs you" : " need you"); } },
    { key: "sug", view: "tasks", text: function (n) { return n + (n === 1 ? " suggested task" : " suggested tasks"); } },
    { key: "runNeed", view: "work", text: function (n) { return n + (n === 1 ? " run needs you" : " runs need you"); } },
    { key: "runDone", view: "work", text: function (n) { return n + (n === 1 ? " run finished" : " runs finished"); } },
    { key: "changes", view: "projects", text: function (n) { return n + (n === 1 ? " project update" : " project updates"); } },
    { key: "keys", view: "projects", text: function (n) { return n + (n === 1 ? " reminder needs you" : " reminders need you"); } },
  ];

  function goToNew(space, view) {
    markLooked();
    state.filter = space;
    writePref("desk.space", space);
    showView(view);
  }

  function renderCoverNew() {
    var box = $("cv-new");
    box.textContent = "";
    var lines = [];
    var latest = 0;
    SPACES.forEach(function (s) {
      if (s.id === "all" || (state.filter !== "all" && state.filter !== s.id)) return;
      var c = newCounts(s.id);
      var parts = NEW_KINDS.filter(function (k) { return c[k.key] > 0; });
      if (!parts.length) return;
      lines.push({ space: s, counts: c, parts: parts });
      if (newSince(s.id) > latest) latest = newSince(s.id);
    });
    box.hidden = !lines.length;
    if (!lines.length) return 0;
    var head = el("div", "tsec-head cv-head");
    head.appendChild(el("h2", "tsec-name", "New since your last visit"));
    head.appendChild(el("span", "cv-state meta", "since " + visitWords(latest)));
    head.appendChild(button("Mark all as seen", "quiet cv-link", markAllSeen));
    box.appendChild(head);
    var body = el("div", "tsec-body cv-new-body");
    lines.forEach(function (ln) {
      var row = el("div", "cv-new-line");
      row.setAttribute("data-new", ln.space.id);
      orgMark(row, ln.space.id);
      var name = el("span", "cv-new-name");
      name.appendChild(orgDot(ln.space.id));
      name.appendChild(document.createTextNode(ln.space.label));
      row.appendChild(name);
      var since = newSince(ln.space.id);
      if (Math.abs(since - latest) > 60000) row.appendChild(el("span", "meta cv-new-since", "since " + visitWords(since)));
      var list = el("span", "cv-new-counts");
      ln.parts.forEach(function (k) {
        list.appendChild(button(k.text(ln.counts[k.key]), "btn small", function () { goToNew(ln.space.id, k.view); }));
      });
      row.appendChild(list);
      body.appendChild(row);
    });
    box.appendChild(body);
    return lines.length;
  }

  // ---------- Links ----------

  var LINK_FAIL = "That did not save: ";
  var LINK_COLS = "id, space, label, url, position, section, created_at";
  var SECTION_MAX = 40;

  function linkOrder(a, b) {
    var ids = SPACES.map(function (s) { return s.id; });
    var sa = ids.indexOf(a.space);
    var sb2 = ids.indexOf(b.space);
    if (sa !== sb2) return sa - sb2;
    if ((a.position || 0) !== (b.position || 0)) return (a.position || 0) - (b.position || 0);
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }

  function linksOf(space) {
    return state.links.filter(function (l) { return l.space === space; }).sort(linkOrder);
  }

  // The sections of one organisation, in the order they show: links without a section first, then each section by the
  // lowest position of its links. Each entry: { name, links } with the links in position order. Built from all the links.
  function linkSections(space) {
    var order = [];
    var by = {};
    linksOf(space).forEach(function (l) {
      var name = l.section || "";
      if (!by[name]) { by[name] = { name: name, links: [] }; order.push(by[name]); }
      by[name].links.push(l);
    });
    return order.sort(function (a, b) {
      if (!a.name !== !b.name) return a.name ? 1 : -1;
      return 0; // stable: the first link of each section already came in position order
    });
  }

  // The names of the sections that already exist in an organisation, for the suggestions in the Section box.
  function fillSectionChoices(list, space) {
    list.textContent = "";
    if (!space) return;
    linkSections(space).forEach(function (sec) {
      if (!sec.name) return;
      var o = el("option");
      o.value = sec.name;
      list.appendChild(o);
    });
  }

  // Turns what you typed into a section name: trimmed text, or null when empty.
  function cleanSection(text) {
    var name = String(text || "").trim();
    if (!name) return { section: null };
    if (name.length > SECTION_MAX) return { error: "The section name can have at most " + SECTION_MAX + " characters; yours has " + name.length + "." };
    return { section: name };
  }

  // Turns what you typed into a label and an https address, or says in plain words what is wrong.
  function cleanLink(labelText, urlText) {
    var label = String(labelText || "").trim();
    var url = String(urlText || "").trim();
    if (!label) return { error: "Give the link a name.", field: "label" };
    if (label.length > 60) return { error: "The name can have at most 60 characters; yours has " + label.length + ".", field: "label" };
    if (!url) return { error: "Type the address of the page.", field: "url" };
    var hasScheme = /^[a-z][a-z0-9+.\-]*:\/\//i.test(url) || /^(javascript|data|vbscript|mailto|tel|sms|file|blob|about|ftp):/i.test(url);
    if (!hasScheme) url = "https://" + url;
    if (/\s/.test(url)) return { error: "The address cannot contain spaces.", field: "url" };
    if (!/^https:\/\//i.test(url)) return { error: "Only addresses that start with https:// can be saved.", field: "url" };
    url = "https://" + url.slice(8);
    var parsed = F.safeUrl(url);
    if (!parsed || parsed.indexOf("https:") !== 0 || url.length <= 8) return { error: "That does not look like a web address.", field: "url" };
    if (url.length > 1000) return { error: "The address is too long; it can have at most 1000 characters.", field: "url" };
    return { label: label, url: url };
  }

  var linkFormFilter = null;

  // The Add form: organisation preset from the filter; with All you must choose one.
  function syncLinkForm() {
    var space = $("link-space");
    fillSpaceChoices(space);
    if (linkFormFilter !== state.filter) {
      linkFormFilter = state.filter;
      space.value = state.filter !== "all" ? state.filter : (state.linkSpace || "");
    }
    space.options[0].hidden = state.filter !== "all";
    fillSectionChoices($("link-sections"), space.value);
  }

  function linkProblem(node, text, field) {
    node.textContent = text;
    node.hidden = !text;
    if (text && field) field.focus();
  }

  async function addLink() {
    if (state.linkBusy) return;
    var problem = $("link-error");
    problem.hidden = true;
    var space = $("link-space").value;
    var made = cleanLink($("link-label").value, $("link-url").value);
    if (made.error) { linkProblem(problem, made.error, $(made.field === "label" ? "link-label" : "link-url")); return; }
    if (!space) { linkProblem(problem, "Choose an organisation first.", $("link-space")); return; }
    var kind = cleanSection($("link-section").value);
    if (kind.error) { linkProblem(problem, kind.error, $("link-section")); return; }
    state.linkBusy = true;
    $("link-save").disabled = true;
    var mine = linksOf(space);
    var position = mine.length ? (mine[mine.length - 1].position || 0) + 1 : 0;
    var row = { space: space, label: made.label, url: made.url, position: position };
    if (kind.section) row.section = kind.section;
    var res = await sb.from("quick_links").insert(row).select(LINK_COLS).single();
    state.linkBusy = false;
    $("link-save").disabled = false;
    if (res.error || !res.data) {
      linkProblem(problem, LINK_FAIL + (res.error ? res.error.message : "unknown error"), null);
      return;
    }
    state.linkSpace = space;
    state.links.push(res.data);
    $("link-label").value = "";
    $("link-url").value = "";
    $("link-label").focus();
    render();
    await load();
  }

  async function saveLinkEdit(l, labelBox, urlBox, sectionBox, problem) {
    var made = cleanLink(labelBox.value, urlBox.value);
    if (made.error) { linkProblem(problem, made.error, made.field === "label" ? labelBox : urlBox); return; }
    var kind = cleanSection(sectionBox.value);
    if (kind.error) { linkProblem(problem, kind.error, sectionBox); return; }
    problem.hidden = true;
    var changes = { label: made.label, url: made.url };
    var moved = (l.section || null) !== kind.section;
    if (moved) {
      // Into another section: it goes to the end of that section, and a section it starts goes last.
      changes.section = kind.section;
      var mine = linksOf(l.space);
      var last = mine.length ? mine[mine.length - 1] : null;
      changes.position = last && last !== l ? (last.position || 0) + 1 : (l.position || 0);
    }
    var res = await sb.from("quick_links").update(changes).eq("id", l.id);
    if (res.error) { linkProblem(problem, LINK_FAIL + res.error.message, null); return; }
    l.label = made.label;
    l.url = made.url;
    if (moved) { l.section = kind.section; l.position = changes.position; }
    state.linkEdit = null;
    render();
    await load();
  }

  // Swaps the link with its neighbour in the same section and rewrites the positions of that organisation's links as 0..n-1.
  async function moveLink(l, step) {
    var mine = linksOf(l.space);
    var inSection = mine.filter(function (x) { return (x.section || null) === (l.section || null); });
    var near = inSection[inSection.indexOf(l) + step];
    var at = mine.indexOf(l);
    var to = mine.indexOf(near);
    if (at < 0 || !near || to < 0) return;
    mine[at] = near;
    mine[to] = l;
    var writes = [];
    mine.forEach(function (x, i) {
      if (x.position !== i) { x.position = i; writes.push(sb.from("quick_links").update({ position: i }).eq("id", x.id)); }
    });
    render();
    var results = await Promise.all(writes);
    var bad = results.filter(function (r) { return r && r.error; })[0];
    await load();
    if (bad) notice(LINK_FAIL + bad.error.message);
  }

  async function removeLink(l) {
    state.linkAsk = null;
    state.links = state.links.filter(function (x) { return x !== l; });
    render();
    var res = await sb.from("quick_links").delete().eq("id", l.id);
    await load();
    if (res.error) notice(LINK_FAIL + res.error.message);
  }

  // The tile turns into a small form, in place. The node is kept so that what you type survives redraws.
  function editLink(l) {
    var node = el("div", "tile link-tile editing");
    node.setAttribute("data-link", l.id);
    orgMark(node, l.space);
    var labelBox = el("input", "link-input");
    labelBox.type = "text";
    labelBox.maxLength = 60;
    labelBox.value = l.label;
    labelBox.setAttribute("aria-label", "Name");
    var urlBox = el("input", "link-input");
    urlBox.type = "text";
    urlBox.maxLength = 1000;
    urlBox.value = l.url;
    urlBox.setAttribute("inputmode", "url");
    urlBox.setAttribute("aria-label", "Address");
    var sectionBox = el("input", "link-input");
    sectionBox.type = "text";
    sectionBox.maxLength = SECTION_MAX;
    sectionBox.value = l.section || "";
    sectionBox.placeholder = "Section (optional)";
    sectionBox.setAttribute("aria-label", "Section");
    sectionBox.setAttribute("list", "link-sections-edit");
    var choices = el("datalist");
    choices.id = "link-sections-edit";
    fillSectionChoices(choices, l.space);
    var problem = el("p", "error");
    problem.setAttribute("role", "alert");
    problem.hidden = true;
    var save = function () { saveLinkEdit(l, labelBox, urlBox, sectionBox, problem); };
    [labelBox, urlBox, sectionBox].forEach(function (box) {
      box.addEventListener("keydown", function (event) {
        if (event.key === "Enter") { event.preventDefault(); save(); }
        if (event.key === "Escape") { state.linkEdit = null; render(); }
      });
    });
    node.appendChild(labelBox);
    node.appendChild(urlBox);
    node.appendChild(sectionBox);
    node.appendChild(choices);
    node.appendChild(problem);
    var row = el("div", "actions");
    row.appendChild(button("Save", "primary", save));
    row.appendChild(button("Cancel", "btn subtle", function () { state.linkEdit = null; render(); }));
    node.appendChild(row);
    state.linkEdit = { id: l.id, node: node };
    render();
    labelBox.focus();
  }

  function linkTile(l, index, count) {
    if (state.linkEdit && state.linkEdit.id === l.id) return state.linkEdit.node;
    var href = httpsLink(l.url);
    var label = el("span", "link-label", l.label);
    var where = el("span", "link-host", href ? F.host(href) : "Address cannot be opened");
    if (!state.linksEditing) {
      if (!href) {
        var dead = el("div", "tile link-tile dead");
        dead.setAttribute("data-link", l.id);
        orgMark(dead, l.space);
        dead.appendChild(label);
        dead.appendChild(where);
        return dead;
      }
      var a = linkTo(href, "", "tile link-tile");
      a.setAttribute("data-link", l.id);
      orgMark(a, l.space);
      a.appendChild(label);
      a.appendChild(where);
      return a;
    }
    var node = el("div", "tile link-tile editing");
    node.setAttribute("data-link", l.id);
    orgMark(node, l.space);
    node.appendChild(label);
    node.appendChild(where);
    var actions = el("div", "actions");
    if (state.linkAsk === l.id) {
      actions.appendChild(el("span", "note-ask", "Remove this link?"));
      actions.appendChild(button("Remove", "btn danger", function () { removeLink(l); }));
      actions.appendChild(button("Keep", "btn", function () { state.linkAsk = null; render(); }));
    } else {
      actions.appendChild(button("Edit", "btn", function () { state.linkAsk = null; editLink(l); }));
      var up = button("Move up", "btn", function () { moveLink(l, -1); });
      up.disabled = index === 0;
      var down = button("Move down", "btn", function () { moveLink(l, 1); });
      down.disabled = index === count - 1;
      actions.appendChild(up);
      actions.appendChild(down);
      actions.appendChild(button("Remove", "btn subtle", function () { state.linkAsk = l.id; render(); }));
    }
    node.appendChild(actions);
    return node;
  }

  // Gives every link of a section in one organisation a new section name (an existing name joins the two).
  async function renameSection(space, from, to, problem) {
    var kind = cleanSection(to);
    if (kind.error || !kind.section) { linkProblem(problem, kind.error || "Give the section a name.", null); return; }
    if (kind.section === from) { state.sectionEdit = null; render(); return; }
    problem.hidden = true;
    var res = await sb.from("quick_links").update({ section: kind.section }).eq("space", space).eq("section", from);
    if (res.error) { linkProblem(problem, LINK_FAIL + res.error.message, null); return; }
    state.links.forEach(function (l) { if (l.space === space && l.section === from) l.section = kind.section; });
    state.sectionEdit = null;
    render();
    await load();
  }

  // The heading of a section; in edit mode it has a Rename button that turns it into a small form, in place.
  function sectionHead(space, name) {
    var edit = state.sectionEdit;
    if (edit && edit.space === space && edit.name === name) return edit.node;
    var head = el("div", "link-section");
    head.setAttribute("data-section", space + ":" + name);
    head.appendChild(el("h4", "link-section-name", name));
    if (state.linksEditing) {
      head.appendChild(button("Rename", "btn small subtle", function () { editSection(space, name); }));
    }
    return head;
  }

  function editSection(space, name) {
    var node = el("div", "link-section editing");
    node.setAttribute("data-section", space + ":" + name);
    var box = el("input", "link-input");
    box.type = "text";
    box.maxLength = SECTION_MAX;
    box.value = name;
    box.setAttribute("aria-label", "Section name");
    var problem = el("p", "error");
    problem.setAttribute("role", "alert");
    problem.hidden = true;
    var save = function () { renameSection(space, name, box.value, problem); };
    box.addEventListener("keydown", function (event) {
      if (event.key === "Enter") { event.preventDefault(); save(); }
      if (event.key === "Escape") { state.sectionEdit = null; render(); }
    });
    node.appendChild(box);
    node.appendChild(button("Save", "primary small", save));
    node.appendChild(button("Cancel", "btn small subtle", function () { state.sectionEdit = null; render(); }));
    node.appendChild(problem);
    state.sectionEdit = { space: space, name: name, node: node };
    render();
    box.focus();
  }

  // Draws the Links view: the tiles of the chosen organisation, grouped by organisation under All. Returns how many tiles show.
  function renderLinks() {
    syncLinkForm();
    var list = $("list-links");
    var edit = $("links-edit");
    edit.textContent = state.linksEditing ? "Done" : "Edit or remove links";
    edit.setAttribute("aria-pressed", state.linksEditing ? "true" : "false");
    var active = document.activeElement;
    var keepFocus = (state.linkEdit && state.linkEdit.node.contains(active) ? active : null) || (state.sectionEdit && state.sectionEdit.node.contains(active) ? active : null);
    // A tile (or one of its buttons) you reached with the keyboard stays focused after a redraw.
    var focusId = null, focusText = null;
    var focusTile = !keepFocus && list.contains(active) ? active.closest("[data-link]") : null;
    if (focusTile) { focusId = focusTile.getAttribute("data-link"); focusText = active === focusTile ? null : active.textContent; }
    list.textContent = "";
    var total = 0;
    var spaces = SPACES.filter(function (s) { return s.id !== "all" && (state.filter === "all" || state.filter === s.id); });
    spaces.forEach(function (s) {
      var shown = linksOf(s.id).filter(function (l) { return hit([l.label, F.host(l.url), l.section]); });
      if (!shown.length) return;
      var group = el("div", "link-group");
      if (state.filter === "all") {
        var gname = el("h3", "link-group-name");
        gname.appendChild(orgDot(s.id));
        gname.appendChild(document.createTextNode(s.label));
        group.appendChild(gname);
      }
      linkSections(s.id).forEach(function (sec) {
        var inSec = sec.links.filter(function (l) { return shown.indexOf(l) >= 0; });
        if (!inSec.length) return;
        if (sec.name) group.appendChild(sectionHead(s.id, sec.name));
        var grid = el("div", "link-grid");
        inSec.forEach(function (l) { grid.appendChild(linkTile(l, sec.links.indexOf(l), sec.links.length)); });
        group.appendChild(grid);
      });
      list.appendChild(group);
      total += shown.length;
    });
    if (!total && !needles.length) {
      list.appendChild(el("p", "empty", "Add the pages you open often, and they will be one tap away here."));
    }
    if (keepFocus && keepFocus.isConnected) keepFocus.focus({ preventScroll: true });
    if (focusId !== null) {
      var tiles = list.querySelectorAll("[data-link]");
      for (var i = 0; i < tiles.length; i++) {
        if (tiles[i].getAttribute("data-link") !== focusId) continue;
        var target = focusText === null ? tiles[i] : null;
        var buttons = tiles[i].querySelectorAll("button");
        for (var j = 0; focusText !== null && j < buttons.length; j++) if (buttons[j].textContent === focusText && !buttons[j].disabled) target = buttons[j];
        if (target) target.focus({ preventScroll: true });
      }
    }
    return total;
  }

  // The first lines of a note, for the list inside a plan.
  function firstLines(body) {
    var text = body.split("\n").map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 2).join(" · ");
    return text.length > 160 ? text.slice(0, 160).trim() + "…" : text;
  }

  function showNotesFor(p) {
    state.query = p.name;
    $("search").value = p.name;
    showView("notes");
  }

  // ---------- Key dates ----------
  // Something that has to happen on or by a day and is not a task. The text and the note may have been written by a
  // model from other people's content: they are plain text only, never linked and never HTML.

  var KD_COLS = "id, space, project_id, on_date, hard_limit, text, note, warn_days, status, origin, task_id, created_at, done_at, repeat";
  var KD_DONE_DAYS = 30;  // how far back the page loads reminders that are done
  var KD_AHEAD = 60;      // the Projects list looks this many days ahead
  var KD_FIRST = 5;       // lines shown before "Show all"
  var KD_FAIL = "That did not save: ";
  var KD_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

  // Days are counted on a calendar, from the year, month and day alone, so a time zone or a clock change never moves them.
  function dayNumber(day) {
    var m = KD_DAY.exec(String(day || ""));
    if (!m) return NaN;
    var n = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return new Date(n).getUTCMonth() === Number(m[2]) - 1 ? Math.round(n / DAY) : NaN;
  }

  function todayNumber() {
    var n = new Date();
    return Math.round(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / DAY);
  }

  // Whole days from your today to a day; negative when it has passed.
  function daysTo(day) { return dayNumber(day) - todayNumber(); }

  // A day as a local date at noon (never parsed as UTC midnight).
  function dayDate(day) {
    var m = KD_DAY.exec(String(day || ""));
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : null;
  }

  // "14 Dec", with the year when it is not this year.
  function keyDay(day) {
    var d = dayDate(day);
    if (!d || isNaN(d.getTime())) return "";
    return shortDate(d) + (d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : "");
  }

  // "Mon 14 Dec".
  function keyDate(day) {
    var d = dayDate(day);
    if (!d || isNaN(d.getTime())) return "";
    return d.toLocaleDateString([], { weekday: "short" }) + " " + keyDay(day);
  }

  function keyCount(n) {
    if (n === 0) return "today";
    if (n === 1) return "tomorrow";
    if (n > 1) return "in " + n + " days";
    return (-n) + (n === -1 ? " day late" : " days late");
  }

  // ahead: before the day. warn: the day has come (or passed) and the last day has not. late: the last day (or the day, when there is no last day) has passed.
  function keyTone(k) {
    var t = todayNumber();
    if (t > dayNumber(k.hard_limit || k.on_date)) return "late";
    return t >= dayNumber(k.on_date) ? "warn" : "ahead";
  }

  function warnDays(k) {
    var w = Number(k.warn_days);
    return isNaN(w) ? 7 : w;
  }

  // The warning window has started: it is the day, or fewer than warn_days days before it, or later.
  function keyInWindow(k) { return todayNumber() >= dayNumber(k.on_date) - warnDays(k); }

  function byKeyDate(a, b) {
    var x = dayNumber(a.on_date), y = dayNumber(b.on_date);
    if (x !== y) return x - y;
    var l = dayNumber(a.hard_limit || a.on_date), m = dayNumber(b.hard_limit || b.on_date);
    if (l !== m) return l - m;
    return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
  }

  function keyById(id) {
    return state.keyDates.filter(function (k) { return sameId(k.id, id); })[0] || null;
  }

  // The key dates of a project and its topics.
  function keyDatesOf(p) {
    var ids = familyIds(p);
    return state.keyDates.filter(function (k) { return ids.some(function (id) { return sameId(id, k.project_id); }); });
  }

  // Open and proposed key dates that belong to no project.
  function unsortedKeys() {
    return state.keyDates.filter(function (k) {
      return (k.status === "open" || k.status === "proposed") && (k.project_id === null || k.project_id === undefined) && inFilter(k);
    });
  }

  function openKeys() {
    return state.keyDates.filter(function (k) { return k.status === "open" && inFilter(k) && hit([k.text, k.note]); }).sort(byKeyDate);
  }

  function proposedKeys() {
    return state.keyDates.filter(function (k) { return k.status === "proposed" && inFilter(k) && hit([k.text, k.note]); }).sort(byKeyDate);
  }

  // For the update dot: an open key date that has reached its day, or a proposed one, that was created or came due since you last looked.
  function keyDatesNeedYou(space, since) {
    return keyDatesNeedYouList(space, since).length > 0;
  }

  function keyDatesNeedYouList(space, since) {
    var today = todayNumber();
    return state.keyDates.filter(function (k) {
      if (k.space !== space || (k.status !== "open" && k.status !== "proposed")) return false;
      var day = dayNumber(k.on_date);
      var reached = day <= today;
      if (k.status === "open" && !reached) return false;
      if (k.origin !== "you" && stampOf(k.created_at) > since) return true;
      var d = dayDate(k.on_date);
      return reached && !!d && new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() > since;
    });
  }

  // Changes a key date at once on the page, then in the database; a failed save is told and the page reloads what is stored.
  async function saveKey(id, changes, saved) {
    var k = keyById(id);
    if (k) {
      Object.keys(changes).forEach(function (f) { k[f] = changes[f]; });
      render();
    }
    var res = await sb.from("key_dates").update(changes).eq("id", id);
    if (res.error) notice(KD_FAIL + res.error.message);
    else if (saved) saved();
    await load();
  }

  // The day a repeating reminder comes next: a week, a month or a year after `day` (the end of the month when the
  // next month is shorter).
  function nextRepeatDay(day, repeat) {
    var m = KD_DAY.exec(String(day || ""));
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]) - 1, d = Number(m[3]);
    var next;
    if (repeat === "weekly") next = new Date(Date.UTC(y, mo, d + 7));
    else if (repeat === "monthly" || repeat === "yearly") {
      var ty = repeat === "yearly" ? y + 1 : y + (mo === 11 ? 1 : 0);
      var tm = repeat === "yearly" ? mo : (mo + 1) % 12;
      var last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
      next = new Date(Date.UTC(ty, tm, Math.min(d, last)));
    } else return null;
    return next.toISOString().slice(0, 10);
  }

  // Adds the next reminder of a repeating one. Answers with the new row's id, or null.
  async function addNextKey(k) {
    var on = nextRepeatDay(k.on_date, k.repeat);
    if (!on) return null;
    var gap = k.hard_limit ? dayNumber(k.hard_limit) - dayNumber(k.on_date) : null;
    var row = {
      space: k.space, project_id: k.project_id === undefined ? null : k.project_id, on_date: on,
      hard_limit: gap === null || isNaN(gap) ? null : new Date((dayNumber(on) + gap) * DAY).toISOString().slice(0, 10),
      text: k.text, note: k.note || null, warn_days: warnDays(k), status: "open", origin: "you", repeat: k.repeat,
    };
    var res = await sb.from("key_dates").insert(row).select(KD_COLS).single();
    if (res.error || !res.data) { notice("Marked done, but the next one could not be added: " + (res.error ? res.error.message : "unknown error")); return null; }
    await load();
    return res.data.id;
  }

  function keyDone(k) {
    var added = null;
    saveKey(k.id, { status: "done", done_at: new Date().toISOString() }, function () {
      var next = k.repeat ? nextRepeatDay(k.on_date, k.repeat) : null;
      toast(next ? "Marked done. Next: " + keyDate(next) + "." : "Marked done.", async function () {
        if (added !== null) { await sb.from("key_dates").delete().eq("id", added); }
        saveKey(k.id, { status: "open", done_at: null });
      });
      if (k.repeat) addNextKey(k).then(function (id) { added = id; });
    });
  }

  function keyDismiss(k) {
    saveKey(k.id, { status: "dropped" }, function () {
      toast("Dismissed.", function () { saveKey(k.id, { status: "proposed" }); });
    });
  }

  async function removeKey(k) {
    state.kdAsk = null;
    state.keyDates = state.keyDates.filter(function (x) { return !sameId(x.id, k.id); });
    render();
    var res = await sb.from("key_dates").delete().eq("id", k.id);
    if (res.error) notice("That did not delete: " + res.error.message);
    await load();
  }

  // Opens the task form with the key date filled in. The key date stays open; the task's id is stored on it once the task is saved.
  function taskFromKey(k) {
    var task = blankTask(k.space, k.text);
    task.due_on = k.on_date;
    task.project_id = k.project_id === undefined ? null : k.project_id;
    task.keyDateId = k.id;
    showDialog(task, "Made from a reminder. The reminder stays open.");
  }

  async function linkKeyTask(keyId, taskId) {
    var k = keyById(keyId);
    if (k) k.task_id = taskId;
    var res = await sb.from("key_dates").update({ task_id: taskId }).eq("id", keyId);
    if (res.error) notice("The task was saved, but it could not be linked to the reminder: " + res.error.message);
  }

  function focusKey(id, selector) {
    var node = onPage('[data-keydate="' + id + '"] ' + selector);
    if (node) node.focus({ preventScroll: true });
  }

  // The words under More on Today: the note and the task made from it.
  function keyPanel(k) {
    var panel = el("div", "fold-body kd-panel");
    panel.appendChild(k.note ? el("p", "kd-note", String(k.note)) : el("p", "empty", "There is no note."));
    var row = el("div", "actions");
    if (k.task_id) {
      var task = state.tasks.filter(function (t) { return sameId(t.id, k.task_id); })[0];
      row.appendChild(el("span", "fine", "A task was made from this."));
      if (task && task.status === "open") row.appendChild(button("Open the task", "btn small", function () { goToTask(task); }));
    } else {
      row.appendChild(button("Make this a task", "btn small", function () { taskFromKey(k); }));
    }
    panel.appendChild(row);
    return panel;
  }

  // One key date. where: "cover" (Today), "list" (the Projects tab list) or "page" (a project page); page is the project whose page it is.
  function keyLine(k, where, page) {
    if (where === "page" && state.kdEdit && sameId(state.kdEdit.id, k.id)) return keyForm(state.kdEdit, page, k);
    var open = k.status === "open";
    var tone = open ? keyTone(k) : "plain";
    var r = makeRow("div", "kd-line full kd-" + tone + (open ? "" : " is-quiet"), k.space);
    var line = r.node;
    line.setAttribute("data-keydate", k.id);
    r.main.appendChild(el("p", "kd-text row-title", String(k.text || "")));
    var sub = [];
    var proj = projectById(k.project_id);
    if (proj && where !== "page") {
      sub.push(button(projectLabel(proj), "ref kd-project", function () { goToProject(proj); }));
    } else if (proj && where === "page" && page && !sameId(proj.id, page.id)) {
      sub.push(el("span", "topic-name", proj.name));
    }
    if (k.hard_limit) sub.push(el("span", "kd-last", "last day " + keyDay(k.hard_limit)));
    rowSub(r, sub);
    if (k.status === "proposed") r.state.appendChild(pill("Found by the Desk", "", "kd-found"));
    else if (k.status === "done") r.state.appendChild(stateText("Done", "quiet"));
    else r.state.appendChild(stateText(keyCount(daysTo(k.on_date)), tone === "late" ? "now" : tone === "warn" ? "soon" : "", "kd-count"));
    r.date.appendChild(el("span", "kd-date", keyDate(k.on_date)));

    var actions = el("div", "kd-actions");
    var name = " (" + String(k.text || "").slice(0, 60) + ")";
    if (open) {
      var done = button("Done", "btn small", function () { keyDone(k); });
      done.setAttribute("aria-label", "Done: " + k.text);
      actions.appendChild(done);
    }
    if (open && where === "cover") {
      var isMore = !!state.kdMore[k.id];
      var more = button(isMore ? "Less" : "More", "quiet kd-more", function () {
        state.kdMore[k.id] = !state.kdMore[k.id];
        render();
        focusKey(k.id, ".kd-more");
      });
      more.setAttribute("aria-expanded", isMore ? "true" : "false");
      more.setAttribute("aria-label", (isMore ? "Less" : "More") + " about " + k.text);
      actions.appendChild(more);
    }
    if (where === "page" && open) {
      if (state.kdAsk !== null && sameId(state.kdAsk, k.id)) {
        actions.appendChild(el("span", "note-ask", "Remove this reminder?"));
        actions.appendChild(button("Yes, remove", "btn small danger", function () { removeKey(k); }));
        actions.appendChild(button("Keep", "btn small kd-keep", function () { state.kdAsk = null; render(); focusKey(k.id, ".kd-remove"); }));
      } else {
        var edit = button("Edit", "btn small subtle kd-edit", function () {
          state.kdAsk = null;
          state.kdForm = null;
          state.kdEdit = {
            id: k.id, date: k.on_date, last: k.hard_limit || "", text: String(k.text || ""), note: String(k.note || ""),
            warn: String(warnDays(k)), about: k.project_id === null || k.project_id === undefined ? "" : String(k.project_id), repeat: k.repeat || "", error: "", saving: false,
          };
          render();
          var first = onPage("#ke-date");
          if (first) first.focus();
        });
        edit.setAttribute("aria-label", "Edit" + name);
        actions.appendChild(edit);
        var rm = button("Remove", "btn small subtle kd-remove", function () {
          state.kdAsk = k.id;
          render();
          focusKey(k.id, ".kd-keep");
        });
        rm.setAttribute("aria-label", "Remove" + name);
        actions.appendChild(rm);
      }
    }
    if (where === "page" && k.status === "proposed") {
      var yes = button("Confirm", "btn small", function () { saveKey(k.id, { status: "open" }); });
      yes.setAttribute("aria-label", "Confirm" + name);
      actions.appendChild(yes);
      var no = button("Dismiss", "btn small subtle", function () { keyDismiss(k); });
      no.setAttribute("aria-label", "Dismiss" + name);
      actions.appendChild(no);
    }
    if (where === "page" && k.status === "done") {
      actions.appendChild(button("Reopen", "btn small subtle", function () { saveKey(k.id, { status: "open", done_at: null }); }));
    }
    while (actions.firstChild) r.acts.appendChild(actions.firstChild);
    if (open && where === "cover" && state.kdMore[k.id]) line.appendChild(keyPanel(k));
    return line;
  }

  // ----- Adding and editing -----

  // What is wrong with a form, in a plain sentence; "" when it can be saved.
  function keyProblem(form) {
    if (isNaN(dayNumber(form.date))) return "Choose the date first.";
    if (form.last && isNaN(dayNumber(form.last))) return "Choose a valid last day, or clear it.";
    if (form.last && dayNumber(form.last) < dayNumber(form.date)) return "The last day cannot be earlier than the date.";
    if (!String(form.text || "").trim()) return "Write what has to happen first.";
    if (String(form.text).trim().length > 300) return "Keep what has to happen to 300 characters or fewer.";
    if (String(form.note || "").trim().length > 1000) return "Keep the note to 1,000 characters or fewer.";
    var warn = String(form.warn === undefined || form.warn === null ? "" : form.warn).trim();
    if (!/^\d{1,3}$/.test(warn) || Number(warn) > 90) return "Choose between 0 and 90 days for the warning.";
    return "";
  }

  function keyRow(form) {
    return {
      on_date: form.date,
      hard_limit: form.last || null,
      text: String(form.text).trim(),
      note: String(form.note || "").trim() || null,
      warn_days: Number(String(form.warn).trim()),
      repeat: REPEAT_WORDS[form.repeat] ? form.repeat : null,
    };
  }

  async function addKey() {
    var form = state.kdForm;
    if (!form || form.saving) return;
    form.error = keyProblem(form);
    if (form.error) { render(); focusForm("kd-error"); return; }
    var target = projectById(form.about) || projectById(form.pageId);
    if (!target) return;
    form.saving = true;
    render();
    var row = keyRow(form);
    row.space = target.space;
    row.project_id = target.id;
    row.status = "open";
    row.origin = "you";
    var res = await sb.from("key_dates").insert(row).select(KD_COLS).single();
    if (res.error || !res.data) {
      form.saving = false;
      form.error = "Not saved: " + (res.error ? res.error.message : "unknown error");
      render();
      return;
    }
    state.kdForm = null;
    state.keyDates = state.keyDates.concat([res.data]);
    render();
  }

  async function saveKeyEdit() {
    var form = state.kdEdit;
    if (!form || form.saving) return;
    var k = keyById(form.id);
    if (!k) { state.kdEdit = null; render(); return; }
    form.error = keyProblem(form);
    if (form.error) { render(); focusForm("kd-error"); return; }
    var changes = keyRow(form);
    var target = form.about === "" ? null : projectById(form.about);
    if (form.about !== "" && !target) return;
    changes.project_id = target ? target.id : null;
    if (target) changes.space = target.space;
    state.kdEdit = null;
    await saveKey(k.id, changes);
  }

  function focusForm(cls) {
    var node = onPage(".kd-form ." + cls);
    if (node) node.scrollIntoView({ block: "nearest" });
  }

  // The form for a new key date (k is null) or for editing one. `form` is state.kdForm or state.kdEdit; it keeps what you typed.
  function keyForm(form, page, k) {
    var adding = !k;
    var pre = adding ? "kd-" : "ke-";
    var box = el("form", "change-add kd-form");
    box.noValidate = true;
    box.autocomplete = "off";
    if (!adding) box.setAttribute("data-keydate", k.id);
    var field = function (parent, id, text, control) {
      var wrap = el("div");
      var lab = el("label", null, text);
      lab.setAttribute("for", id);
      control.id = id;
      wrap.appendChild(lab);
      wrap.appendChild(control);
      parent.appendChild(wrap);
      return control;
    };
    box.appendChild(el("p", "kd-form-title", adding ? "New reminder" : "Edit reminder"));
    var text = document.createElement("input");
    text.type = "text";
    text.maxLength = 300;
    text.value = form.text;
    text.addEventListener("input", function () { form.text = text.value; });
    field(box, pre + "text", "Reminder", text);

    var dates = el("div", "td-row");
    var date = document.createElement("input");
    date.type = "date";
    date.value = form.date;
    date.addEventListener("input", function () { form.date = date.value; });
    field(dates, pre + "date", "Date", date);
    var last = document.createElement("input");
    last.type = "date";
    last.value = form.last;
    last.addEventListener("input", function () { form.last = last.value; });
    field(dates, pre + "last", "Last day (optional)", last);
    var rpt = document.createElement("select");
    [["", "Does not repeat"], ["weekly", "Every week"], ["monthly", "Every month"], ["yearly", "Every year"]].forEach(function (x) {
      var o = el("option", null, x[1]);
      o.value = x[0];
      rpt.appendChild(o);
    });
    rpt.value = form.repeat || "";
    rpt.addEventListener("change", function () { form.repeat = rpt.value; });
    field(dates, pre + "repeat", "Repeats", rpt);
    box.appendChild(dates);

    var note = document.createElement("textarea");
    note.rows = 2;
    note.maxLength = 1000;
    note.value = form.note;
    note.addEventListener("input", function () { form.note = note.value; });
    field(box, pre + "note", "Note (optional)", note);

    var more = el("div", "td-row");
    var warn = document.createElement("input");
    warn.type = "number";
    warn.min = "0";
    warn.max = "90";
    warn.step = "1";
    warn.inputMode = "numeric";
    warn.value = form.warn;
    warn.addEventListener("input", function () { form.warn = warn.value; });
    field(more, pre + "warn", "Warn me (days before)", warn);
    var topics = page ? topicsOf(page) : [];
    if (page ? topics.length : k) {
      var about = document.createElement("select");
      if (page) {
        [page].concat(topics).forEach(function (x) {
          var o = el("option", null, x === page ? page.name : "Topic: " + x.name);
          o.value = String(x.id);
          about.appendChild(o);
        });
      } else {
        var none = el("option", null, "No project");
        none.value = "";
        about.appendChild(none);
        addProjectOptions(about, k.space);
      }
      about.value = String(form.about);
      about.addEventListener("change", function () { form.about = about.value; });
      field(more, pre + "about", "Project", about);
    }
    more.classList.add("kd-more-row");
    box.appendChild(more);

    if (form.error) {
      var err = el("p", "error kd-error", form.error);
      err.setAttribute("role", "alert");
      box.appendChild(err);
    }
    var actions = el("div", "actions kd-form-acts");
    var save = el("button", "primary", form.saving ? "Saving…" : "Save");
    save.type = "submit";
    save.disabled = !!form.saving;
    actions.appendChild(save);
    actions.appendChild(button("Cancel", "btn", function () {
      if (adding) state.kdForm = null; else state.kdEdit = null;
      render();
    }));
    box.appendChild(actions);
    box.addEventListener("submit", function (event) {
      event.preventDefault();
      if (adding) addKey(); else saveKeyEdit();
    });
    box.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !form.saving) {
        event.preventDefault();
        if (adding) state.kdForm = null; else state.kdEdit = null;
        render();
      }
    });
    return box;
  }

  // ----- On a project page -----

  // The "Key dates" section of a project page (p), or of the Unsorted card (p is null).
  function keyDatesSection(inside, p) {
    inside.appendChild(label("Reminders"));
    var mine = p ? keyDatesOf(p) : unsortedKeys();
    var open = mine.filter(function (k) { return k.status === "open"; }).sort(byKeyDate);
    var proposed = mine.filter(function (k) { return k.status === "proposed"; }).sort(byKeyDate);
    var done = mine.filter(function (k) { return k.status === "done"; }).sort(function (a, b) {
      return String(b.done_at || "") < String(a.done_at || "") ? -1 : String(b.done_at || "") > String(a.done_at || "") ? 1 : 0;
    });
    var list = el("div", "rows kd-list");
    list.setAttribute("data-keydates", p ? p.id : "unsorted");
    if (!open.length && !proposed.length) list.appendChild(el("p", "empty", "You have no open reminders here."));
    open.forEach(function (k) { list.appendChild(keyLine(k, "page", p)); });
    proposed.forEach(function (k) { list.appendChild(keyLine(k, "page", p)); });
    inside.appendChild(list);
    if (done.length) {
      var id = p ? String(p.id) : "unsorted";
      var fold = el("details", "kd-done");
      fold.appendChild(el("summary", null, "Done (" + done.length + ")"));
      var body = el("div", "rows kd-done-list");
      fold.appendChild(body);
      done.forEach(function (k) { body.appendChild(keyLine(k, "page", p)); });
      fold.open = !!state.kdDone[id];
      fold.addEventListener("toggle", function () { state.kdDone[id] = fold.open; });
      inside.appendChild(fold);
    }
    if (!p) return;
    if (state.kdForm && sameId(state.kdForm.pageId, p.id)) {
      inside.appendChild(keyForm(state.kdForm, p, null));
    } else {
      var row = el("p", "plan-links");
      row.appendChild(button("Add a reminder", "btn small", function () {
        state.kdEdit = null;
        state.kdForm = { pageId: p.id, date: "", last: "", text: "", note: "", warn: "7", about: String(p.id), error: "", saving: false };
        render();
        var first = onPage("#kd-date");
        if (first) first.focus();
      }));
      inside.appendChild(row);
    }
  }

  // The list at the top of the Projects tab: open key dates in the next 60 days (and those already past), across the organisation filter.
  // Returns how many lines match.
  function renderKeyStrip() {
    var box = $("project-keydates");
    box.textContent = "";
    var limit = todayNumber() + KD_AHEAD;
    var rows = openKeys().filter(function (k) { return dayNumber(k.on_date) <= limit; });
    box.hidden = !rows.length && needles.length > 0;
    var late = rows.filter(function (k) { return keyTone(k) === "late"; }).length;
    var due = rows.filter(function (k) { return keyTone(k) === "warn"; }).length;
    var extra = late ? stateText(late + " late", "now", "bar-time") : due ? stateText(due + " due", "soon", "bar-time")
      : rows.length ? el("span", "bar-time meta", "next " + keyDay(rows[0].on_date)) : null;
    var bar = makeBar("keydates", "Reminders in the next " + KD_AHEAD + " days", rows.length, extra, false, "project-keydates");
    box.appendChild(bar.box);
    var body = el("div", "rows kd-rows");
    if (!rows.length) {
      body.appendChild(el("p", "empty", "You have no reminders in the next " + KD_AHEAD + " days."));
    } else {
      var shown = state.kdAll ? rows : rows.slice(0, KD_FIRST);
      shown.forEach(function (k) { body.appendChild(keyLine(k, "list", null)); });
      if (rows.length > KD_FIRST) {
        var more = button(state.kdAll ? "Show fewer" : "Show all " + rows.length, "btn small", function () {
          state.kdAll = !state.kdAll;
          render();
        });
        more.setAttribute("aria-expanded", state.kdAll ? "true" : "false");
        body.appendChild(more);
      }
    }
    bar.body.appendChild(body);
    return rows.length;
  }

  // ----- The Reminders view -----
  // Every open reminder of the organisations you picked, soonest first. The same reminder on several dates (payroll,
  // say) is one line with its next date and how many more there are; a reminder with a repeat adds its next date when
  // you mark it done.

  var REPEAT_WORDS = { weekly: "every week", monthly: "every month", yearly: "every year" };

  // What makes two reminders "the same one on another date": the organisation, the project and the words, without a
  // bracket at the end ("(pay day 12/15/2026)", "(Dec 2026)").
  function seriesName(k) { return String(k.text || "").replace(/\s*\([^)]*\)\s*$/, "").replace(/\s+/g, " ").trim(); }
  function seriesKey(k) { return k.space + "|" + (k.project_id === null || k.project_id === undefined ? "" : k.project_id) + "|" + seriesName(k).toLowerCase(); }

  function reminderSeries(list) {
    var by = {}, order = [];
    list.forEach(function (k) {
      var key = seriesKey(k);
      if (!by[key]) { by[key] = []; order.push(key); }
      by[key].push(k);
    });
    return order.map(function (key) { return { key: key, first: by[key][0], all: by[key] }; });
  }

  function startKeyEdit(k) {
    state.kdAsk = null;
    state.kdForm = null;
    state.kdEdit = {
      id: k.id, date: k.on_date, last: k.hard_limit || "", text: String(k.text || ""), note: String(k.note || ""),
      warn: String(warnDays(k)), about: k.project_id === null || k.project_id === undefined ? "" : String(k.project_id), repeat: k.repeat || "", error: "", saving: false,
    };
    render();
    var first = onPage("#ke-date");
    if (first) first.focus();
  }

  function reminderLine(sr) {
    var k = sr.first;
    if (state.kdEdit && sameId(state.kdEdit.id, k.id)) return keyForm(state.kdEdit, null, k);
    var n = daysTo(k.on_date);
    var line = el("div", "rem-row" + (n < 0 ? " is-late" : n <= 1 ? " is-due" : ""));
    orgMark(line, k.space);
    line.setAttribute("data-reminder", k.id);
    var when = el("div", "rem-when");
    var d = dayDate(k.on_date);
    when.appendChild(el("span", "rem-day", n < 0 ? "Overdue" : n === 0 ? "Today" : n === 1 ? "Tomorrow" : d ? d.toLocaleDateString([], { weekday: "short" }) : ""));
    when.appendChild(el("span", "rem-date", keyDay(k.on_date)));
    line.appendChild(when);
    var main = el("div", "rem-main");
    main.appendChild(el("p", "rem-text", sr.all.length > 1 ? seriesName(k) : String(k.text || "")));
    var sub = el("p", "rem-sub");
    var bits = [];
    if (n < 0) bits.push(keyCount(n));
    if (k.hard_limit) bits.push("last day " + keyDay(k.hard_limit));
    if (bits.length) sub.appendChild(el("span", null, bits.join(" · ")));
    if (k.repeat) sub.appendChild(el("span", "rem-chip", "↻ " + REPEAT_WORDS[k.repeat]));
    if (sr.all.length > 1) {
      var isOpen = !!state.remOpen[sr.key];
      var more = button("↻ " + (sr.all.length - 1) + " more " + (sr.all.length === 2 ? "date" : "dates"), "rem-chip rem-more", function () { state.remOpen[sr.key] = !state.remOpen[sr.key]; render(); });
      more.setAttribute("aria-expanded", isOpen ? "true" : "false");
      sub.appendChild(more);
    }
    var proj = projectById(k.project_id);
    if (proj) sub.appendChild(button(projectLabel(proj), "rem-chip rem-proj", function () { goToProject(proj); }));
    main.appendChild(sub);
    if (k.note) main.appendChild(el("p", "rem-note", String(k.note)));
    if (sr.all.length > 1 && state.remOpen[sr.key]) {
      var days = sr.all.slice(1).map(function (x) { return keyDay(x.on_date) + (dayNumber(x.on_date) - todayNumber() > 300 ? " " + String(x.on_date).slice(0, 4) : ""); });
      main.appendChild(el("p", "rem-dates", "Then: " + days.join(", ") + "."));
    }
    line.appendChild(main);
    var acts = el("div", "rem-acts");
    if (ORGS[k.space]) { var tag = el("span", "org-tag", spaceLabel(k.space)); tag.setAttribute("aria-hidden", "true"); acts.appendChild(tag); }
    if (state.kdAsk !== null && sameId(state.kdAsk, k.id)) {
      acts.appendChild(el("span", "note-ask", "Remove this reminder?"));
      acts.appendChild(button("Yes, remove", "btn small danger", function () { removeKey(k); }));
      acts.appendChild(button("Keep", "btn small", function () { state.kdAsk = null; render(); }));
    } else {
      var task = k.task_id ? state.tasks.filter(function (t) { return sameId(t.id, k.task_id); })[0] : null;
      if (task && task.status === "open") acts.appendChild(button("Open the task", "btn small", function () { goToTask(task); }));
      else if (!k.task_id) acts.appendChild(button("Add to plan", "btn small", function () { taskFromKey(k); }));
      var done = button("Done", "btn small", function () { keyDone(k); });
      done.setAttribute("aria-label", "Done: " + k.text);
      acts.appendChild(done);
      var edit = button("Edit", "quiet", function () { startKeyEdit(k); });
      edit.setAttribute("aria-label", "Edit: " + k.text);
      acts.appendChild(edit);
      var rm = button("Remove", "quiet", function () { state.kdAsk = k.id; render(); });
      rm.setAttribute("aria-label", "Remove: " + k.text);
      acts.appendChild(rm);
    }
    line.appendChild(acts);
    return line;
  }

  function reminderForm() {
    if (!state.remForm) state.remForm = { text: "", date: "", repeat: "", space: state.filter !== "all" ? state.filter : readPref("desk.rem-space", "metaculus"), about: "", error: "", saving: false };
    var f = state.remForm;
    if (state.filter !== "all" && f.space !== state.filter && !f.text) { f.space = state.filter; f.about = ""; }
    var box = el("form", "task-form rem-add");
    box.noValidate = true;
    box.autocomplete = "off";
    var text = document.createElement("input");
    text.type = "text"; text.id = "rem-text"; text.maxLength = 300; text.value = f.text;
    text.placeholder = "Add a reminder, e.g. “renew the car insurance”";
    text.setAttribute("aria-label", "New reminder");
    text.addEventListener("input", function () { f.text = text.value; });
    box.appendChild(text);
    var date = document.createElement("input");
    date.type = "date"; date.id = "rem-date"; date.value = f.date;
    date.setAttribute("aria-label", "Date");
    date.addEventListener("input", function () { f.date = date.value; });
    box.appendChild(date);
    var pick = function (label, value, options, onChange) {
      var sel = document.createElement("select");
      sel.setAttribute("aria-label", label);
      options.forEach(function (x) { var o = el("option", null, x[1]); o.value = x[0]; sel.appendChild(o); });
      sel.value = value;
      sel.addEventListener("change", function () { onChange(sel.value); });
      box.appendChild(sel);
      return sel;
    };
    pick("Repeats", f.repeat, [["", "Does not repeat"], ["weekly", "Every week"], ["monthly", "Every month"], ["yearly", "Every year"]], function (v) { f.repeat = v; });
    pick("Organisation", f.space, Object.keys(ORGS).map(function (sp) { return [sp, spaceLabel(sp)]; }), function (v) { f.space = v; f.about = ""; writePref("desk.rem-space", v); render(); });
    var about = document.createElement("select");
    about.setAttribute("aria-label", "Project");
    var none = el("option", null, "No project"); none.value = ""; about.appendChild(none);
    addProjectOptions(about, f.space);
    about.value = f.about;
    about.addEventListener("change", function () { f.about = about.value; });
    box.appendChild(about);
    var add = el("button", "btn", f.saving ? "Adding…" : "Add");
    add.type = "submit";
    add.disabled = !!f.saving;
    box.appendChild(add);
    if (f.error) { var err = el("p", "error rem-error", f.error); err.setAttribute("role", "alert"); box.appendChild(err); }
    box.addEventListener("submit", function (event) { event.preventDefault(); addReminder(); });
    return box;
  }

  async function addReminder() {
    var f = state.remForm;
    if (!f || f.saving) return;
    f.error = !String(f.text || "").trim() ? "Write what to remind you of first." : isNaN(dayNumber(f.date)) ? "Choose the date." : "";
    if (f.error) { render(); return; }
    var proj = f.about === "" ? null : projectById(f.about);
    f.saving = true;
    render();
    var row = { space: proj ? proj.space : f.space, project_id: proj ? proj.id : null, on_date: f.date, hard_limit: null, text: String(f.text).trim().slice(0, 300), note: null, warn_days: 7, status: "open", origin: "you", repeat: REPEAT_WORDS[f.repeat] ? f.repeat : null };
    var res = await sb.from("key_dates").insert(row).select(KD_COLS).single();
    f.saving = false;
    if (res.error || !res.data) { f.error = "Not saved: " + (res.error ? res.error.message : "unknown error"); render(); return; }
    await load();
    f.text = ""; f.date = ""; f.repeat = ""; f.error = "";
    render();
    toast("Reminder added.", null);
  }

  // The quick-add line is kept between redraws while you are in it, so a live update never takes the cursor away.
  var remFormNode = null;

  function renderReminders() {
    var box = $("rem-body");
    if (!box) return 0;
    var typing = remFormNode && remFormNode.contains(document.activeElement) && !(state.remForm && state.remForm.saving);
    if (!typing) remFormNode = reminderForm();
    box.textContent = "";
    box.appendChild(remFormNode);
    var series = reminderSeries(openKeys());
    var groups = [
      { name: "Due now", rows: series.filter(function (x) { return daysTo(x.first.on_date) <= 1; }) },
      { name: "In the next two weeks", rows: series.filter(function (x) { var n = daysTo(x.first.on_date); return n > 1 && n <= 14; }) },
      { name: "Later", rows: series.filter(function (x) { return daysTo(x.first.on_date) > 14; }) },
    ];
    if (!series.length) box.appendChild(el("p", "empty", needles.length ? "No reminder matches." : "You have no reminders here. Add one above."));
    groups.forEach(function (g) {
      if (!g.rows.length) return;
      var sec = el("section", "rem-group");
      var head = el("div", "rem-head");
      head.appendChild(el("h3", "rem-name", g.name));
      var dates = 0;
      g.rows.forEach(function (x) { dates += x.all.length; });
      head.appendChild(el("span", "count", g.rows.length + (dates > g.rows.length ? " · " + dates + " dates" : "")));
      sec.appendChild(head);
      var list = el("div", "rem-list");
      g.rows.forEach(function (x) { list.appendChild(reminderLine(x)); });
      sec.appendChild(list);
      box.appendChild(sec);
    });
    var waiting = proposedKeys();
    if (waiting.length) {
      var p = el("p", "fine rem-found", waiting.length + (waiting.length === 1 ? " date found by the Desk waits" : " dates found by the Desk wait") + " for you to confirm. ");
      p.appendChild(button("See in Projects", "quiet", function () { showView("projects"); }));
      box.appendChild(p);
    }
    return series.length;
  }

  // The reminders of one day on the Week grid, and those that fall on a day the grid does not show (a weekend): they
  // go to the last day before them that is shown. Overdue ones sit on today.
  function weekReminders(days, today) {
    var out = days.map(function () { return []; });
    var nums = days.map(function (d0) { return dayNumber(Plan.dayKey(d0)); });
    state.keyDates.forEach(function (k) {
      if (k.status !== "open" || !inFilter(k)) return;
      var num = dayNumber(k.on_date);
      var at = -1;
      nums.forEach(function (x, i) { if (x <= num) at = i; });
      if (at < 0) return;
      if (nums[at] !== num) {
        var nextShown = at + 1 < nums.length ? nums[at + 1] : nums[at] + 3;
        if (num >= nextShown) return; // beyond this page
        out[at].push({ k: k, moved: true });
      } else out[at].push({ k: k });
    });
    var ti = days.indexOf(today);
    if (ti >= 0) state.keyDates.forEach(function (k) {
      if (k.status === "open" && inFilter(k) && dayNumber(k.on_date) < nums[0] && daysTo(k.on_date) < 0) out[ti].push({ k: k, late: true });
    });
    return out;
  }

  function weekReminderChip(x) {
    var k = x.k;
    var late = x.late || daysTo(k.on_date) < 0;
    var d = dayDate(k.on_date);
    var lead = x.moved && d ? d.toLocaleDateString([], { weekday: "short" }) + ": " : late ? "Late: " : "";
    var b = button(lead + seriesName(k), "wk-rem" + (late ? " is-late" : ""), function () { showView("reminders"); reveal(onPage('[data-reminder="' + k.id + '"]')); });
    orgMark(b, k.space);
    b.title = String(k.text || "") + (k.hard_limit ? " · last day " + keyDay(k.hard_limit) : "");
    return b;
  }

  // ----- On Today -----

  // A key date is "due" from the day before its day until you mark it done. Those are the bars at the top of Today.
  function keyIsDue(k) { return daysTo(k.on_date) <= 1; }

  // The bars at the top of Today: one per open key date that is due tomorrow, due today or overdue. Returns how many.
  function renderDueBars() {
    var box = $("cv-due");
    var list = openKeys().filter(keyIsDue);
    box.textContent = "";
    box.hidden = !list.length;
    list.forEach(function (k) {
      var n = daysTo(k.on_date);
      var late = n < 0;
      var bar = el("div", "due-bar" + (late ? " is-late" : ""));
      bar.setAttribute("data-due-key", k.id);
      bar.appendChild(el("span", "due-flag", late ? "Overdue" : n === 0 ? "Due today" : "Due tomorrow"));
      if (ORGS[k.space]) {
        var tag = el("span", "org-tag org-" + k.space, spaceLabel(k.space));
        bar.appendChild(tag);
      }
      var main = el("div", "due-main");
      main.appendChild(el("p", "due-text", String(k.text || "")));
      var sub = [keyDate(k.on_date) + (late ? ", " + keyCount(n) : "")];
      if (k.hard_limit) sub.push("last day " + keyDay(k.hard_limit));
      var proj = projectById(k.project_id);
      if (proj) sub.push(projectLabel(proj));
      main.appendChild(el("p", "due-sub", sub.join(" · ")));
      bar.appendChild(main);
      var acts = el("div", "due-acts");
      var task = k.task_id ? state.tasks.filter(function (t) { return sameId(t.id, k.task_id); })[0] : null;
      if (task && task.status === "open") acts.appendChild(button("Open the task", "btn small", function () { goToTask(task); }));
      else if (!k.task_id) acts.appendChild(button("Add to plan", "btn small", function () { taskFromKey(k); }));
      var done = button("Done", "primary small", function () { keyDone(k); });
      done.setAttribute("aria-label", "Done: " + k.text);
      acts.appendChild(done);
      bar.appendChild(acts);
      box.appendChild(bar);
    });
    return list.length;
  }

  // "Coming up" on Today: the open key dates of the next 7 days that are not already a bar, soonest first. Nothing else.
  function renderCoverComing() {
    var rows = openKeys().filter(function (k) { var n = daysTo(k.on_date); return n > 1 && n <= 7; });
    var box = $("cv-coming");
    box.hidden = false;
    var blk = coverBlock("cv-coming", "Coming up", rows.length || "", "Projects", "projects");
    blk.head.insertBefore(el("span", "cv-state", "next 7 days"), blk.head.querySelector(".count"));
    if (!rows.length) blk.body.appendChild(el("p", "empty", "No reminders in the next 7 days."));
    rows.forEach(function (k) {
      var line = el("div", "soon-line");
      orgMark(line, k.space);
      line.setAttribute("data-keydate", k.id);
      var main = el("div", "soon-main");
      main.appendChild(el("p", "soon-text", String(k.text || "")));
      main.appendChild(el("p", "soon-sub", keyDate(k.on_date) + " · " + keyCount(daysTo(k.on_date)) + (k.hard_limit ? " · last day " + keyDay(k.hard_limit) : "")));
      line.appendChild(main);
      var done = button("Done", "btn small", function () { keyDone(k); });
      done.setAttribute("aria-label", "Done: " + k.text);
      line.appendChild(done);
      blk.body.appendChild(line);
    });
    return rows.length;
  }

  // ---------- Today ----------

  var KIND_TAGS = { decision: "Decide", owed: "You owe", heads_up: "Heads-up" };
  var REVIEW_FAIL = "The review did not finish. Try again in a minute.";
  var START_FAIL = "Plan did not finish. Try again in a minute.";

  function inFilter(row) {
    return state.filter === "all" || row.space === state.filter;
  }

  // Empties one card of Today and writes its header: the title, a state, the count and a quiet link to the full view.
  // Returns the parts; the body is a list of rows.
  function coverBlock(id, name, count, linkLabel, view) {
    var box = $(id);
    box.textContent = "";
    box.classList.remove("cv-needs");
    var head = el("div", "tsec-head cv-head");
    head.appendChild(el("h2", "tsec-name", name));
    var st = el("span", "cv-state");
    head.appendChild(st);
    head.appendChild(el("span", "count", count === null || count === undefined ? "" : String(count)));
    if (view) head.appendChild(button(linkLabel, "quiet cv-link", function () { showView(view); }));
    box.appendChild(head);
    var body = el("div", "tsec-body rows");
    box.appendChild(body);
    return { box: box, head: head, state: st, body: body };
  }

  // A card with anything that needs you goes first on Today.
  function coverNeeds(blk, needs) {
    if (needs) blk.box.classList.add("cv-needs");
  }

  // The meetings that are running or still to come within 7 days, soonest first.
  function upcomingMeetings(now) {
    var limit = now + 7 * DAY;
    return shownMeetings().filter(function (m) {
      return !m.all_day && meetingEnd(m).getTime() > now && meetingDate(m).getTime() <= limit;
    }).sort(function (a, b) { return meetingDate(a).getTime() - meetingDate(b).getTime(); });
  }

  // "Today 14:00 - 14:30", "Tomorrow 09:30", "Fri 14 Nov 10:00".
  function whenLabel(m, now) {
    var start = meetingDate(m);
    var end = meetingEnd(m);
    var days = Math.round((dayStart(start) - dayStart(new Date(now))) / DAY);
    if (days <= 0) return "Today " + clock(start) + (end.getTime() > start.getTime() ? " - " + clock(end) : "");
    if (days === 1) return "Tomorrow " + clock(start);
    return start.toLocaleDateString([], { weekday: "short" }) + " " + shortDate(start) + " " + clock(start);
  }

  // v62: the next meeting as one short block: when, its title, Join and Prep brief. A brief you asked for folds below it.
  // v83: what comes next, a task or a call, whichever starts first. Calls are drawn in their organisation's full colour.
  function renderNextUp(now) {
    var list = upcomingMeetings(now).filter(function (x) { return meetingDate(x).getTime() > now; });
    var box = $("cv-next");
    box.textContent = "";
    box.classList.remove("cv-needs");
    box.className = "tsec cv-block next-up";
    var slot = ((state.plan && state.plan.slots) || []).filter(function (x) { return x.start > now && inFilter(x.task); })[0];
    if (slot && (!list.length || slot.start < meetingDate(list[0]).getTime())) {
      renderNextTask(box, slot, now);
      return;
    }
    if (!list.length) {
      box.appendChild(el("p", "empty next-none", "Nothing is planned next, and you have no meetings in the next 7 days."));
      return;
    }
    var m = list[0];
    orgMark(box, m.space);
    box.classList.add("is-call");
    var main = el("div", "next-main");
    var flag = timingFlag(m, now);
    var top = el("p", "next-label");
    top.appendChild(el("span", null, "Next up"));
    if (flag) top.appendChild(flag);
    main.appendChild(top);
    main.appendChild(el("h2", "next-title", m.title || "Meeting"));
    main.appendChild(el("p", "next-when", whenLabel(m, now)));
    box.appendChild(main);
    var actions = el("div", "actions next-acts");
    if (canNote(m) && !meetNoteOf(m) && !state.meetNotes[m.id]) actions.appendChild(addNotesButton(m, false));
    if (canPrep(m)) actions.appendChild(prepButton(m, now, false));
    var join = httpsLink(m.join_url);
    if (join) actions.appendChild(linkTo(join, "Join", "btn join big"));
    box.appendChild(actions);
    if (prepOf(m) || meetNoteOf(m) || state.meetNotes[m.id]) {
      var fold = meetingFold(m);
      if (fold) { fold.classList.add("next-fold"); box.appendChild(fold); }
    }
  }

  // Next up when it is a task: when, the title, how long, and Open.
  function renderNextTask(box, slot, now) {
    var t = slot.task;
    orgMark(box, t.space);
    var main = el("div", "next-main");
    var top = el("p", "next-label");
    top.appendChild(el("span", null, "Next up"));
    var mins = Math.ceil((slot.start - now) / MINUTE);
    if (mins > 0 && mins <= 60) top.appendChild(stateText("In " + mins + " min", "soon", "flag flag-2"));
    main.appendChild(top);
    main.appendChild(el("h2", "next-title", t.title));
    var quiet = [planDayLabel(slot.start) + " " + clock(new Date(slot.start)) + " to " + clock(new Date(slot.end)), "task, " + durText((slot.end - slot.start) / MINUTE)];
    if (slot.parts > 1) quiet.push("part " + slot.part + " of " + slot.parts);
    var name = projectName(t);
    if (name) quiet.push(name);
    main.appendChild(el("p", "next-when", quiet.join(" · ")));
    box.appendChild(main);
    var actions = el("div", "actions next-acts");
    actions.appendChild(button("Open", "btn", function () { goToTask(t); }));
    box.appendChild(actions);
  }

  // Open tasks that are in the Today section, due today or overdue; overdue first, oldest date first.
  function coverTaskList() {
    var today = localDay();
    var open = state.tasks.filter(function (t) {
      return t.status === "open" && inFilter(t) && (t.urgent || horizonOf(t) === "today" || (t.due_on && t.due_on <= today));
    });
    var isLate = function (t) { return !!t.due_on && t.due_on < today; };
    var overdue = open.filter(isLate).sort(function (a, b) {
      return a.due_on < b.due_on ? -1 : a.due_on > b.due_on ? 1 : (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0);
    });
    var rest = open.filter(function (t) { return !isLate(t); }).sort(taskOrder);
    return { all: urgentFirst(overdue.concat(rest)), late: overdue.length, urgent: open.filter(function (t) { return t.urgent; }).length };
  }

  function renderCoverTasks() {
    var found = coverTaskList();
    var blk = coverBlock("cv-tasks", "Tasks today", found.all.length + " open", "All tasks", "tasks");
    blk.body.classList.add("with-check");
    if (found.late) blk.state.appendChild(stateText(found.late + " late", "now", "cv-late"));
    if (found.urgent) blk.state.appendChild(stateText(found.urgent + " urgent", found.late ? "" : "now", "cv-late cv-urgent"));
    coverNeeds(blk, found.late + found.urgent > 0);
    var rows = needles.length ? found.all.filter(function (t) { return hit(taskParts(t)); }) : found.all;
    rows.slice(0, 6).forEach(function (t) { blk.body.appendChild(taskRow(t, "today")); });
    if (!found.all.length && !needles.length) {
      blk.body.appendChild(el("p", "empty", "Nothing is due today and nothing is late."));
    }
    return Math.min(rows.length, 6);
  }

  // Up to 3 open items from key people, newest first; filled up with other items that wait on you.
  function coverInboxList() {
    var live = state.items.filter(function (i) {
      var b = bucket(i);
      return inFilter(i) && (b === "waiting" || b === "look") && hit(itemParts(i));
    });
    var out = live.filter(fromKeyPerson).sort(newest).slice(0, 3);
    if (out.length < 3) {
      live.filter(function (i) { return bucket(i) === "waiting" && !fromKeyPerson(i); }).sort(newest).slice(0, 3 - out.length)
        .forEach(function (i) { out.push(i); });
    }
    return out;
  }

  function renderCoverInbox() {
    var list = coverInboxList();
    var blk = coverBlock("cv-inbox", "Inbox, most important", list.length, "All inbox", "inbox");
    var hot = list.filter(function (i) { return bucket(i) === "waiting" && i.urgency >= 2; }).length;
    coverNeeds(blk, hot > 0);
    list.forEach(function (i) { blk.body.appendChild(card(i, bucket(i), "today")); });
    if (!list.length && !needles.length) blk.body.appendChild(el("p", "empty", "Nothing in your inbox is waiting on you."));
    return list.length;
  }

  function coverFor(space) {
    return state.covers.filter(function (c) { return c.space === space; })[0] || null;
  }

  // Keeps a review that a function just returned until a load has it too.
  function mergeCovers(fetched) {
    var out = fetched.slice();
    Object.keys(state.fresh.covers).forEach(function (space) {
      var f = state.fresh.covers[space];
      var at = out.map(function (c) { return c.space; }).indexOf(space);
      var caughtUp = at >= 0 && (Date.parse(out[at].written_at) || 0) >= (Date.parse(f.row.written_at) || 0);
      if (caughtUp || Date.now() - f.at > 30000) { delete state.fresh.covers[space]; return; }
      if (at >= 0) out[at] = f.row; else out.push(f.row);
    });
    return out;
  }

  // Where a point of the review leads; null when the thing is no longer open or not loaded.
  function pointTarget(ref, text) {
    if (!ref || !ref.kind || ref.id === undefined || ref.id === null) return null;
    var same = function (x) { return String(x.id) === String(ref.id); };
    if (ref.kind === "item") {
      var item = state.items.filter(same)[0];
      var b = item ? bucket(item) : "closed";
      return item && b !== "later" && b !== "closed" ? function () { goToItem(item); } : null;
    }
    if (ref.kind === "task") {
      var task = state.tasks.filter(same)[0];
      return task && task.status === "open" ? function () { goToTask(task); } : null;
    }
    if (ref.kind === "plan" || ref.kind === "project") {
      var plan = state.projects.filter(same)[0];
      return plan ? function () { goToProject(plan, text); } : null;
    }
    if (ref.kind === "key_date") {
      // The project that owns the key date; Projects itself when it belongs to none.
      var key = keyById(ref.id);
      if (!key) return null;
      var owner = projectById(key.project_id);
      return owner ? function () { goToProject(owner, text); } : function () { clearSearch(); showView("projects"); };
    }
    if (ref.kind === "meeting") {
      var meeting = state.meetings.filter(same)[0];
      if (!meeting || meeting.status === "cancelled" || meeting.my_response === "declined") return null;
      var offset = Math.round((dayStart(meetingDate(meeting)) - dayStart(new Date())) / DAY);
      return offset >= 0 && offset <= 7 ? function () { goToMeeting(meeting); } : null;
    }
    return null;
  }

  function renderCoverReview() {
    var blk = coverBlock("cv-review", "How things stand", null, null, null);
    blk.body.className = "tsec-body cv-pad";
    var spaces = state.filter === "all"
      ? ["metaculus", "cea", "personal"].filter(function (sp) { return sp !== "personal" || coverFor(sp); })
      : [state.filter];
    var shown = 0;
    // v46: the card folds. Open on a wide screen, closed on a phone, until you choose; a search always opens it.
    var reviewOpen = needles.length ? true : barOpen("cv-review", wide());
    if (!needles.length) {
      blk.head.appendChild(button(reviewOpen ? "Hide" : "Show", "quiet cv-link", function () { setBar("cv-review", !reviewOpen); render(); }));
      blk.body.hidden = !reviewOpen;
    }
    spaces.forEach(function (space) {
      var row = coverFor(space);
      var points = row && Array.isArray(row.points) ? row.points.filter(function (p) { return p && p.text; }) : [];
      var text = row && row.review ? String(row.review) : "";
      var showText = !needles.length || hit([text]);
      if (needles.length) {
        points = points.filter(function (p) { return hit([p.text, KIND_TAGS[p.kind]]); });
        if (!points.length && !(text && showText)) return;
      }
      var org = el("div", "cv-org");
      org.setAttribute("data-cover", space);
      org.classList.add("org", "org-" + space);
      var top = el("h3", "cv-org-name");
      top.appendChild(orgDot(space));
      top.appendChild(el("span", "tag tag-" + space, spaceLabel(space)));
      org.appendChild(top);
      if (!row) {
        org.appendChild(el("p", "empty", "No review yet"));
      } else {
        if (text && showText) { org.appendChild(el("p", "gist cv-review-text", text)); shown++; }
        if (points.length) {
          var ul = el("ul", "cv-points");
          points.forEach(function (p) {
            var li = el("li", "cv-point");
            li.appendChild(el("span", "pill cv-kind cv-kind-" + (KIND_TAGS[p.kind] ? p.kind : "heads_up"), KIND_TAGS[p.kind] || "Heads-up"));
            var go = pointTarget(p.ref, p.text);
            if (go) li.appendChild(button(String(p.text), "ref cv-ref", go));
            else li.appendChild(el("span", "cv-plain", String(p.text)));
            ul.appendChild(li);
            shown++;
          });
          org.appendChild(ul);
        }
      }
      if (!needles.length) {
        var foot = el("div", "cv-written");
        if (row && row.written_at) foot.appendChild(el("span", null, "Written " + noteDate(row.written_at)));
        var busy = !!state.covering[space];
        var again = button(busy ? "Writing..." : "Refresh", "btn small", function () { refreshCover(space); });
        again.disabled = busy;
        foot.appendChild(again);
        org.appendChild(foot);
      }
      blk.body.appendChild(org);
    });
    if (!needles.length && !reviewOpen && shown) blk.head.querySelector(".count").textContent = shown + " points";
    return shown;
  }

  // Asks Claude to write the review again. Takes up to a minute; the rest of the page stays usable.
  async function refreshCover(space) {
    if (state.covering[space]) return;
    state.covering[space] = true;
    render();
    var ok = false;
    try {
      var res = await sb.functions.invoke("cover-review", { body: { space: space } });
      var c = res && res.data && res.data.cover;
      if (!res.error && res.data && res.data.ok !== false && c && typeof c.review === "string") {
        var row = { space: c.space || space, review: c.review, points: Array.isArray(c.points) ? c.points : [], written_at: c.written_at || new Date().toISOString() };
        state.covers = state.covers.filter(function (x) { return x.space !== row.space; }).concat([row]);
        state.fresh.covers[row.space] = { row: row, at: Date.now() };
        ok = true;
      }
    } catch (_) { /* told below */ }
    delete state.covering[space];
    notice(ok ? "" : REVIEW_FAIL);
    render();
  }

  // ---------- After your calls ----------
  // The call-followup function reads the Granola note and the shared notes of your one-to-one calls and stores PROPOSED
  // tasks and project updates (call_followups). Nothing is created until you click Add. Add makes the task (saveDraft's row
  // shape) or the project update (the "Add an update" box's insert, then project-refresh) and then records the decision with
  // set_followup_proposal. Dismiss only records it. Check now, Try again and Check again only run the function.

  var CALL_COLS = "id, space, meeting_id, status, person, meeting_title, meeting_on, note_url, summary, proposals, attempts, error, ran_at, created_at, updated_at";
  var CALL_DAYS = 7;
  var CALL_FAIL = "The follow-up did not finish. Try again in a minute.";
  var CALL_BASIS = { transcript: "From the transcript", summary: "From the Granola summary", notes: "From your meeting notes" };

  // The proposals of a row as a clean list (the column may arrive as text).
  function callList(value) {
    var list = value;
    if (typeof list === "string") {
      try { list = JSON.parse(list); } catch (_) { list = []; }
    }
    return Array.isArray(list) ? list.filter(function (p) {
      return p && p.id !== undefined && p.id !== null && (p.kind === "task" || p.kind === "update") && typeof p.text === "string" && p.text.trim();
    }) : [];
  }

  // Keeps what you just decided until a load has it too, so a slow save never brings a proposal back.
  function mergeFollowups(rows) {
    rows.forEach(function (f) { f.proposals = callList(f.proposals); });
    Object.keys(state.callLocal).forEach(function (k) {
      var o = state.callLocal[k];
      var f = rows.filter(function (r) { return String(r.id) === o.fid; })[0];
      var p = f ? f.proposals.filter(function (x) { return String(x.id) === o.pid; })[0] : null;
      if (!p || (p.state || "open") === o.state) delete state.callLocal[k];
    });
    return rows;
  }

  function callKey(f, p) { return f.id + ":" + p.id; }

  function callStateOf(f, p) {
    var o = state.callLocal[callKey(f, p)];
    return o ? o.state : (p.state || "open");
  }

  function openProposals(f) {
    return callList(f.proposals).filter(function (p) { return callStateOf(f, p) === "open"; });
  }

  function followupById(id) {
    return state.followups.filter(function (f) { return String(f.id) === String(id); })[0] || null;
  }

  function proposalById(f, id) {
    return callList(f.proposals).filter(function (p) { return String(p.id) === String(id); })[0] || null;
  }

  // Ready with something to review, or still waiting or failed for a call of the last 48 hours.
  function callIsShown(f) {
    if (!inFilter(f)) return false;
    if (f.status === "ready") return openProposals(f).length > 0;
    if (f.status === "waiting" || f.status === "failed") return !!f.meeting_on && daysFrom(f.meeting_on) >= -2;
    return false;
  }

  function callIsOpen(f) {
    if (state.callOpen[f.id] !== undefined) return state.callOpen[f.id];
    return false; // v61: every card starts closed, one line with its count; you open the one you want
  }

  function callFirst(f) {
    return String(f.person || "").trim().split(/\s+/)[0] || "";
  }

  // "Wed 25 Nov"
  function callDay(day) {
    var d = new Date(day + "T12:00:00");
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString([], { weekday: "short" }) + " " + shortDate(d);
  }

  function callSourceLabel(f) {
    var d = new Date(f.meeting_on + "T12:00:00");
    var first = callFirst(f);
    return (first ? "Call with " + first : "Call") + (isNaN(d.getTime()) ? "" : ", " + shortDate(d));
  }

  function callSourceLine(f) {
    var d = new Date(f.meeting_on + "T12:00:00");
    var first = callFirst(f);
    return "From your call" + (first ? " with " + first : "") + (isNaN(d.getTime()) ? "" : " on " + shortDate(d)) + ".";
  }

  // The project a proposal names, when it is loaded and belongs to the same organisation; else the one you chose.
  function callProject(f, p) {
    var named = projectById(p.project_id);
    if (named && named.space === f.space) return named;
    var chosen = projectById(state.callPick[callKey(f, p)]);
    return chosen && chosen.space === f.space ? chosen : null;
  }

  function callParts(f) {
    return [f.person, f.meeting_title, f.summary].concat(callList(f.proposals).map(function (p) { return p.text; }));
  }

  // Shows a problem in the card; when the card is already gone it goes to the page's notice line.
  function callProblem(f, text) {
    state.callErr[f.id] = text;
    if (!callIsShown(f)) notice(text);
  }

  function focusCall(id) {
    var t = onPage('[data-call="' + id + '"] .row-title');
    if (t) t.focus({ preventScroll: true });
  }

  // Records the decision; returns "" when it worked, else the plain reason.
  async function recordProposal(f, p, to, ref) {
    try {
      var res = await sb.rpc("set_followup_proposal", { p_followup: f.id, p_proposal: String(p.id), p_state: to, p_ref: ref === undefined ? null : ref });
      return res && res.error ? String(res.error.message || "unknown error") : "";
    } catch (e) {
      return e && e.message ? String(e.message) : "unknown error";
    }
  }

  // Dismiss: the proposal leaves at once; if it cannot be saved it comes back with the error.
  async function dismissProposal(fid, pid) {
    var f = followupById(fid);
    var p = f ? proposalById(f, pid) : null;
    if (!f || !p) return true;
    var key = callKey(f, p);
    if (state.callProp[key] || callStateOf(f, p) !== "open") return true;
    state.callProp[key] = true;
    state.callLocal[key] = { fid: String(f.id), pid: String(p.id), state: "dismissed", ref: null };
    delete state.callErr[f.id];
    render();
    var why = await recordProposal(f, p, "dismissed", null);
    delete state.callProp[key];
    if (why) {
      delete state.callLocal[key];
      callProblem(f, "Not dismissed: " + why);
      render();
      return false;
    }
    render();
    focusCall(f.id);
    return true;
  }

  // v77: where a task added from a call was discussed. The meeting reader later adds the whole part of the note,
  // and the written notes when they mention it too.
  function callSources(f, p, href) {
    var title = trimmed(f.meeting_title);
    if (!title || !href) return [];
    var entry = { label: "Granola: " + title.slice(0, 80), url: href };
    if (/^\d{4}-\d{2}-\d{2}$/.test(f.meeting_on || "")) entry.meeting_on = f.meeting_on;
    if (trimmed(p.quote)) entry.quote = trimmed(p.quote).slice(0, 300);
    if (trimmed(p.context)) entry.detail = trimmed(p.context).slice(0, 600);
    return [entry];
  }

  // The task row, the same columns saveDraft writes.
  async function insertCallTask(f, p) {
    var proj = callProject(f, p);
    var href = httpsLink(f.note_url);
    var row = {
      space: f.space,
      title: p.text.trim(),
      project_id: proj ? proj.id : null,
      horizon: "week",
      urgent: false,
      due_on: /^\d{4}-\d{2}-\d{2}$/.test(p.due_on || "") ? p.due_on : null,
      repeat: null,
      context: [p.context ? String(p.context).trim() : "", callSourceLine(f)].filter(Boolean).join("\n"),
      notes: null,
      links: href ? [{ label: "Granola note", url: href }] : [],
      steps: [],
      related: [],
      sources: callSources(f, p, href),
    };
    var res;
    try {
      res = await sb.from("tasks").insert(row).select("id").single();
    } catch (e) {
      res = { error: e };
    }
    if (!res || res.error || !res.data) return { why: "Not added: " + (res && res.error && res.error.message ? res.error.message : "unknown error") };
    return { id: res.data.id };
  }

  // The project update, the same insert as the Add an update box, then the rewrite of how things stand.
  async function insertCallUpdate(f, p) {
    var owner = callProject(f, p);
    if (!owner) return { why: "Choose a project for this update first." };
    var text = p.text.trim();
    if (text.length > UPDATE_MAX) text = text.slice(0, UPDATE_MAX - 3) + "...";
    var day = /^\d{4}-\d{2}-\d{2}$/.test(f.meeting_on || "") && f.meeting_on <= localDay() ? f.meeting_on : localDay();
    var row = { project_id: owner.id, space: owner.space, changed_on: day, text: text, origin: "you", source_label: callSourceLabel(f) };
    var href = httpsLink(f.note_url);
    if (href) row.source_url = href;
    var res;
    try {
      res = await sb.from("project_changes").insert(row).select(CHANGE_COLS).single();
    } catch (e) {
      res = { error: e };
    }
    if (!res || res.error || !res.data) return { why: "Not added: " + (res && res.error && res.error.message ? res.error.message : "unknown error") };
    state.changes = (state.changes || []).concat([res.data]).sort(newestChange);
    state.log = {};
    return { id: res.data.id, owner: owner };
  }

  // Add: makes the task or the update, then records it. Returns true when it worked.
  async function addProposal(fid, pid, quiet) {
    var f = followupById(fid);
    var p = f ? proposalById(f, pid) : null;
    if (!f || !p) return true;
    var key = callKey(f, p);
    if (state.callProp[key] || callStateOf(f, p) !== "open") return true;
    var isTask = p.kind === "task";
    if (!isTask && !callProject(f, p)) {
      callProblem(f, "Choose a project for this update first.");
      render();
      return false;
    }
    state.callProp[key] = true;
    delete state.callErr[f.id];
    render();
    var made = isTask ? await insertCallTask(f, p) : await insertCallUpdate(f, p);
    if (made.why) {
      delete state.callProp[key];
      callProblem(f, made.why);
      render();
      return false;
    }
    // From here the task or update exists, so it is never made twice: it stays added on this page even if recording fails.
    state.callLocal[key] = { fid: String(f.id), pid: String(p.id), state: "added", ref: made.id };
    var why = await recordProposal(f, p, "added", made.id);
    if (why) why = await recordProposal(f, p, "added", made.id);
    delete state.callProp[key];
    if (why) callProblem(f, "The " + (isTask ? "task" : "update") + " was added, but this list could not record it: " + why + ". Do not add it again.");
    else if (!quiet) toast(isTask ? "Added to your tasks." : "Added to the project.");
    render();
    if (!made.owner) load();
    else refreshProjects((parentOf(made.owner) || made.owner).id, refreshChain(made.owner), false);
    focusCall(f.id);
    return !why;
  }

  // Add all: every open proposal one after another. An update that still needs a project is left for you.
  async function addAllProposals(fid) {
    var f = followupById(fid);
    if (!f || state.callWork[f.id]) return;
    state.callWork[f.id] = "all";
    delete state.callErr[f.id];
    render();
    var skipped = 0;
    var stopped = false;
    var todo = openProposals(f).map(function (p) { return String(p.id); });
    for (var i = 0; i < todo.length && !stopped; i++) {
      var cur = followupById(fid);
      var p = cur ? proposalById(cur, todo[i]) : null;
      if (!p || callStateOf(cur, p) !== "open") continue;
      if (p.kind === "update" && !callProject(cur, p)) { skipped++; continue; }
      stopped = !(await addProposal(fid, todo[i], true));
    }
    delete state.callWork[fid];
    var after = followupById(fid);
    if (after && !stopped) {
      if (skipped) state.callErr[fid] = skipped + (skipped === 1 ? " update needs" : " updates need") + " a project before it can be added.";
      else if (!callIsShown(after)) toast("Everything was added.");
    }
    render();
    if (after && callIsShown(after)) focusCall(fid);
  }

  async function dismissRest(fid) {
    var f = followupById(fid);
    if (!f || state.callWork[f.id]) return;
    state.callWork[f.id] = "rest";
    delete state.callErr[f.id];
    render();
    var todo = openProposals(f).map(function (p) { return String(p.id); });
    for (var i = 0; i < todo.length; i++) {
      if (!(await dismissProposal(fid, todo[i]))) break;
    }
    delete state.callWork[fid];
    render();
  }

  // Reads one follow-up again (after the function ran) and puts it in place of the one on the page.
  async function reloadFollowup(id) {
    var res;
    try {
      res = await sb.from("call_followups").select(CALL_COLS).eq("id", id);
    } catch (e) {
      res = { error: e };
    }
    var row = res && !res.error && Array.isArray(res.data) ? res.data[0] : null;
    if (!row) { load(); return; } // the row could not be read alone: the full load brings it
    var kept = mergeFollowups([row])[0];
    var found = false;
    state.followups = state.followups.map(function (x) {
      if (String(x.id) !== String(kept.id)) return x;
      found = true;
      return kept;
    });
    if (!found) state.followups.push(kept);
  }

  // Check now, Try again, Check again: runs the function for the call's meeting (up to about 90 seconds), then reloads.
  async function runFollowup(fid) {
    var f = followupById(fid);
    if (!f || state.callWork[f.id]) return;
    state.callWork[f.id] = "run";
    delete state.callErr[f.id];
    delete state.callNote[f.id];
    render();
    var res;
    try {
      res = await sb.functions.invoke("call-followup", { body: { meeting_id: f.meeting_id } });
    } catch (e) {
      res = { error: e };
    }
    var d = res && !res.error ? res.data : null;
    delete state.callWork[fid];
    if (d && d.ok === true) {
      var words = typeof d.note === "string" ? d.note.trim() : "";
      if (words) state.callNote[fid] = words;
      await reloadFollowup(d.followup_id !== undefined && d.followup_id !== null ? d.followup_id : fid);
      var again = followupById(fid);
      if (!again || !callIsShown(again)) toast(words || "Nothing to add from this call.");
      render();
    } else {
      state.callErr[fid] = (await failureWords(res, CALL_FAIL)).words;
      render();
    }
  }

  function callWhyFold(f, p) {
    var quote = p.quote ? String(p.quote).trim() : "";
    var context = p.kind === "task" && p.context ? String(p.context).trim() : "";
    var basis = CALL_BASIS[p.basis] || "";
    if (!quote && !context && !basis) return null;
    var fold = el("details", "message call-why");
    fold.appendChild(el("summary", null, "What it rests on"));
    var inside = foldIn(fold);
    if (quote) inside.appendChild(el("p", "call-quote", "\u201c" + quote + "\u201d"));
    if (basis) inside.appendChild(el("p", "fine call-basis", basis));
    if (context) inside.appendChild(el("p", "call-context", context));
    return fold;
  }

  function proposalRow(f, p, locked) {
    var key = callKey(f, p);
    var busy = !!state.callProp[key] || locked;
    var row = el("div", "call-prop");
    row.setAttribute("data-proposal", String(p.id));
    row.setAttribute("data-kind", p.kind);
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", p.text);
    row.appendChild(el("p", "call-text", p.text));
    var proj = callProject(f, p);
    var bits = [proj ? projectLabel(proj) : "No project"];
    if (p.kind === "task" && /^\d{4}-\d{2}-\d{2}$/.test(p.due_on || "")) bits.push("due " + callDay(p.due_on));
    row.appendChild(el("p", "reason call-sub", bits.join(" \u00b7 ")));
    var pick = null;
    if (p.kind === "update" && !projectById(p.project_id)) {
      var choose = el("div", "call-pick");
      var lab = el("label", null, "Project for this update");
      var sel = document.createElement("select");
      sel.id = "call-pick-" + f.id + "-" + p.id;
      lab.setAttribute("for", sel.id);
      var none = el("option", null, "Choose a project");
      none.value = "";
      sel.appendChild(none);
      addProjectOptions(sel, f.space);
      sel.value = state.callPick[key] ? String(state.callPick[key]) : "";
      choose.appendChild(lab);
      choose.appendChild(sel);
      row.appendChild(choose);
      pick = sel;
    }
    var fold = callWhyFold(f, p);
    if (fold) row.appendChild(fold);
    var acts = el("div", "actions call-acts");
    var add = button(state.callProp[key] ? "Adding..." : "Add", "btn small call-add", function () { addProposal(f.id, p.id, false); });
    add.disabled = busy || (p.kind === "update" && !proj);
    var dismiss = button("Dismiss", "btn small subtle call-dismiss", function () { dismissProposal(f.id, p.id); });
    dismiss.disabled = busy;
    if (pick) {
      pick.disabled = busy;
      pick.addEventListener("change", function () {
        if (pick.value) state.callPick[key] = pick.value; else delete state.callPick[key];
        var chosen = !!pick.value;
        add.disabled = !chosen || busy;
        var sub = row.querySelector(".call-sub");
        var pr = projectById(pick.value);
        if (sub) sub.textContent = chosen && pr ? projectLabel(pr) : "No project";
      });
    }
    acts.appendChild(add);
    acts.appendChild(dismiss);
    row.appendChild(acts);
    return row;
  }

  function proposalBox(f, label, list, locked) {
    var box = sect(label);
    list.forEach(function (p) { box.appendChild(proposalRow(f, p, locked)); });
    return box;
  }

  function callBody(f) {
    var box = el("div", "fold-body item-open");
    var work = state.callWork[f.id];
    var locked = !!work;
    if (f.status === "ready") {
      if (f.summary) {
        var sum = sect("Summary");
        sum.appendChild(el("p", "gist", f.summary));
        box.appendChild(sum);
      }
      var open = openProposals(f);
      var tasks = open.filter(function (p) { return p.kind === "task"; });
      var updates = open.filter(function (p) { return p.kind === "update"; });
      if (tasks.length) box.appendChild(proposalBox(f, "Tasks to add", tasks, locked));
      if (updates.length) box.appendChild(proposalBox(f, "Project updates", updates, locked));
      var doBox = sect("What you can do", "sect-do");
      var acts = el("div", "actions call-foot");
      var all = button(work === "all" ? "Adding..." : "Add all", "btn call-all", function () { addAllProposals(f.id); });
      all.disabled = locked;
      var rest = button(work === "rest" ? "Dismissing..." : "Dismiss the rest", "btn subtle call-rest", function () { dismissRest(f.id); });
      rest.disabled = locked;
      var again = button(work === "run" ? "Checking..." : "Check again", "btn subtle call-again", function () { runFollowup(f.id); });
      again.disabled = locked;
      acts.appendChild(all);
      acts.appendChild(rest);
      acts.appendChild(again);
      doBox.appendChild(acts);
      doBox.appendChild(el("p", "fine", "Check again reads the note and your meeting notes again, and keeps what you already added or dismissed."));
      box.appendChild(doBox);
    } else {
      var st = sect(null, "call-status");
      var failed = f.status === "failed";
      st.appendChild(el("p", "gist call-says", failed ? "The follow-up for this call did not work." : "Waiting for the Granola note of this call."));
      if (failed && f.error) st.appendChild(el("p", "reason call-reason", String(f.error)));
      var go = el("div", "actions call-foot");
      var label = failed ? "Try again" : "Check now";
      var run = button(work === "run" ? "Checking..." : label, "btn call-run", function () { runFollowup(f.id); });
      run.disabled = locked;
      go.appendChild(run);
      st.appendChild(go);
      box.appendChild(st);
    }
    if (work === "run") {
      var busy = el("p", "run-busy call-busy", "Reading the note and your meeting notes. This can take a minute or two.");
      busy.setAttribute("role", "status");
      box.appendChild(busy);
    }
    if (state.callNote[f.id] && !work) box.appendChild(el("p", "fine call-note", state.callNote[f.id]));
    if (state.callErr[f.id]) {
      var bad = el("p", "error call-error", state.callErr[f.id]);
      bad.setAttribute("role", "alert");
      box.appendChild(bad);
    }
    return box;
  }

  function callCard(f) {
    var isOpen = callIsOpen(f);
    var n = f.status === "ready" ? openProposals(f).length : 0;
    var first = callFirst(f);
    var r = makeRow("article", "card item-row full", f.space);
    var node = r.node;
    node.setAttribute("data-call", f.id);
    node.setAttribute("data-status", f.status);
    var title = button(first ? "Call with " + first : "Your call", "title row-title", function () {});
    r.main.appendChild(title);
    rowSub(r, [f.meeting_title ? String(f.meeting_title) : ""]);
    if (f.status === "ready") r.state.appendChild(stateText(n + " to review", ""));
    else if (f.status === "failed") r.state.appendChild(stateText("Did not work", "now"));
    else r.state.appendChild(stateText("Waiting for the note", "quiet"));
    if (f.meeting_on) r.date.appendChild(el("span", "when-ago", callDay(f.meeting_on)));
    var href = httpsLink(f.note_url);
    if (href) r.acts.appendChild(linkTo(href, "Granola note", "btn small"));
    rowOpens(r, title, isOpen, function () {
      state.callOpen[f.id] = !callIsOpen(f);
      var fresh = callCard(f);
      node.replaceWith(fresh);
      fresh.querySelector(".row-title").focus({ preventScroll: true });
    });
    if (isOpen) node.appendChild(callBody(f));
    return node;
  }

  function renderCalls() {
    var box = $("cv-calls");
    var list = state.followups.filter(function (f) { return callIsShown(f) && hit(callParts(f)); }).sort(function (a, b) {
      var x = String(a.meeting_on || ""), y = String(b.meeting_on || "");
      return x < y ? 1 : x > y ? -1 : (a.id < b.id ? 1 : -1);
    });
    box.hidden = !list.length;
    if (!list.length) { box.textContent = ""; return 0; }
    var blk = coverBlock("cv-calls", "After your calls", list.length, null, null);
    var review = list.reduce(function (sum, f) { return sum + (f.status === "ready" ? openProposals(f).length : 0); }, 0);
    if (review) blk.state.appendChild(stateText(review + " to review", ""));
    list.forEach(function (f) { blk.body.appendChild(callCard(f)); });
    return list.length;
  }

  function renderToday() {
    var now = Date.now();
    renderCoverNow();
    renderNextUp(now);
    var calls = renderCalls();
    renderCoverNew();
    return calls + renderDueBars() + renderCoverComing() + renderCoverWork() + renderCoverPlan() + renderCoverInbox() + renderCoverReview();
  }

  // ---------- Start: steps (and a draft reply) for an item or a task ----------

  var startBoxes = {}; // the draft boxes, kept between redraws so typing is never lost
  var START_COLUMNS = "id, item_id, task_id, space, summary, steps, draft, draft_kind, sent_at, updated_at, instruction, action, forward_to, forward_name";

  function stepKey(text) {
    return String(text === undefined || text === null ? "" : text).trim().toLowerCase();
  }

  // `base` steps followed by those of `extra` that are not already there (compared lower-cased and trimmed).
  function mergeSteps(base, extra) {
    var have = {};
    var out = [];
    (base || []).forEach(function (x) {
      if (!x) return;
      have[stepKey(x.text)] = true;
      out.push({ text: String(x.text || ""), done: !!x.done });
    });
    (extra || []).forEach(function (x) {
      var k = x ? stepKey(x.text) : "";
      if (!k || have[k]) return;
      have[k] = true;
      out.push({ text: String(x.text).trim(), done: !!x.done });
    });
    return out;
  }

  function startKey(kind, id) { return kind + ":" + id; }

  function startFor(kind, id) {
    for (var i = 0; i < state.starts.length; i++) {
      var s = state.starts[i];
      if (String(kind === "item" ? s.item_id : s.task_id) === String(id)) return s;
    }
    return null;
  }

  // Keeps a start that the function just returned until a load has it too; edits on their way win over a load.
  function mergeStarts(fetched) {
    var local = {};
    state.starts.forEach(function (r) { local[r.id] = r; });
    var out = fetched.map(function (r) { return state.startHold[r.id] && local[r.id] ? local[r.id] : r; });
    Object.keys(state.fresh.starts).forEach(function (id) {
      var f = state.fresh.starts[id];
      var there = out.some(function (r) { return String(r.id) === id; });
      if (there || Date.now() - f.at > 30000) { delete state.fresh.starts[id]; return; }
      out.push(f.row);
    });
    return out;
  }

  // `keepText` is true for the start of a reply you are typing: the boxes keep what is in them.
  function storeStart(row, keepText) {
    state.starts = state.starts.filter(function (x) { return x.id !== row.id && !(row.item_id && x.item_id === row.item_id) && !(row.task_id && x.task_id === row.task_id); }).concat([row]);
    state.fresh.starts[row.id] = { row: row, at: Date.now() };
    var key = startKey(row.item_id ? "item" : "task", row.item_id || row.task_id);
    delete state.replyNew[key];
    // A new draft replaces whatever was typed in the boxes.
    Object.keys(startBoxes).forEach(function (k) {
      if (k.indexOf(key + "|") !== 0) return;
      var ta = startBoxes[k];
      ta._startId = row.id;
      if (keepText) return;
      clearTimeout(ta._t);
      ta._dirty = false;
      ta.value = row.draft || "";
    });
  }

  // The Start button: "Start", "Preparing..." while it runs, "Show start" when one exists. Nothing while its panel is open.
  function startControl(kind, id, className) {
    var key = startKey(kind, id);
    var existing = startFor(kind, id);
    var busy = !!state.starting[key] || !!state.replyMake[key];
    if (existing && state.startOpen[key]) return null;
    // A start with nothing in it (a reply you cleared) is not shown; Plan writes over it.
    var blank = kind === "item" && startBlank(existing);
    var b = button(busy ? "Preparing..." : existing && !blank ? "Show start" : "Plan", className, function () {
      if (existing && !blank) { state.startOpen[key] = true; render(); } else runStart(kind, id, blank);
    });
    b.setAttribute("data-start", key);
    b.disabled = busy;
    return b;
  }

  // ---------- Reactions: one emoji on the Slack message behind an item ----------
  // A click is the confirmation: a reaction has no text and can be removed in Slack, so there is no confirm step. It goes through
  // the send-reply function, which adds the emoji as you. The check mark also closes the item, but only when Slack reports the
  // reaction back to the collector; this page never closes the item itself.

  var REACTIONS = [
    { name: "thumbsup", glyph: "\uD83D\uDC4D", word: "thumbs up" },
    { name: "eyes", glyph: "\uD83D\uDC40", word: "eyes" },
    { name: "white_check_mark", glyph: "\u2705", word: "a check mark" }
  ];
  var REACT_OFF = "Reactions are not turned on for this workspace yet.";
  var REACT_FAIL = "The reaction was not added.";
  var REACT_NOTE = "The item closes when Slack confirms the check mark.";

  // A Slack message written by someone else.
  function canReact(item) {
    var m = item && item.messages;
    return !!m && m.source === "slack" && m.author_is_me !== true;
  }

  function reactHas(itemId, emoji) {
    var have = state.reacted[itemId];
    return !!have && have[emoji] === true;
  }

  // The reactions you made in the last 30 days (newest 500), by item. Extra: if it cannot be read, the page loads with none.
  async function loadReactions() {
    var out = {};
    try {
      var res = await sb.from("sent_messages").select("item_id, body, sent_at").eq("kind", "reaction").eq("status", "sent")
        .gte("sent_at", new Date(Date.now() - 30 * DAY).toISOString()).order("sent_at", { ascending: false }).limit(500);
      if (!res || res.error) return out;
      (res.data || []).forEach(function (r) {
        var name = r && typeof r.body === "string" ? r.body.trim() : "";
        if (!r || r.item_id === null || r.item_id === undefined || !REACTIONS.some(function (x) { return x.name === name; })) return;
        if (!out[r.item_id]) out[r.item_id] = {};
        out[r.item_id][name] = true;
      });
    } catch (_) {
      return {};
    }
    return out;
  }

  // What the database says, plus what the function confirmed in this page session.
  function mergeReactions(stored) {
    Object.keys(state.reactFresh).forEach(function (id) {
      if (!stored[id]) stored[id] = {};
      Object.keys(state.reactFresh[id]).forEach(function (name) { stored[id][name] = true; });
    });
    return stored;
  }

  // Learned from a preview answer: this workspace cannot take reactions.
  function noteCanReact(space, pv) {
    if (pv && typeof pv === "object" && pv.can_react === false && space) state.reactOff[space] = true;
  }

  async function reactNow(item, emoji) {
    var id = item.id;
    var bk = id + ":" + emoji;
    if (state.reactBusy[bk] || reactHas(id, emoji) || state.reactOff[item.space]) return;
    state.reactBusy[bk] = true;
    delete state.reactErr[id];
    render();
    var res;
    try {
      res = await sb.functions.invoke("send-reply", { body: { mode: "react", item_id: id, emoji: emoji, request_id: crypto.randomUUID() } }); // REACT CALL
    } catch (e) {
      res = { error: e };
    }
    delete state.reactBusy[bk];
    var done = res && !res.error && res.data && res.data.ok === true && res.data.reacted && typeof res.data.reacted === "object" ? res.data.reacted : null;
    if (done) {
      if (!state.reactFresh[id]) state.reactFresh[id] = {};
      state.reactFresh[id][emoji] = true;
      if (!state.reacted[id]) state.reacted[id] = {};
      state.reacted[id][emoji] = true;
      if (emoji === "white_check_mark") state.reactNote[id] = true;
      render();
      return;
    }
    var f = await failureWords(res, REACT_FAIL);
    if (/^Reactions are not turned on/i.test(f.words)) state.reactOff[item.space] = true;
    else state.reactErr[id] = f.words;
    render();
    var again = onPage('[data-react="' + bk + '"]');
    if (again && !again.disabled) again.focus({ preventScroll: true });
  }

  // The three buttons, and what goes under them. null for anything but a Slack message from someone else.
  function reactControl(item) {
    if (!canReact(item)) return null;
    var id = item.id;
    var off = state.reactOff[item.space] === true;
    var group = el("span", "react-group");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", "Reactions");
    REACTIONS.forEach(function (r) {
      var have = reactHas(id, r.name);
      var busy = state.reactBusy[id + ":" + r.name] === true;
      var b = button(r.glyph, "btn small react", function () { reactNow(item, r.name); });
      b.setAttribute("data-react", id + ":" + r.name);
      b.setAttribute("aria-label", "React with " + r.word);
      b.setAttribute("aria-pressed", have ? "true" : "false");
      if (busy) b.setAttribute("aria-busy", "true");
      b.title = have ? "You reacted with " + r.word : off ? REACT_OFF : "React with " + r.word;
      b.disabled = have || busy || off;
      group.appendChild(b);
    });
    if (state.reactNote[id] && reactHas(id, "white_check_mark")) group.appendChild(el("span", "fine react-note", REACT_NOTE));
    var below = null;
    if (state.reactErr[id]) {
      below = el("p", "error react-line", state.reactErr[id]);
      below.setAttribute("role", "alert");
    } else if (off) {
      below = el("p", "fine react-line", REACT_OFF);
    }
    return { group: group, below: below };
  }

  // ---------- Reply: write the answer yourself ----------
  // The reply is an ordinary start (action "reply", the text in its draft), so Send, its check and its confirm step are the ones
  // above, unchanged. Nothing here sends anything. A start is made only once there is something to save.

  // A start with nothing in it: no summary, steps, draft or instruction, and not sent. It shows no panel until Reply is pressed.
  function startBlank(row) {
    if (!row || row.sent_at || startSent(row)) return false;
    var steps = Array.isArray(row.steps) ? row.steps.filter(function (x) { return x && x.text; }) : [];
    return !row.summary && !steps.length && !row.draft && !row.instruction;
  }

  // An inbox item with a Slack message or an email written by someone else. (Notices from Google Docs have no one to answer.
  // Other automated senders are refused when Send checks where the reply would go.)
  function canReply(item) {
    var m = item && item.messages;
    if (!m || (m.source !== "slack" && m.source !== "gmail") || m.author_is_me === true) return false;
    return !isDocNotice(item);
  }

  function replyWhere(item) {
    return item.messages.source === "gmail" ? "email" : "slack";
  }

  // The start a reply gets while it has no row: it exists on the page only.
  function replyShell(item) {
    return { id: null, item_id: item.id, task_id: null, space: item.space, summary: null, steps: [], draft: "", draft_kind: replyWhere(item), sent_at: null, instruction: null, action: "reply", forward_to: null, forward_name: null, _new: true };
  }

  // The Reply button. "Reply again" once the earlier reply was sent. Nothing while you are already writing one.
  function replyControl(item, className, inPanel) {
    if (!canReply(item)) return null;
    var key = startKey("item", item.id);
    var row = startFor("item", item.id);
    var sent = !!row && !!startSent(row);
    var shown = !!state.replyNew[key] || (!!row && !!state.startOpen[key]);
    if (shown && !inPanel && !(row && isForward(row) && !sent)) return null; // its panel is open: it has the box and its own Reply again
    var busy = !!state.starting[key] || !!state.replyMake[key] || !!state.replyBusy[key] || sendBusy(key);
    var b = button(sent ? "Reply again" : "Reply", className, function () { openReply(item); });
    b.setAttribute("data-reply", key);
    b.disabled = busy;
    return b;
  }

  function focusReply(key) {
    var box = onPage('[data-start-panel="' + key + '"] textarea.start-draft');
    if (box && !box.readOnly) box.focus();
  }

  // Empties the boxes of a start, so a save that is waiting cannot bring back what was in them.
  function emptyBoxes(key, startId) {
    Object.keys(startBoxes).forEach(function (k) {
      if (k.indexOf(key + "|") !== 0) return;
      var ta = startBoxes[k];
      clearTimeout(ta._t);
      ta._dirty = false;
      ta._startId = startId;
      ta.value = "";
    });
  }

  // Turns a sent reply, a sent forward or a prepared forward into a new, empty reply. The stored row is changed first;
  // the reply panel opens only once that is saved.
  async function clearForReply(item) {
    var key = startKey("item", item.id);
    var row = startFor("item", item.id);
    if (!row || state.replyBusy[key] || sendBusy(key)) return;
    state.replyBusy[key] = true;
    delete state.replyAsk[key];
    render();
    emptyBoxes(key, row.id);
    var changes = { draft: "", action: "reply", forward_to: null, forward_name: null, instruction: null, summary: null };
    if (startSent(row)) changes.sent_at = null;
    var saved = await saveStartFields(row.id, changes, true);
    delete state.replyBusy[key];
    if (saved) {
      delete state.sent[row.id];
      delete state.fwd[row.id];
      delete state.does[row.id];
      delete state.sendFlow[key];
      delete state.startAsk[key];
      state.openItems[item.id] = true;
      state.startOpen[key] = true;
    }
    render();
    if (saved) focusReply(key);
  }

  function openReply(item) {
    var key = startKey("item", item.id);
    var row = startFor("item", item.id);
    if (!canReply(item) || state.starting[key] || state.replyMake[key] || state.replyBusy[key] || sendBusy(key)) return;
    state.openItems[item.id] = true;
    if (row && startSent(row)) {
      clearForReply(item); // "Reply again"
      return;
    }
    if (row && isForward(row)) {
      state.startOpen[key] = true; // shows the forward, with the question under it
      state.replyAsk[key] = true;
      render();
      var keep = onPage('[data-reply-no="' + key + '"]');
      if (keep) keep.focus(); // brings the question into view; Keep is the safe answer
      return;
    }
    if (row) state.startOpen[key] = true; // a prepared reply is opened as it is
    else state.replyNew[key] = true;
    render();
    focusReply(key);
  }

  // The first save of a reply you wrote: makes its start. One save at a time for an item (item_id is unique).
  // Answers with true when nothing you typed is left unsaved. Sends nothing.
  function makeReply(ta) {
    var ref = ta._ref;
    var item = ref ? sourceItemOf(ref.id) : null;
    var key = ref ? startKey("item", ref.id) : "";
    if (state.replyMake[key]) return state.replyMake[key];
    var text = ta.value;
    var rev = ta._rev;
    if (!text.trim()) { // nothing to keep: no start is made for an empty box
      ta._dirty = false;
      return Promise.resolve(true);
    }
    if (!item || !canReply(item)) return Promise.resolve(false);
    var saving = (async function () {
      var res;
      try {
        res = await sb.from("starts").insert({
          space: item.space, item_id: item.id, summary: null, steps: [], draft: text, draft_kind: replyWhere(item),
          action: "reply", instruction: null, forward_to: null, forward_name: null,
        }).select(START_COLUMNS).single();
      } catch (e) {
        res = { error: e };
      }
      delete state.replyMake[key];
      if (res.error || !res.data || res.data.id === undefined) {
        notice("That did not save: " + (res.error && res.error.message ? res.error.message : "no answer") + ". Your text is still in the box. Nothing was sent.");
        return false;
      }
      var open = !!state.replyNew[key];
      storeStart(res.data, true);
      if (open) state.startOpen[key] = true;
      ta._startId = res.data.id;
      if (ta._rev === rev) ta._dirty = false;
      render();
      return ta._dirty ? flushDraft(ta) : true; // more was typed while it saved
    })();
    state.replyMake[key] = saving;
    return saving;
  }

  // Asks the start-item function; it can take up to a minute. It prepares text only; nothing is sent.
  async function runStart(kind, id, redo) {
    var key = startKey(kind, id);
    if (state.starting[key] || state.replyMake[key] || (state.ins[key] && state.ins[key].busy)) return;
    if (redo && (sendBusy(key) || startSent(startFor(kind, id)))) return; // a draft that is being sent or was sent is never replaced
    state.starting[key] = true;
    delete state.startAsk[key];
    render();
    var body = kind === "item" ? { item_id: id } : { task_id: id };
    if (redo) body.redo = true;
    var ok = false;
    try {
      var res = await sb.functions.invoke("start-item", { body: body });
      if (!res.error && res.data && res.data.ok !== false && res.data.start) {
        storeStart(res.data.start);
        state.startOpen[key] = true;
        ok = true;
      }
    } catch (_) { /* told below */ }
    delete state.starting[key];
    notice(ok ? "" : START_FAIL);
    render();
  }

  // Saves changes to a start. The page shows them first; a failure is told and the real data comes back.
  async function saveStartFields(id, changes, quiet) {
    var row = state.starts.filter(function (r) { return r.id === id; })[0];
    if (row) {
      Object.keys(changes).forEach(function (k) { row[k] = changes[k]; });
      if (!quiet) render();
    }
    state.startHold[id] = (state.startHold[id] || 0) + 1;
    var res = await sb.from("starts").update(changes).eq("id", id);
    state.startHold[id]--;
    if (!state.startHold[id]) delete state.startHold[id];
    if (res.error) {
      notice("That did not save: " + res.error.message);
      await load();
      return false;
    }
    return true;
  }

  function hasBrackets(text) {
    return /\[[^\]\n]+\]/.test(text);
  }

  // The draft box of a start in one place on the page. It is created once and moved into each new panel.
  function draftBox(key, where, row) {
    var id = key + "|" + where;
    var locked = draftLocked(key, row);
    var ta = startBoxes[id];
    if (!ta) {
      ta = document.createElement("textarea");
      ta.className = "start-draft";
      ta.rows = 1;
      ta.maxLength = 20000;
      ta.spellcheck = true;
      ta.setAttribute("aria-label", "Draft reply");
      ta._rev = 0;
      ta._dirty = false;
      ta.addEventListener("input", function () {
        ta._dirty = true;
        ta._rev++;
        fitDraft(ta);
        if (ta._refresh) ta._refresh();
        clearTimeout(ta._t);
        ta._t = setTimeout(function () { flushDraft(ta); }, 1000);
      });
      ta.addEventListener("blur", function () { flushDraft(ta); });
      ta.value = row.draft || "";
      startBoxes[id] = ta;
    } else if (!locked && !ta._dirty && document.activeElement !== ta && ta.value !== (row.draft || "")) {
      ta.value = row.draft || "";
    }
    ta.setAttribute("aria-label", isForward(row) ? "Note above the forwarded email" : "Draft reply");
    ta.readOnly = locked; // while a reply is being checked, confirmed or sent, or after it was sent, the words cannot change
    ta._startId = row.id;
    return ta;
  }

  // Saves what is in the draft box, if it changed.
  // Answers with true when nothing is left unsaved.
  function flushDraft(ta) {
    clearTimeout(ta._t);
    if (!ta._dirty) return Promise.resolve(true);
    if (ta._startId === null || ta._startId === undefined) return makeReply(ta); // a reply you wrote has no start until this first save
    var rev = ta._rev;
    return saveStartFields(ta._startId, { draft: ta.value }, true).then(function (saved) {
      if (saved !== false && ta._rev === rev) ta._dirty = false;
      return saved !== false;
    });
  }

  // Makes a box as tall as its text; only while it is on screen, where it can be measured.
  function fitDraft(ta) {
    if (!ta.offsetParent) return;
    ta.style.height = "auto";
    var cs = getComputedStyle(ta);
    var edge = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    ta.style.height = (ta.scrollHeight + edge) + "px";
  }

  function fitDrafts() {
    document.querySelectorAll("textarea.start-draft").forEach(fitDraft);
  }

  // A redraw takes the draft box out of the page and puts it back; these keep the caret where it was.
  function captureDraftFocus() {
    var a = document.activeElement;
    if (!a || !a.classList || !(a.classList.contains("start-draft") || a.classList.contains("run-text"))) return null;
    return { box: a, from: a.selectionStart, to: a.selectionEnd, dir: a.selectionDirection, top: a.scrollTop };
  }

  function restoreDraftFocus(saved) {
    if (!saved || !saved.box.isConnected || !saved.box.offsetParent) return;
    saved.box.focus({ preventScroll: true });
    try { saved.box.setSelectionRange(saved.from, saved.to, saved.dir || "none"); } catch (_) { /* not selectable */ }
    saved.box.scrollTop = saved.top;
  }

  // Copies a draft. `ta` is the draft box; for a run's draft it is the block that shows it and `text` is the whole text.
  async function copyDraft(key, ta, text) {
    var done = false;
    var words = text === undefined ? ta.value : text;
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(words);
      done = true;
    } catch (_) {
      // No clipboard here: select the words so you can copy them yourself.
      try {
        if (text === undefined) {
          ta.focus();
          ta.select();
        } else {
          var range = document.createRange();
          range.selectNodeContents(ta);
          var sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
        done = document.execCommand("copy");
      } catch (__) { done = false; }
    }
    state.copied[key] = done ? "done" : "select";
    render();
    setTimeout(function () { delete state.copied[key]; render(); }, 1800);
  }

  // ---------- Send: the only control on this page that sends something for you ----------

  // The sent state of a start: { at, to } once its draft went out, else null. `to` is empty for a start sent earlier.
  function startSent(row) {
    if (!row) return null;
    var mine = state.sent[row.id];
    if (mine) return mine;
    return row.sent_at ? { at: row.sent_at, to: "" } : null;
  }

  // True while a reply is being checked, confirmed or sent for this start.
  function sendBusy(key) {
    var f = state.sendFlow[key];
    return !!f && (f.phase === "checking" || f.phase === "confirm" || f.phase === "sending");
  }

  // The draft cannot be edited while its reply is in progress, or once it was sent.
  function draftLocked(key, row) {
    return sendBusy(key) || !!startSent(row);
  }

  var SEND_FAIL = "The reply was not sent. Nothing changed.";
  var SEND_UNSURE = "The connection dropped, so the Desk cannot tell whether the reply went out. Check the message before you try again.";

  // The plain words from a failed function call; { words, sure } where sure is false when no answer came back at all.
  async function failureWords(res, fallback) {
    var data = res && res.data;
    if (data && data.ok === false && typeof data.error === "string" && data.error.trim()) return { words: data.error.trim(), sure: true };
    var err = res && res.error;
    var reply = err && err.context;
    if (reply && typeof reply.json === "function") {
      try {
        var body = await reply.json();
        if (body && typeof body.error === "string" && body.error.trim()) return { words: body.error.trim(), sure: true };
      } catch (_) { /* no readable words */ }
      return { words: fallback, sure: true };
    }
    return { words: fallback, sure: !err && !!data }; // an answer that said no, or no answer at all
  }

  function sendLabel(row) {
    if (isForward(row)) return "Forward";
    return row.draft_kind === "email" ? "Send email" : "Send in Slack";
  }

  // Step 1 and 2: save the draft, then ask the function who would get it. Sends nothing.
  async function beginSend(key, itemId, ta) {
    if (state.sendFlow[key] || state.starting[key]) return; // one flow at a time
    var row = startFor("item", itemId);
    if (row ? startSent(row) : !state.replyNew[key]) return; // a reply you are writing has no start until its first save, made just below
    var flow = { phase: "checking" };
    state.sendFlow[key] = flow;
    delete state.startAsk[key];
    render();
    var text = "";
    var res = null;
    var problem = null;
    if (!(await flushDraft(ta))) {
      problem = "The draft did not save, so it was not checked. Nothing was sent.";
    } else {
      text = ta.value; // the box is read-only now, so this is what was saved
      row = startFor("item", itemId);
      if (!text.trim() || hasBrackets(text)) {
        delete state.sendFlow[key];
        render();
        return;
      }
      if (!row) {
        problem = "The draft did not save, so it was not checked. Nothing was sent.";
      } else {
        try {
          res = await sb.functions.invoke("send-reply", { body: { mode: "preview", item_id: itemId } });
        } catch (e) {
          res = { error: e };
        }
      }
    }
    if (state.sendFlow[key] !== flow) return;
    var pv = res && !res.error && res.data && res.data.ok === true ? res.data.preview : null;
    noteCanReact(row ? row.space : null, pv); // learns whether this workspace takes reactions; changes nothing about the send
    if (problem) {
      flow.phase = "failed";
      flow.error = problem;
    } else if (!pv || typeof pv !== "object") {
      var f = await failureWords(res, "The Desk could not check where this reply would go. Nothing was sent.");
      flow.phase = "failed";
      flow.error = f.words;
    } else if (pv.can_send !== true) {
      flow.phase = "blocked";
      flow.reason = typeof pv.reason === "string" && pv.reason.trim() ? pv.reason.trim() : "This reply cannot be sent from here. Nothing was sent.";
    } else if (typeof pv.recipient !== "string" || !pv.recipient.trim() || (isForward(row) ? pv.kind !== "forward" : (pv.kind === "forward" || (pv.kind && row.draft_kind && pv.kind !== row.draft_kind)))) {
      flow.phase = "failed";
      flow.error = isForward(row) ? "The Desk could not confirm who would get this forward. Nothing was sent." : "The Desk could not confirm who would get this reply. Nothing was sent.";
    } else {
      flow.phase = "confirm";
      flow.kind = isForward(row) ? "forward" : "reply";
      flow.text = text;
      flow.to = pv.recipient.trim();
      flow.note = typeof pv.note === "string" && pv.note.trim() ? pv.note.trim() : ""; // shown only; never added to the text
    }
    render();
    focusSendBox(key);
  }

  // GUARANTEES, for the one place on this page that sends a message for you:
  //  1. The send call (the one with mode "send") is made in exactly one place: the line marked SEND CALL below,
  //     in this function, which only the "Send now" button's click handler calls. No redraw, load, timer,
  //     keyboard shortcut, live update or preview calls it, and nothing else on the page sends.
  //  2. One click makes at most one send call: the flow is switched to "sending" before anything is awaited,
  //     and a flow that is not in the "confirm" phase returns at once. Nothing ever retries by itself.
  //  3. The text sent is flow.text, the very text shown in the confirmation box.
  //  4. Enter or Ctrl+Enter in the draft never sends; no key handler on this page sends anything.
  async function sendNow(key, itemId) {
    var flow = state.sendFlow[key];
    if (!flow || flow.phase !== "confirm") return;
    var row = startFor("item", itemId);
    if (!row || startSent(row) || typeof flow.text !== "string") return;
    flow.phase = "sending";
    render();
    var res;
    try {
      var requestId = crypto.randomUUID();
      res = await sb.functions.invoke("send-reply", { body: { mode: "send", item_id: itemId, text: flow.text, request_id: requestId } }); // SEND CALL
    } catch (e) {
      res = { error: e };
    }
    var sent = res && !res.error && res.data && res.data.ok === true ? res.data.sent : null;
    if (sent && typeof sent === "object") {
      state.sent[row.id] = { at: sent.sent_at || new Date().toISOString(), to: typeof sent.recipient === "string" ? sent.recipient : flow.to };
      row.sent_at = state.sent[row.id].at;
      delete state.sendFlow[key];
      delete state.startAsk[key];
      notice("");
    } else {
      var f = await failureWords(res, SEND_FAIL);
      flow.phase = "failed";
      flow.error = f.sure ? f.words : SEND_UNSURE;
    }
    render();
    focusSendBox(key);
    load(); // brings the sent time and the closed item; sends nothing
  }

  function focusSendBox(key) {
    var box = onPage('[data-start-panel="' + key + '"] [data-send-box]');
    if (box) box.focus();
  }

  // Under the draft: the question and the exact text, or why it cannot be sent, or that it was sent.
  function sendBox(key, itemId, row) {
    var done = startSent(row);
    if (done) {
      var line = done.to ? "Sent " + noteDate(done.at) + " to " + done.to : "Sent " + noteDate(done.at);
      if (isForward(row)) {
        var who = done.to || forwardTarget(row);
        line = (who ? "Forwarded to " + who + " · " : "Forwarded ") + noteDate(done.at);
      }
      var ok = el("p", "send-sent", line);
      ok.setAttribute("role", "status");
      return ok;
    }
    var flow = state.sendFlow[key];
    if (!flow || flow.phase === "checking") return null;
    var box = el("div", "send-box");
    box.setAttribute("data-send-box", key);
    box.setAttribute("role", "group");
    var forwarding = flow.kind === "forward" || (flow.phase !== "confirm" && flow.phase !== "sending" && isForward(row));
    box.setAttribute("aria-label", forwarding ? "Forward this email" : "Send this reply");
    box.tabIndex = -1;
    var close = function () { delete state.sendFlow[key]; render(); };
    var foot = el("div", "actions");
    if (flow.phase === "confirm" || flow.phase === "sending") {
      var sending = flow.phase === "sending";
      if (flow.kind === "forward") {
        box.appendChild(el("p", "send-ask", "Forward this email?"));
        box.appendChild(el("p", "send-to", "Forward to: " + flow.to));
        box.appendChild(el("p", "fine send-note-head", "Your note, above the forwarded email:"));
      } else {
        box.appendChild(el("p", "send-ask", "Send this reply?"));
        box.appendChild(el("p", "send-to", "To: " + flow.to));
      }
      box.appendChild(el("div", "send-text", flow.text));
      if (flow.note) box.appendChild(el("p", "fine send-note", flow.note));
      var go = button(flow.kind === "forward" ? (sending ? "Forwarding..." : "Forward now") : (sending ? "Sending..." : "Send now"), "primary", function () { sendNow(key, itemId); });
      go.disabled = sending;
      var back = button("Keep editing", "btn subtle", close);
      back.disabled = sending;
      foot.appendChild(go);
      foot.appendChild(back);
    } else {
      var why = el("p", flow.phase === "failed" ? "send-why error" : "send-why", flow.phase === "failed" ? flow.error : flow.reason);
      if (flow.phase === "failed") why.setAttribute("role", "alert");
      box.appendChild(why);
      foot.appendChild(button("Close", "btn", close));
    }
    box.appendChild(foot);
    return box;
  }

  // ---------- Tell the Desk what to do ----------
  // One box on every inbox item and every open task. What you type goes to the instruct function, which answers with a
  // prepared reply or forward (stored as a start, then shown in the start panel and sent only by the Send flow above), a
  // question about an address, a task that needs a plan, or a plain "cannot". Nothing here sends anything.

  var INSTRUCT_MAX = 1000;
  var INSTRUCT_FAIL = "The Desk could not prepare that. Nothing was sent.";

  function isForward(row) { return !!row && row.action === "forward"; }

  // "Name <address>" of a stored forward, for a start that was already sent.
  function forwardTarget(row) {
    var to = trimmed(row.forward_to);
    var name = trimmed(row.forward_name);
    if (!to) return "";
    return name ? name + " <" + to + ">" : to;
  }

  function insState(key) {
    if (!state.ins[key]) state.ins[key] = { text: "", busy: false, answer: null, error: "", addr: "", addrError: "" };
    return state.ins[key];
  }

  // Asks who a prepared forward would go to, with the same read-only preview call that Forward uses. Sends nothing.
  async function ensureForwardPreview(row, itemId) {
    if (state.fwd[row.id]) return;
    var entry = { phase: "loading" };
    state.fwd[row.id] = entry;
    var res;
    try {
      res = await sb.functions.invoke("send-reply", { body: { mode: "preview", item_id: itemId } });
    } catch (e) {
      res = { error: e };
    }
    if (state.fwd[row.id] !== entry) return;
    var pv = res && !res.error && res.data && res.data.ok === true ? res.data.preview : null;
    if (pv && typeof pv === "object" && pv.kind === "forward" && typeof pv.recipient === "string" && pv.recipient.trim()) {
      entry.phase = "ready";
      entry.to = pv.recipient.trim();
      entry.canSend = pv.can_send === true;
      entry.reason = typeof pv.reason === "string" ? pv.reason.trim() : "";
    } else {
      entry.phase = "failed";
      entry.error = (await failureWords(res, "The Desk could not check who this would be forwarded to. Nothing was sent.")).words;
    }
    render();
  }

  // "Forward to: Name <address>", taken from the preview answer.
  function forwardLine(kind, id, row) {
    var itemId = row.item_id || (kind === "item" ? id : null);
    if (itemId === null || itemId === undefined) return el("p", "send-to fwd-to", "Forward to: not known here");
    ensureForwardPreview(row, itemId);
    var f = state.fwd[row.id];
    if (!f || f.phase === "loading") {
      var wait = el("p", "send-to fwd-to", "Forward to: checking...");
      wait.setAttribute("role", "status");
      return wait;
    }
    if (f.phase === "failed") {
      var bad = el("p", "error fwd-to", f.error + " ");
      bad.setAttribute("role", "alert");
      bad.appendChild(button("Try again", "btn small", function () { delete state.fwd[row.id]; render(); }));
      return bad;
    }
    var line = el("p", "send-to fwd-to", "Forward to: " + f.to);
    if (!f.canSend) line.appendChild(el("span", "fine", " " + (f.reason || "This cannot be forwarded from here.")));
    return line;
  }

  async function runInstruct(kind, id, instruction, forwardTo) {
    var key = startKey(kind, id);
    var st = insState(key);
    if (st.busy || state.starting[key] || state.replyMake[key] || sendBusy(key)) return;
    var text = trimmed(instruction);
    var asking = forwardTo !== undefined;
    var address = trimmed(forwardTo);
    if (asking && !address) { st.addrError = "Type an email address."; render(); return; }
    if (!text) { st.error = "Write what you want done first."; render(); return; }
    if (text.length > INSTRUCT_MAX) { st.error = "Keep it to " + INSTRUCT_MAX + " characters or fewer."; render(); return; }
    st.busy = true;
    st.error = "";
    st.addrError = "";
    if (!asking) st.answer = null;
    render();
    var body = kind === "item" ? { item_id: id, instruction: text } : { task_id: id, instruction: text };
    if (asking) body.forward_to = address;
    var res;
    try {
      res = await sb.functions.invoke("instruct", { body: body });
    } catch (e) {
      res = { error: e };
    }
    st.busy = false;
    var d = res && !res.error ? res.data : null;
    var does = d && typeof d.does === "string" ? d.does.trim() : "";
    if (d && d.ok === true && (d.kind === "reply" || d.kind === "forward") && d.start && typeof d.start === "object" && d.start.id !== undefined) {
      // The new start replaces the old one for this item or task, wherever the page keeps it.
      var prev = startFor(kind, id);
      [prev ? prev.id : null, d.start.id].forEach(function (sid) {
        if (sid === null) return;
        delete state.sent[sid];
        delete state.fwd[sid];
        delete state.does[sid];
      });
      delete state.sendFlow[key];
      storeStart(d.start);
      var at = startKey(d.start.item_id ? "item" : "task", d.start.item_id || d.start.task_id);
      if (does) state.does[d.start.id] = does;
      state.startOpen[at] = true;
      delete state.startAsk[at];
      st.answer = null;
      st.text = "";
      st.addr = "";
    } else if (d && d.ok === true && d.kind === "forward_needs_address") {
      var who = typeof d.forward_name === "string" ? d.forward_name.trim() : "";
      st.answer = { kind: d.kind, does: does, name: who, instruction: text };
    } else if (d && d.ok === true && (d.kind === "needs_work" || d.kind === "cannot")) {
      st.answer = { kind: d.kind, does: does, instruction: text };
      st.addr = "";
    } else {
      var f = await failureWords(res, INSTRUCT_FAIL);
      if (asking) st.addrError = f.words; else st.error = f.words;
    }
    render();
  }

  // The answers that are not a stored start: a question about an address, the plan button, or a plain "cannot".
  function instructAnswer(box, kind, id, where, st) {
    var a = st.answer;
    var wrap = el("div", "ins-answer");
    wrap.appendChild(el("p", "fine ins-asked", "You asked: " + a.instruction));
    if (a.does) wrap.appendChild(el("p", "gist pre ins-does", a.does));
    if (a.kind === "forward_needs_address") {
      var form = el("form", "ins-form ins-address");
      var aid = "ins-addr-" + kind + "-" + id + "-" + where;
      var lab = el("label", null, "Type " + (a.name || "their") + "'s address");
      lab.setAttribute("for", aid);
      var input = document.createElement("input");
      input.type = "email";
      input.id = aid;
      input.setAttribute("data-keep", aid);
      input.autocomplete = "off";
      input.maxLength = 254;
      input.value = st.addr;
      input.readOnly = st.busy;
      input.addEventListener("input", function () { st.addr = input.value; });
      var go = el("button", "btn", st.busy ? "Preparing..." : "Prepare");
      go.type = "submit";
      go.disabled = st.busy;
      form.appendChild(lab);
      var line = el("div", "ins-line");
      line.appendChild(input);
      line.appendChild(go);
      form.appendChild(line);
      if (st.addrError) {
        var bad = el("p", "error", st.addrError);
        bad.setAttribute("role", "alert");
        form.appendChild(bad);
      }
      form.addEventListener("submit", function (event) { event.preventDefault(); runInstruct(kind, id, a.instruction, st.addr); });
      wrap.appendChild(form);
    } else if (a.kind === "needs_work") {
      var actions = el("div", "actions");
      if (kind === "task") {
        actions.appendChild(button("Plan this", "btn", function () {
          st.answer = null;
          planTask(id, plannedRunOf(id), a.instruction);
        }));
      } else {
        var item = state.items.filter(function (i) { return String(i.id) === String(id); })[0];
        var made = item ? taskFor(item) : null;
        if (made) {
          actions.appendChild(button("Plan this", "btn", function () {
            st.answer = null;
            planTask(made.id, plannedRunOf(made.id), a.instruction);
            goToTask(made);
          }));
        } else if (item) {
          var make = button("Make it a task and plan it", "btn", function () { taskFromItem(item, make, null, a.instruction); });
          actions.appendChild(make);
        }
      }
      if (actions.children.length) wrap.appendChild(actions);
    }
    box.appendChild(wrap);
  }

  function instructBox(kind, id, where) {
    var key = startKey(kind, id);
    var st = insState(key);
    var locked = sendBusy(key) || !!state.starting[key];
    var box = el("div", "ins-box");
    box.setAttribute("data-instruct", key);
    var fid = "ins-" + kind + "-" + id + "-" + where;
    var cardLayout = isCard(where); // the card layout words it as one more way to act
    var lab = el("label", "upd-label" + (cardLayout ? " sect-label" : ""), cardLayout ? "Or tell the Desk what to do" : "Tell the Desk what to do");
    lab.setAttribute("for", fid);
    box.appendChild(lab);
    var form = el("form", "ins-form");
    var line = el("div", "ins-line");
    var input = document.createElement("input");
    input.type = "text";
    input.id = fid;
    input.setAttribute("data-keep", fid);
    input.autocomplete = "off";
    input.maxLength = INSTRUCT_MAX;
    input.placeholder = "forward this to Ana and ask what she thinks, or reply that Thursday works";
    input.value = st.text;
    input.readOnly = st.busy || locked;
    input.addEventListener("input", function () { st.text = input.value; });
    var go = el("button", "primary", st.busy && !st.answer ? "Preparing..." : "Prepare");
    go.type = "submit";
    go.disabled = st.busy || locked;
    line.appendChild(input);
    line.appendChild(go);
    form.appendChild(line);
    form.addEventListener("submit", function (event) { event.preventDefault(); runInstruct(kind, id, st.text); });
    box.appendChild(form);
    if (st.busy) {
      var wait = el("p", "run-busy ins-busy", "Working on it...");
      wait.setAttribute("role", "status");
      box.appendChild(wait);
    }
    if (st.error) {
      var bad = el("p", "error ins-error", st.error);
      bad.setAttribute("role", "alert");
      box.appendChild(bad);
    }
    if (st.answer) instructAnswer(box, kind, id, where, st);
    return box;
  }

  // The box sits on the item or task, or in its start panel once one is open (never both).
  function startShown(kind, id) {
    var key = startKey(kind, id);
    return (!!startFor(kind, id) && !!state.startOpen[key]) || (kind === "item" && !!state.replyNew[key]);
  }

  // The card layout (inbox items and tasks): the content of a start or plan panel goes into one box of its own; the "tell
  // the Desk" box, if there is one, stays apart, tinted. Nothing is added or removed. Other lists are left as they are.
  function boxPanel(panel, where) {
    if (!isCard(where)) return panel;
    var inner = el("div", "sect start-box");
    var tell = null;
    while (panel.firstChild) {
      var part = panel.firstChild;
      panel.removeChild(part);
      if (part.classList && part.classList.contains("ins-box")) tell = part; else inner.appendChild(part);
    }
    panel.appendChild(inner);
    if (tell) panel.appendChild(tell);
    return panel;
  }

  function startPanel(kind, id, where) {
    var key = startKey(kind, id);
    var row = startFor(kind, id);
    if (!row && kind === "item" && state.replyNew[key]) {
      var written = sourceItemOf(id);
      if (written && canReply(written)) row = replyShell(written); // a reply being written, with no start yet
    }
    if (!row || (!row._new && !state.startOpen[key])) return null;
    var busy = !!state.starting[key];
    var forward = isForward(row);
    // A reply you write has no summary, steps or instruction: nothing was prepared for it.
    var typed = kind === "item" && !forward && !row.summary && !row.instruction && !(Array.isArray(row.steps) && row.steps.length);
    var panel = el("div", "fold-body start-panel");
    panel.setAttribute("data-start-panel", key);
    if (row.instruction) panel.appendChild(el("p", "fine ins-asked", "You asked: " + row.instruction));
    if (state.does[row.id]) {
      panel.appendChild(label("What this does"));
      panel.appendChild(el("p", "gist pre ins-does", state.does[row.id]));
    }
    if (row.summary) panel.appendChild(el("p", "gist pre", row.summary));
    panelSourceNodes(kind, id, row.draft !== null && row.draft !== undefined).forEach(function (n) { panel.appendChild(n); });

    var steps = (Array.isArray(row.steps) ? row.steps : []).filter(function (x) { return x && x.text; });
    if (steps.length) {
      panel.appendChild(label("Steps"));
      steps.forEach(function (step, i) {
        var line = el("label", "tstep" + (step.done ? " is-done" : ""));
        var tick = document.createElement("input");
        tick.type = "checkbox";
        tick.checked = !!step.done;
        tick.addEventListener("change", function () {
          var next = steps.map(function (x, j) { return { text: String(x.text), done: j === i ? tick.checked : !!x.done }; });
          saveStartFields(row.id, { steps: next });
        });
        line.appendChild(tick);
        line.appendChild(el("span", null, step.text));
        panel.appendChild(line);
      });
    }

    var source = null; // the message this start is about, for the link to reply
    var actions = el("div", "actions");
    var task = null;
    if (kind === "task") {
      task = state.tasks.filter(function (t) { return String(t.id) === String(id); })[0] || null;
      if (task && task.source_item_id) source = sourceItemOf(task.source_item_id);
    } else {
      source = state.items.filter(function (i) { return String(i.id) === String(id); })[0] || null;
      task = source ? taskFor(source) : null;
    }
    if (steps.length && task) {
      var merged = mergeSteps(task.steps, steps);
      var fresh = merged.length > (Array.isArray(task.steps) ? task.steps.length : 0);
      var addSteps = button(fresh ? "Add these steps to the task" : "Added", "btn", function () { saveTask(task.id, { steps: merged }); });
      addSteps.disabled = !fresh;
      actions.appendChild(addSteps);
    } else if (steps.length && source) {
      var make = button("Make a task with these steps", "btn", function () { taskFromItem(source, make, steps); });
      actions.appendChild(make);
    }
    if (actions.children.length) panel.appendChild(actions);

    if (row.draft !== null && row.draft !== undefined) {
      var head = label(forward ? "Your note, above the forwarded email" : typed ? "Your reply" : "Draft reply");
      if (forward) {
        head.appendChild(document.createTextNode(" "));
        head.appendChild(el("span", "kind", "Forward"));
      } else if (row.draft_kind === "slack" || row.draft_kind === "email") {
        head.appendChild(document.createTextNode(" "));
        head.appendChild(el("span", "kind", row.draft_kind === "slack" ? "Slack" : "Email"));
      }
      var sentNow = startSent(row);
      if (sentNow) {
        head.appendChild(document.createTextNode(" "));
        head.appendChild(el("span", "kind sent-tag", forward ? "Forwarded" : "Sent"));
      }
      head.classList.add("reply-head");
      if (typed && !sentNow && (row.draft_kind === "email" || row.draft_kind === "slack")) {
        head.appendChild(el("span", "reply-where", row.draft_kind === "email" ? "goes to the same email thread" : "goes to the same Slack thread"));
      }
      panel.appendChild(head);
      if (forward && !sentNow) panel.appendChild(forwardLine(kind, id, row));
      var ta = draftBox(key, where, row);
      ta._ref = { kind: kind, id: id };
      panel.appendChild(ta);
      var tools = el("div", "actions reply-tools");
      var mark = state.copied[key];
      var copyBtn = button(mark === "done" ? "Copied" : mark === "select" ? "Selected, now copy it" : "Copy", "btn", function () { copyDraft(key, ta); });
      // Send exists only here: the panel of an inbox item or suggestion that has a message and a draft for it.
      var sendBtn = null;
      if (kind === "item" && source && source.messages && (forward || row.draft_kind === "email" || row.draft_kind === "slack") && !sentNow) {
        var flow = state.sendFlow[key];
        var checking = !!flow && flow.phase === "checking";
        sendBtn = button(checking ? "Checking..." : sendLabel(row), "primary", function () { beginSend(key, id, ta); });
        sendBtn.setAttribute("data-send", key);
        tools.appendChild(sendBtn);
      }
      tools.appendChild(copyBtn);
      var link = source ? sourceLink(source) : null;
      if (link) tools.appendChild(linkTo(link.href, link.label + " \u2197", "btn"));
      tools.appendChild(el("span", "fine reply-note", forward ? "Nothing is sent until you press Forward and confirm." : "Nothing is sent until you press Send and confirm."));
      panel.appendChild(tools);
      var box = sendBox(key, id, row);
      if (box) panel.appendChild(box);
      if (forward) panel.appendChild(el("p", "fine", "The original email is forwarded with its attachments, with your note above it and your Gmail signature."));
      if (forward && kind !== "item" && !sentNow) panel.appendChild(el("p", "fine", "To forward it, open the email in your inbox."));
      var hint = el("p", "fine", "Fill in the parts in [brackets] before you use it.");
      ta._refresh = function () {
        var open = hasBrackets(ta.value) && !sentNow;
        hint.hidden = !open;
        if (sendBtn) sendBtn.disabled = busy || !!state.sendFlow[key] || !ta.value.trim() || hasBrackets(ta.value);
      };
      ta._refresh();
      panel.appendChild(hint);
    }

    if (kind === "item" || kind === "task") panel.appendChild(instructBox(kind, id, where));
    var foot = el("div", "actions reply-foot");
    if (busy) {
      var wait = button("Preparing...", "btn subtle", function () {});
      wait.disabled = true;
      foot.appendChild(wait);
    } else if (state.replyAsk[key] && forward && !startSent(row)) {
      var swapping = !!state.replyBusy[key];
      foot.appendChild(el("span", "note-ask", "Replace the prepared forward with a reply?"));
      var yes = button(swapping ? "Replacing..." : "Replace", "btn", function () {
        var made = sourceItemOf(id);
        if (made) clearForReply(made);
      });
      yes.disabled = swapping;
      yes.setAttribute("data-reply-yes", key);
      var no = button("Keep", "btn", function () { delete state.replyAsk[key]; render(); });
      no.disabled = swapping;
      no.setAttribute("data-reply-no", key);
      foot.appendChild(yes);
      foot.appendChild(no);
    } else if (state.startAsk[key]) {
      foot.appendChild(el("span", "note-ask", row.draft ? "Write it again? Your edits to the draft will be replaced." : "Write it again? Your ticks on the steps will be replaced."));
      foot.appendChild(button("Write again", "btn", function () { runStart(kind, id, true); }));
      foot.appendChild(button("Keep", "btn", function () { delete state.startAsk[key]; render(); }));
    } else {
      if (!startSent(row) && !sendBusy(key) && !forward && !row._new) foot.appendChild(button("Redo", "btn subtle", function () { state.startAsk[key] = true; render(); }));
      if (kind === "item" && startSent(row) && source && canReply(source)) {
        var again = replyControl(source, "btn", true);
        if (again) foot.appendChild(again);
      }
      foot.appendChild(button("Hide", "btn subtle", function () { delete state.startOpen[key]; delete state.startAsk[key]; delete state.replyNew[key]; delete state.replyAsk[key]; render(); }));
    }
    panel.appendChild(foot);
    return boxPanel(panel, where);
  }

  // ---------- Runs: the Desk doing a task in the background ----------
  // Everything a run says (plan, step, question, result, flags, events) was written by a model from other people's
  // content. It is shown as plain text only; the one exception is a link in `outputs`, and only when it is https.

  var RUN_COLUMNS = "id, space, task_id, title, status, plan, instructions, current_step, pending, result, drafts, follow_ups, history, flags, outputs, error, cost_usd, created_at, started_at, updated_at, finished_at";
  var RUN_FAIL = "That did not work. Try again in a minute.";
  var RUN_STATUS = { planned: "Planned", queued: "Waiting", working: "Working", needs_you: "Needs you", done: "Done", stopped: "Stopped", failed: "Failed" };
  var RUN_ACTIVE = { queued: true, working: true, needs_you: true };
  var RUN_SIZE = { simple: "Quick", medium: "Standard", complex: "Deep" };
  var RUN_BUSY = { plan: "Writing the plan...", rewrite: "Writing the plan...", start: "Starting...", answer: "Sending your answer...", follow_up: "Sending your follow-up...", stop: "Stopping...", discard: "Discarding..." };
  var RUN_MARK = { done: "✓", doing: "→", skipped: "–" };
  var RUN_MARK_WORDS = { done: "Done: ", doing: "In progress: ", skipped: "Skipped: " };
  var runBoxes = {}; // the text boxes of runs, kept between redraws so typing is never lost
  var runBoxCount = 0;
  var runPoll = null;

  function runPlan(run) {
    return run && run.plan && typeof run.plan === "object" && !Array.isArray(run.plan) ? run.plan : {};
  }

  // The strings in a list the model wrote; anything else is left out.
  function textList(value) {
    return (Array.isArray(value) ? value : []).map(function (x) { return typeof x === "string" ? x.trim() : ""; }).filter(Boolean);
  }

  function runKey(run) { return "run:" + run.id; }
  function followKey(run) { return "run:" + run.id + "|followup"; }
  function taskKey(taskId) { return "task:" + taskId; }

  function runsOfTask(taskId) {
    return state.runs.filter(function (r) { return r.task_id !== null && r.task_id !== undefined && String(r.task_id) === String(taskId); });
  }
  function activeRunOf(taskId) {
    return runsOfTask(taskId).filter(function (r) { return RUN_ACTIVE[r.status]; })[0] || null;
  }
  function plannedRunOf(taskId) {
    return runsOfTask(taskId).filter(function (r) { return r.status === "planned"; })[0] || null;
  }

  function money(n) { return "$" + (Number(n) || 0).toFixed(2); }

  // How long a finished run took: "45 s", "3 min", "1 h 5 min"; empty when the times are missing.
  function took(run) {
    var from = Date.parse(run.started_at || run.created_at);
    var to = Date.parse(run.finished_at);
    if (isNaN(from) || isNaN(to) || to < from) return "";
    var secs = Math.round((to - from) / 1000);
    if (secs < 60) return secs + " s";
    var mins = Math.round(secs / 60);
    if (mins < 60) return mins + " min";
    return Math.floor(mins / 60) + " h" + (mins % 60 ? " " + (mins % 60) + " min" : "");
  }

  // The time of an event: the clock today, with the date on other days.
  function eventTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toDateString() === new Date().toDateString() ? clock(d) : noteDate(iso);
  }

  function markSeen(id) {
    if (state.runSeen[id]) return;
    state.runSeen[id] = true;
    try { sessionStorage.setItem(SEEN_KEY, JSON.stringify(state.runSeen)); } catch (_) { /* kept in memory only */ }
  }

  function runParts(run) {
    var parts = [run.title, richPlain(run.result), RUN_STATUS[run.status], run.status, spaceLabel(run.space)];
    if (run.status === "queued") parts.push("queued");
    return parts;
  }

  // ----- keeping the runs -----

  function sortRuns(list) {
    return list.sort(function (a, b) { return (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0); });
  }

  // A run the function just returned stays on screen until a load has it too (or something newer).
  function storeRun(row) {
    state.runs = sortRuns(state.runs.filter(function (r) { return String(r.id) !== String(row.id); }).concat([row]));
    state.fresh.runs[row.id] = { row: row, at: Date.now() };
    delete state.runGone[row.id];
    syncRunPoll();
  }

  function forgetBoxes(id) {
    Object.keys(runBoxes).forEach(function (k) { if (k.indexOf(runKey({ id: id }) + "|") === 0) delete runBoxes[k]; });
  }

  function dropRun(id) {
    state.runs = state.runs.filter(function (r) { return String(r.id) !== String(id); });
    delete state.fresh.runs[id];
    delete state.runOpen[id];
    delete state.runAct[id];
    delete state.runEvents[id];
    delete state.runAsk[id];
    delete state.runHist[id];
    delete state.runBusy[followKey({ id: id })];
    delete state.runMsg[followKey({ id: id })];
    state.runGone[id] = Date.now();
    forgetBoxes(id);
    syncRunPoll();
  }

  function mergeRuns(fetched) {
    var out = fetched.filter(function (r) {
      var gone = state.runGone[r.id];
      if (gone && Date.now() - gone < 30000) return false;
      delete state.runGone[r.id];
      return true;
    });
    Object.keys(state.fresh.runs).forEach(function (id) {
      var f = state.fresh.runs[id];
      var at = -1;
      out.forEach(function (r, i) { if (String(r.id) === id) at = i; });
      var caughtUp = at >= 0 && (Date.parse(out[at].updated_at) || 0) >= (Date.parse(f.row.updated_at) || 0);
      if (caughtUp || Date.now() - f.at > 30000) { delete state.fresh.runs[id]; return; }
      if (at >= 0) out[at] = f.row; else out.push(f.row);
    });
    return sortRuns(out);
  }

  // Reads only the runs (for the live update and the 8-second check). Draws again only when something changed.
  async function loadRuns() {
    if (state.loadingRuns) { state.runsAgain = true; return; }
    state.loadingRuns = true;
    try {
      var res = await sb.from("runs").select(RUN_COLUMNS).order("created_at", { ascending: false }).limit(50);
      if (!res.error) {
        var next = mergeRuns(res.data || []);
        var changed = JSON.stringify(next) !== JSON.stringify(state.runs);
        state.runs = next;
        syncRunPoll();
        if (changed) render();
        // v78: a run that just finished for a task waiting for its Google file.
        next.forEach(makeIfWanted);
      }
    } catch (_) { /* the next read tries again */ }
    state.loadingRuns = false;
    if (state.runsAgain) { state.runsAgain = false; loadRuns(); }
  }

  function loadRunsSoon() {
    clearTimeout(state.runTimer);
    state.runTimer = setTimeout(loadRuns, 250);
  }

  // While a run is waiting or working, read the runs every 8 seconds (the live update is the main way; this is the safety net).
  function syncRunPoll() {
    var active = state.runs.some(function (r) { return r.status === "queued" || r.status === "working"; });
    var want = started && active;
    if (want && !runPoll) runPoll = setInterval(function () { if (started && !document.hidden) loadRuns(); }, 8000);
    else if (!want && runPoll) { clearInterval(runPoll); runPoll = null; }
  }

  // ----- talking to run-control -----

  // One call. A second press while one is on its way does nothing. Returns true when it worked; otherwise the
  // function's own words are kept for the place that asked (state.runMsg[key]).
  async function runCall(key, action, body) {
    if (state.runBusy[key]) return false;
    state.runBusy[key] = action;
    delete state.runMsg[key];
    render();
    var ok = false;
    var words = RUN_FAIL;
    try {
      var res = await sb.functions.invoke("run-control", { body: body });
      var data = res && !res.error ? res.data : null;
      if (data && data.ok === true && (action === "discard" || (data.run && typeof data.run === "object"))) {
        ok = true;
        if (action === "discard") dropRun(body.run_id);
        else storeRun(data.run);
      } else {
        words = (await failureWords(res, RUN_FAIL)).words;
      }
    } catch (_) { /* told below */ }
    delete state.runBusy[key];
    if (!ok) state.runMsg[key] = words;
    render();
    return ok;
  }

  function trimmed(text) { return String(text || "").trim(); }

  // Writes (or rewrites) the plan of a task. `run` is its planned run, if it has one.
  function planTask(taskId, run, note) {
    state.planOpen[taskId] = true;
    var body = { action: "plan", task_id: taskId };
    if (trimmed(note)) body.note = trimmed(note);
    return runCall(run ? runKey(run) : taskKey(taskId), run ? "rewrite" : "plan", body);
  }

  async function startRun(run, text) {
    var body = { action: "start", run_id: run.id };
    // v78: a run that must end in a Google file is told how to write it.
    var wanted = run.task_id !== null && run.task_id !== undefined ? makeWanted()[run.task_id] : "";
    if (MAKE_FORMAT[wanted]) text = (trimmed(text) ? trimmed(text) + "\n\n" : "") + MAKE_FORMAT[wanted];
    if (trimmed(text)) body.instructions = trimmed(text).slice(0, 4000);
    if (await runCall(runKey(run), "start", body)) {
      if (run.task_id !== null && run.task_id !== undefined) delete state.planOpen[run.task_id];
      forgetBoxes(run.id);
      toast("Started. You can follow it in Work.");
      render();
    }
  }

  async function answerRun(run, text) {
    if (!trimmed(text)) return;
    if (await runCall(runKey(run), "answer", { action: "answer", run_id: run.id, text: trimmed(text) })) {
      forgetBoxes(run.id);
      render();
    }
  }

  async function askFollowUp(run, text) {
    if (!trimmed(text)) return;
    if (await runCall(followKey(run), "follow_up", { action: "follow_up", run_id: run.id, text: trimmed(text) })) {
      forgetBoxes(run.id);
      render();
    }
  }

  function stopRun(run) {
    return runCall(runKey(run), "stop", { action: "stop", run_id: run.id });
  }

  async function discardRun(run) {
    delete state.runAsk[run.id];
    if (await runCall(runKey(run), "discard", { action: "discard", run_id: run.id })) {
      if (run.task_id !== null && run.task_id !== undefined) delete state.planOpen[run.task_id];
      render();
    }
  }

  // ----- pieces shared by the plan panel and the Work card -----

  // A text box for a run, created once and moved into each new panel.
  function runBox(key, where, labelText, placeholder) {
    var id = key + "|" + where;
    var ta = runBoxes[id];
    if (!ta) {
      ta = document.createElement("textarea");
      ta.className = "run-text";
      ta.id = "run-text-" + (++runBoxCount);
      ta.rows = 3;
      ta.maxLength = 8000;
      ta.spellcheck = true;
      ta.addEventListener("input", function () { if (ta._refresh) ta._refresh(); });
      runBoxes[id] = ta;
    }
    ta.placeholder = placeholder || "";
    ta.setAttribute("aria-label", labelText);
    ta._refresh = null;
    return ta;
  }

  function boxWithLabel(parent, ta, text) {
    var lab = el("label", "owed-head", text);
    lab.htmlFor = ta.id;
    parent.appendChild(lab);
    parent.appendChild(ta);
  }

  // The steps of a plan or of a running run. Each carries its state in words for a screen reader.
  function stepsList(steps) {
    var ol = el("ol", "run-steps");
    steps.forEach(function (s, i) {
      var st = RUN_MARK[s.state] ? s.state : "todo";
      var li = el("li", "run-step is-" + st);
      li.appendChild(el("span", "run-mark", RUN_MARK[st] || (i + 1) + "."));
      if (RUN_MARK_WORDS[st]) li.appendChild(el("span", "run-sr", RUN_MARK_WORDS[st]));
      li.appendChild(el("span", "run-step-text", s.text));
      ol.appendChild(li);
    });
    return ol;
  }

  function planSteps(run) {
    return (Array.isArray(runPlan(run).steps) ? runPlan(run).steps : []).filter(function (s) { return s && typeof s.text === "string" && s.text.trim(); });
  }

  function bulletList(items) {
    var ul = el("ul", "run-list");
    items.forEach(function (t) { ul.appendChild(el("li", null, t)); });
    return ul;
  }

  // ----- the text a run writes -----
  // A small, strict reader for the light format the run result uses: "## " heading, "- " bullets, **bold**, [name](https://...).
  // It builds elements and text nodes only. Anything it does not know (HTML, other markdown, unbalanced marks) stays as text.

  // The words of a result without the marks, for search.
  function richPlain(text) {
    if (typeof text !== "string") return "";
    return text.replace(/\[([^\[\]]*)\]\(([^()\s]*)\)/g, "$1").replace(/\*\*/g, "").replace(/^(## |- )/gm, "");
  }

  function richLink(parent, label, url) {
    var href = httpsLink(String(url).trim());
    if (!href) { parent.appendChild(document.createTextNode(label)); return; }
    var a = linkTo(href, label, "rt-link");
    a.title = F.host(href);
    try {
      var u = new URL(href);
      if (u.hostname === "www.google.com" && u.pathname.indexOf("/maps") === 0) a.className = "rt-link rt-map";
    } catch (_) { /* no marker */ }
    parent.appendChild(a);
  }

  function richInline(parent, s, inBold) {
    var text = "";
    var flush = function () { if (text) { parent.appendChild(document.createTextNode(text)); text = ""; } };
    var i = 0;
    while (i < s.length) {
      var ch = s.charAt(i);
      if (ch === "*" && s.charAt(i + 1) === "*" && !inBold) {
        var end = s.indexOf("**", i + 2);
        if (end > i + 2) {
          flush();
          var strong = document.createElement("strong");
          richInline(strong, s.slice(i + 2, end), true);
          parent.appendChild(strong);
          i = end + 2;
          continue;
        }
      } else if (ch === "[") {
        var close = s.indexOf("]", i + 1);
        if (close > i + 1 && s.charAt(close + 1) === "(" && s.slice(i + 1, close).indexOf("[") < 0) {
          // The address runs to the matching ")" (an address may hold pairs of brackets) and holds no space.
          var depth = 1;
          var stop = close + 2;
          while (stop < s.length && depth > 0 && !/\s/.test(s.charAt(stop))) {
            if (s.charAt(stop) === "(") depth++;
            else if (s.charAt(stop) === ")") depth--;
            if (depth > 0) stop++;
          }
          if (depth === 0) {
            flush();
            richLink(parent, s.slice(i + 1, close), s.slice(close + 2, stop));
            i = stop + 1;
            continue;
          }
        }
      }
      text += ch;
      i++;
    }
    flush();
  }

  // Lines of one paragraph, with the line breaks kept.
  function richLines(parent, lines) {
    lines.forEach(function (line, n) {
      if (n) parent.appendChild(document.createElement("br"));
      richInline(parent, line, false);
    });
  }

  function renderRichText(text) {
    var frag = document.createDocumentFragment();
    if (typeof text !== "string" || !text) return frag;
    try {
      var lines = text.replace(/\r\n?/g, "\n").split("\n");
      var para = [];
      var list = null;
      var endPara = function () {
        if (para.length) { var p = document.createElement("p"); richLines(p, para); frag.appendChild(p); para = []; }
      };
      lines.forEach(function (raw) {
        var line = raw.replace(/\s+$/, "");
        if (!line.trim()) { endPara(); list = null; return; }
        if (line.indexOf("## ") === 0 && line.slice(3).trim()) {
          endPara(); list = null;
          var h = document.createElement("h4");
          h.className = "rt-h";
          richInline(h, line.slice(3).trim(), false);
          frag.appendChild(h);
        } else if (line.indexOf("- ") === 0 && line.slice(2).trim()) {
          endPara();
          if (!list) { list = document.createElement("ul"); list.className = "rt-list"; frag.appendChild(list); }
          var li = document.createElement("li");
          richInline(li, line.slice(2).trim(), false);
          list.appendChild(li);
        } else {
          list = null;
          para.push(line);
        }
      });
      endPara();
    } catch (_) {
      frag = document.createDocumentFragment();
      var p = document.createElement("p");
      p.textContent = text;
      frag.appendChild(p);
    }
    return frag;
  }

  function richBox(text, className) {
    var box = el("div", "rich " + (className || ""));
    box.appendChild(renderRichText(text));
    return box;
  }

  // The drafts a run wrote for you to send or paste yourself: each with its label, the whole text and Copy.
  function runDrafts(run) {
    return draftList(run.drafts);
  }

  function draftList(value) {
    return (Array.isArray(value) ? value : []).map(function (d) {
      var t = d && typeof d.text === "string" ? d.text : "";
      if (!t.trim()) return null;
      return { label: typeof d.label === "string" && d.label.trim() ? d.label.trim() : "Draft", text: t };
    }).filter(Boolean);
  }

  function draftsBlock(box, drafts, keyBase) {
    if (!drafts.length) return;
    box.appendChild(label("Drafts"));
    drafts.forEach(function (d, n) {
      var key = keyBase + ":" + n;
      var wrap = el("div", "run-draft");
      var head = el("div", "run-draft-head");
      head.appendChild(el("span", "run-draft-label", d.label));
      var pre = el("pre", "run-draft-text", d.text);
      var mark = state.copied[key];
      var copy = button(mark === "done" ? "Copied" : mark === "select" ? "Selected, now copy it" : "Copy", "btn", function () { copyDraft(key, pre, d.text); });
      copy.setAttribute("aria-label", "Copy draft: " + d.label);
      head.appendChild(copy);
      wrap.appendChild(head);
      wrap.appendChild(pre);
      box.appendChild(wrap);
    });
  }

  // One earlier answer: its date, what you asked, the result and its drafts.
  function earlierAnswer(run, entry, n) {
    var wrap = el("div", "run-earlier");
    var when = entry && typeof entry.finished_at === "string" ? noteDate(entry.finished_at) : "";
    wrap.appendChild(el("p", "run-earlier-head", when ? "Answer of " + when : "Earlier answer"));
    var asked = entry && typeof entry.asked === "string" ? entry.asked.trim() : "";
    if (asked) wrap.appendChild(el("blockquote", "run-asked", asked));
    var result = entry && typeof entry.result === "string" ? entry.result : "";
    if (result.trim()) wrap.appendChild(richBox(result, "run-result"));
    else wrap.appendChild(el("p", "fine", "It did not write a result."));
    draftsBlock(wrap, draftList(entry && entry.drafts), "rd:" + run.id + ":h" + n);
    return wrap;
  }

  function historyOf(run) {
    return (Array.isArray(run.history) ? run.history : []).filter(function (h) { return h && typeof h === "object"; });
  }

  function earlierFold(run, list) {
    var fold = el("details", "run-earlier-fold");
    fold.setAttribute("data-earlier", run.id);
    fold.appendChild(el("summary", null, "Earlier answers (" + list.length + ")"));
    var inner = foldIn(fold);
    list.forEach(function (h) { inner.appendChild(earlierAnswer(run, h, list.indexOf(h))); });
    fold.open = !!state.runHist[run.id];
    fold.addEventListener("toggle", function () {
      if (fold.open) state.runHist[run.id] = true; else delete state.runHist[run.id];
    });
    return fold;
  }

  // "Ask a follow-up": the suggestions as chips (they fill the box, they send nothing), the box and Ask.
  function followUpBlock(box, run) {
    var key = followKey(run);
    var busy = !!state.runBusy[key];
    var wrap = el("div", "run-follow");
    wrap.setAttribute("data-follow", run.id);
    var ta = runBox(runKey(run), "followup", "Ask a follow-up", "What should it look at next, or change?");
    wrap.appendChild(el("p", "owed-head", "Ask a follow-up"));
    var ideas = textList(run.follow_ups).slice(0, 6);
    if (ideas.length) {
      var chips = el("div", "run-ideas");
      ideas.forEach(function (t) {
        var c = button(t, "chip idea", function () {
          ta.value = t;
          if (ta._refresh) ta._refresh();
          ta.focus();
        });
        c.disabled = busy;
        chips.appendChild(c);
      });
      wrap.appendChild(chips);
    }
    ta.readOnly = busy;
    wrap.appendChild(ta);
    runStatusLine(wrap, key);
    var ask = button("Ask", "primary", function () { askFollowUp(run, ta.value); });
    var refresh = function () { ask.disabled = busy || !trimmed(ta.value); };
    ta._refresh = refresh;
    refresh();
    var actions = el("div", "actions");
    actions.appendChild(ask);
    wrap.appendChild(actions);
    box.appendChild(wrap);
  }

  // What the plan says: summary, steps, what it will look at, what you get, and what it cannot do.
  function planBody(box, run) {
    var plan = runPlan(run);
    var size = RUN_SIZE[plan.complexity];
    if (size) {
      var tags = el("p", "run-tags");
      tags.appendChild(el("span", "kind", size));
      box.appendChild(tags);
    }
    if (typeof plan.summary === "string" && plan.summary.trim()) box.appendChild(el("p", "gist pre", plan.summary.trim()));
    var steps = planSteps(run);
    if (steps.length) { box.appendChild(label("Steps")); box.appendChild(stepsList(steps)); }
    var reads = textList(plan.reads);
    if (reads.length) { box.appendChild(label("It will look at")); box.appendChild(bulletList(reads)); }
    var gets = textList(plan.produces);
    if (gets.length) { box.appendChild(label("You get")); box.appendChild(bulletList(gets)); }
    var cannot = textList(plan.cannot);
    if (cannot.length) {
      var warn = el("div", "run-cannot");
      warn.setAttribute("role", "note");
      warn.appendChild(el("p", "owed-head", "It cannot do this part"));
      warn.appendChild(bulletList(cannot));
      box.appendChild(warn);
    }
  }

  // The line that says what is on its way, or what went wrong, for one key.
  function runStatusLine(box, key) {
    var busy = state.runBusy[key];
    if (busy) {
      var p = el("p", "run-busy", RUN_BUSY[busy] || "Working...");
      p.setAttribute("role", "status");
      box.appendChild(p);
    } else if (state.runMsg[key]) {
      var e = el("p", "error run-error", state.runMsg[key]);
      e.setAttribute("role", "alert");
      box.appendChild(e);
    }
  }

  // Discard with a second click: "Discard", then "Discard this run?" with a confirm button.
  function discardControl(run, actions, busy) {
    if (state.runAsk[run.id] && !busy) {
      actions.appendChild(el("span", "note-ask", "Discard this run?"));
      actions.appendChild(button("Yes, discard", "btn", function () { discardRun(run); }));
      actions.appendChild(button("Keep", "btn subtle", function () { delete state.runAsk[run.id]; render(); }));
      return;
    }
    var d = button("Discard", "btn subtle", function () { state.runAsk[run.id] = true; render(); });
    d.disabled = !!busy;
    actions.appendChild(d);
  }

  // For a planned run: the box for corrections, Start, Rewrite plan and Discard. One function for the task's plan
  // panel and the Work card. `withStop` adds Stop (Work card only).
  function plannedControls(box, run, where, withStop) {
    var key = runKey(run);
    var busy = state.runBusy[key];
    var ta = runBox(key, where, "Add or correct anything", "Anything it should do differently, or know before it starts");
    boxWithLabel(box, ta, "Add or correct anything");
    ta.readOnly = !!busy;
    runStatusLine(box, key);
    var actions = el("div", "actions");
    var go = button("Start", "primary", function () { startRun(run, ta.value); });
    go.disabled = !!busy;
    actions.appendChild(go);
    if (run.task_id !== null && run.task_id !== undefined) {
      var again = button("Rewrite plan", "btn", function () { planTask(run.task_id, run, ta.value); });
      again.disabled = !!busy;
      actions.appendChild(again);
    }
    discardControl(run, actions, busy);
    if (withStop) {
      var stop = button("Stop", "btn subtle", function () { stopRun(run); });
      stop.disabled = !!busy;
      actions.appendChild(stop);
    }
    box.appendChild(actions);
  }

  // ----- the plan on a task -----

  function planPanelShown(task) {
    if (activeRunOf(task.id) || !state.planOpen[task.id]) return false;
    return !!plannedRunOf(task.id) || !!state.runBusy[taskKey(task.id)] || !!state.runMsg[taskKey(task.id)];
  }

  // The button on a task: "Plan", "Show plan" when a plan is already written, "Open run" while the Desk is on it.
  function planControl(task, className) {
    var live = activeRunOf(task.id);
    var planned = plannedRunOf(task.id);
    var b;
    if (live) {
      b = button("Open run", className, function () { goToRun(live); });
    } else {
      if (planPanelShown(task)) return null;
      b = button(planned ? "Show plan" : "Plan", className, function () {
        if (planned) { state.planOpen[task.id] = true; render(); } else planTask(task.id, null, "");
      });
    }
    b.setAttribute("data-plan", taskKey(task.id));
    return b;
  }

  function planPanel(task, where) {
    if (!planPanelShown(task)) return null;
    var run = plannedRunOf(task.id);
    var panel = el("div", "fold-body start-panel run-plan");
    panel.setAttribute("data-plan-panel", taskKey(task.id));
    panelSourceNodes("task", task.id, false).forEach(function (n) { panel.appendChild(n); });
    if (!run) {
      // The first plan is being written, or it failed.
      var key = taskKey(task.id);
      runStatusLine(panel, key);
      if (!state.runBusy[key]) {
        var actions = el("div", "actions");
        actions.appendChild(button("Try again", "btn", function () { planTask(task.id, null, ""); }));
        actions.appendChild(button("Close", "btn subtle", function () { delete state.planOpen[task.id]; delete state.runMsg[key]; render(); }));
        panel.appendChild(actions);
      }
      return boxPanel(panel, where);
    }
    planBody(panel, run);
    plannedControls(panel, run, where, false);
    if (!state.runBusy[runKey(run)]) {
      var foot = el("div", "actions");
      foot.appendChild(button("Hide", "btn subtle", function () { delete state.planOpen[task.id]; render(); }));
      panel.appendChild(foot);
    }
    return boxPanel(panel, where);
  }

  // Jumps to a run in Work and opens it.
  function goToRun(run) {
    clearSearch();
    state.view = "work";
    if (state.filter !== "all" && state.filter !== run.space) {
      state.filter = "all";
      writePref("desk.space", "all");
    }
    state.runOpen[run.id] = true;
    markSeen(run.id);
    render();
    var card = onPage('[data-run="' + run.id + '"]');
    window.scrollTo(0, 0);
    if (!card) return;
    markSpot(function () { return onPage('[data-run="' + run.id + '"]'); });
  }

  // ----- Work -----

  // The activity of a run, read when its fold is first opened (again only if the run moved on while it was working).
  async function ensureEvents(run, force) {
    var cur = state.runEvents[run.id];
    if (cur && cur.loading) return;
    if (cur && !cur.error) {
      if (!RUN_ACTIVE[run.status] || cur.stamp === run.updated_at) return;
    } else if (cur && !force) {
      return;
    }
    var entry = { rows: cur ? cur.rows : null, loading: true, error: "", stamp: run.updated_at };
    state.runEvents[run.id] = entry;
    try {
      var res = await sb.from("run_events").select("id, run_id, at, kind, text, model, cost_usd").eq("run_id", run.id).order("id", { ascending: true }).limit(200);
      if (res.error) entry.error = "The activity could not be loaded.";
      else entry.rows = res.data || [];
    } catch (_) {
      entry.error = "The activity could not be loaded.";
    }
    entry.loading = false;
    render();
  }

  function activityFold(run) {
    var fold = el("details", "run-activity");
    fold.appendChild(el("summary", null, "Activity"));
    var inner = foldIn(fold);
    var cur = state.runEvents[run.id];
    if (!cur || (cur.loading && !cur.rows)) {
      var wait = el("p", "fine", "Loading...");
      wait.setAttribute("role", "status");
      inner.appendChild(wait);
    } else if (cur.error) {
      var bad = el("p", "error", cur.error);
      bad.setAttribute("role", "alert");
      inner.appendChild(bad);
    } else if (!cur.rows.length) {
      inner.appendChild(el("p", "empty", "Nothing yet."));
    } else {
      var ul = el("ul", "run-events");
      cur.rows.forEach(function (ev) {
        var li = el("li", "run-event run-ev-" + (typeof ev.kind === "string" ? ev.kind.replace(/[^a-z_]/g, "") : "note"));
        li.appendChild(el("span", "run-ev-time", eventTime(ev.at)));
        li.appendChild(el("span", "run-ev-text", ev.text === null || ev.text === undefined ? "" : String(ev.text)));
        ul.appendChild(li);
      });
      inner.appendChild(ul);
    }
    fold.open = !!state.runAct[run.id];
    fold.addEventListener("toggle", function () {
      if (fold.open) { state.runAct[run.id] = true; ensureEvents(run, true); } else delete state.runAct[run.id];
    });
    if (state.runAct[run.id]) ensureEvents(run, false);
    return fold;
  }

  // What the card shows when you open it.
  function runDetails(run) {
    var box = el("div", "run-open");
    var key = runKey(run);
    var busy = state.runBusy[key] || state.runBusy[followKey(run)];
    var steps = planSteps(run);
    var history = historyOf(run);
    var following = RUN_ACTIVE[run.status] && history.length > 0;
    if (following) {
      box.appendChild(label("The answer you are following up on"));
      box.appendChild(earlierAnswer(run, history[history.length - 1], history.length - 1));
    }
    if (run.status === "planned") {
      planBody(box, run);
    } else if (steps.length) {
      box.appendChild(label("Steps"));
      box.appendChild(stepsList(steps));
    }

    if (run.status === "needs_you") {
      var q = run.pending && run.pending.kind === "question" && typeof run.pending.text === "string" ? run.pending.text.trim() : "";
      box.appendChild(label("It is asking you"));
      box.appendChild(el("p", "gist pre run-question", q || "It is waiting for you."));
      var ta = runBox(key, "work", "Your answer", "Write your answer");
      boxWithLabel(box, ta, "Your answer");
      ta.readOnly = !!busy;
      runStatusLine(box, key);
      var answer = button("Answer", "primary", function () { answerRun(run, ta.value); });
      var refresh = function () { answer.disabled = !!busy || !trimmed(ta.value); };
      ta._refresh = refresh;
      refresh();
      var ask = el("div", "actions");
      ask.appendChild(answer);
      box.appendChild(ask);
    }

    var result = typeof run.result === "string" ? run.result : "";
    if (run.status === "failed") {
      box.appendChild(label("What went wrong"));
      box.appendChild(el("p", "error run-error pre", trimmed(run.error) || "It stopped without saying why."));
    }
    if (result.trim()) {
      box.appendChild(label(run.status === "done" ? "Result" : "What it had so far"));
      box.appendChild(richBox(result, "gist run-result"));
    }
    draftsBlock(box, runDrafts(run), "rd:" + run.id);
    makeButtons(box, run);
    var flags = textList(run.flags);
    if (flags.length) { box.appendChild(label("Check these")); box.appendChild(bulletList(flags)); }
    var links = (Array.isArray(run.outputs) ? run.outputs : []).map(function (o) {
      var href = o && typeof o.url === "string" ? httpsLink(o.url.trim()) : null;
      return href ? { href: href, label: typeof o.label === "string" && o.label.trim() ? o.label.trim() : F.host(href) } : null;
    }).filter(Boolean);
    if (links.length) {
      box.appendChild(label("Links"));
      var chips = el("p", "plan-links");
      links.forEach(function (l) { chips.appendChild(linkTo(l.href, l.label + " ↗", "chip")); });
      box.appendChild(chips);
    }
    if (trimmed(run.instructions)) {
      box.appendChild(label("What you told it"));
      box.appendChild(el("p", "gist pre", run.instructions));
    }

    if (run.status === "done") followUpBlock(box, run);
    var older = following ? history.slice(0, -1) : history;
    if (older.length) box.appendChild(earlierFold(run, older));
    box.appendChild(activityFold(run));

    if (run.status === "planned") {
      plannedControls(box, run, "work", true);
    } else {
      if (run.status !== "needs_you") runStatusLine(box, key);
      var actions = el("div", "actions");
      if (RUN_ACTIVE[run.status]) {
        var stop = button("Stop", "btn subtle", function () { stopRun(run); });
        stop.disabled = !!busy;
        actions.appendChild(stop);
      } else {
        discardControl(run, actions, busy);
      }
      box.appendChild(actions);
    }
    return box;
  }

  // The status of a run as state text: what needs you is red, what is going on is plain, what is over is quiet.
  function runState(run) {
    var tone = run.status === "needs_you" || run.status === "failed" ? "now" : run.status === "done" || run.status === "stopped" ? "quiet" : "";
    return stateText(RUN_STATUS[run.status] || String(run.status), tone, "run-st run-st-" + run.status);
  }

  // A run as a row: the title and its current step, the status, the cost and the time. Opening it shows everything.
  function runCard(run) {
    var isOpen = !!state.runOpen[run.id];
    var finished = !RUN_ACTIVE[run.status] && run.status !== "planned";
    var r = makeRow("article", "card run run-" + run.status + (run.status === "done" || run.status === "stopped" ? " is-quiet" : ""), run.space);
    var node = r.node;
    node.setAttribute("data-run", run.id);
    var title = button(run.title || "Untitled run", "title row-title", function () {});
    r.main.appendChild(title);
    var step = (run.status === "working" || run.status === "queued") && trimmed(run.current_step) ? el("span", "run-step-line", trimmed(run.current_step)) : null;
    var secs = finished ? took(run) : "";
    rowSub(r, [isNewRun(run) ? newMark() : null, step, secs ? el("span", "run-took", "took " + secs) : null]);
    r.state.appendChild(runState(run));
    var when = finished ? run.finished_at : run.updated_at;
    if (when) r.date.appendChild(el("span", "when-ago", ago(when)));
    var cost = el("span", "run-cost", money(run.cost_usd));
    cost.setAttribute("aria-label", "Cost " + money(run.cost_usd));
    r.count.appendChild(cost);
    rowOpens(r, title, isOpen, function () {
      if (state.runOpen[run.id]) delete state.runOpen[run.id]; else { state.runOpen[run.id] = true; markSeen(run.id); }
      render();
      var t = onPage('[data-run="' + run.id + '"] .row-title');
      if (t) t.focus({ preventScroll: true });
    });
    if (isOpen) {
      var box = el("div", "fold-body run-fold");
      box.appendChild(runDetails(run));
      node.appendChild(box);
    }
    return node;
  }

  // The Work view; returns how many runs it shows.
  function renderWork() {
    var list = $("list-work");
    list.textContent = "";
    var mine = state.runs.filter(inFilter);
    var now = new Date();
    var month = mine.filter(function (r) {
      var d = new Date(r.created_at);
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    });
    var cost = 0;
    month.forEach(function (r) { cost += Number(r.cost_usd) || 0; });
    $("work-month").textContent = "This month: " + money(cost) + " across " + month.length + (month.length === 1 ? " run" : " runs");

    var shown = needles.length ? mine.filter(function (r) { return hit(runParts(r)); }) : mine;
    var newestFirst = function (a, b) { return (Date.parse(b.updated_at) || 0) - (Date.parse(a.updated_at) || 0); };
    // A failed run needs you too: it comes after the runs that are asking you something.
    var needs = shown.filter(function (r) { return r.status === "needs_you"; }).sort(newestFirst)
      .concat(shown.filter(function (r) { return r.status === "failed"; }).sort(newestFirst).slice(0, 20));
    var rank = { working: 0, queued: 1, planned: 2 };
    var going = shown.filter(function (r) { return rank[r.status] !== undefined; }).sort(function (a, b) {
      return rank[a.status] - rank[b.status] || newestFirst(a, b);
    });
    var done = shown.filter(function (r) { return r.status === "done" || r.status === "stopped"; }).sort(function (a, b) {
      return (Date.parse(b.finished_at || b.updated_at) || 0) - (Date.parse(a.finished_at || a.updated_at) || 0);
    }).slice(0, 20);
    var group = function (id, level, name, rows) {
      if (!rows.length) return;
      var g = attnGroup(level, name, rows.length, "work");
      g.box.setAttribute("data-group", id);
      rows.forEach(function (r) { g.body.appendChild(runCard(r)); });
      list.appendChild(g.box);
    };
    group("needs", "needs", "Needs you", needs);
    group("going", "active", "In progress", going);
    group("done", "quiet", "Finished", done);
    var count = needs.length + going.length + done.length;
    if (!count && !needles.length) list.appendChild(el("p", "empty", "Nothing is running. Press Plan on a task to have the Desk do it in the background."));
    return count;
  }

  // ----- Today -----

  // Runs that need you or are on their way, and runs that finished in the last 24 hours that you have not opened yet.
  function coverRuns() {
    var cutoff = Date.now() - DAY;
    var rank = { needs_you: 0, working: 1, queued: 2 };
    return state.runs.filter(function (r) {
      if (!inFilter(r) || !hit(runParts(r))) return false;
      if (RUN_ACTIVE[r.status]) return true;
      if (r.status !== "done" && r.status !== "failed") return false;
      return (Date.parse(r.finished_at || r.updated_at) || 0) >= cutoff && !state.runSeen[r.id];
    }).sort(function (a, b) {
      var ra = rank[a.status] === undefined ? 3 : rank[a.status];
      var rb = rank[b.status] === undefined ? 3 : rank[b.status];
      return ra - rb || (Date.parse(b.updated_at) || 0) - (Date.parse(a.updated_at) || 0);
    });
  }

  function renderCoverWork() {
    var box = $("cv-work");
    var rows = coverRuns();
    box.hidden = !rows.length;
    box.textContent = "";
    if (!rows.length) return 0;
    var blk = coverBlock("cv-work", "Work in progress", rows.length, "All work", "work");
    var needs = rows.filter(function (r) { return r.status === "needs_you" || r.status === "failed"; }).length;
    coverNeeds(blk, needs > 0);
    rows.slice(0, 6).forEach(function (r) {
      var row = makeRow("div", "cv-run" + (r.status === "done" || r.status === "stopped" ? " is-quiet" : ""), r.space);
      row.node.setAttribute("data-cover-run", r.id);
      row.main.appendChild(button(r.title || "Untitled run", "ref cv-ref row-title", function () { goToRun(r); }));
      rowSub(row, [r.status === "working" && trimmed(r.current_step) ? el("span", "cv-step", trimmed(r.current_step)) : null]);
      row.state.appendChild(runState(r));
      row.date.appendChild(el("span", "when-ago", ago(r.finished_at || r.updated_at)));
      blk.body.appendChild(row.node);
    });
    return Math.min(rows.length, 6);
  }

  // ---------- Data ----------

  function index(rows, keyOf) {
    var out = {};
    (rows || []).forEach(function (r) { out[keyOf(r)] = r; });
    return out;
  }

  var ITEM_COLUMNS = "id, space, lane, status, title, summary, reason, urgency, created_at, closed_at, closed_by, snooze_until, owed_to, due_on, origin, kind, theme, quote, source_label, source_url, meeting_on, sources, messages(source, channel_id, channel_type, thread_ts, ts, author_id, author_name, author_is_me, subject, body, occurred_at)";

  // The items that tasks were made from and that the main list does not hold (closed, or older than it reaches), so an
  // opened task can show the message it came from. One query for the ids not already in hand, in chunks of 100. Items
  // fetched before are kept; an item that is in the main list is read from there. Extra: if it fails, the page loads without.
  async function loadSourceItems(tasks, items) {
    var have = {};
    items.forEach(function (i) { have[i.id] = true; });
    var kept = {};
    var missing = [];
    var seen = {};
    tasks.forEach(function (t) {
      var id = t.source_item_id;
      if (id === null || id === undefined || have[id] || seen[id]) return;
      seen[id] = true;
      if (state.sourceItems[id]) kept[id] = state.sourceItems[id]; else missing.push(id);
    });
    for (var i = 0; i < missing.length; i += 100) {
      try {
        var res = await sb.from("items").select(ITEM_COLUMNS).in("id", missing.slice(i, i + 100));
        if (res.error) break;
        (res.data || []).forEach(function (r) { kept[r.id] = r; });
      } catch (_) {
        break;
      }
    }
    return kept;
  }

  async function load() {
    // A request that arrives while a load is running is not dropped: it runs right after,
    // so the page never settles on data fetched before the latest change.
    if (state.loading) { state.loadAgain = true; return; }
    state.loading = true;
    try {
      var since = new Date(Date.now() - DAY).toISOString();
      var results = await Promise.all([
        sb.from("items")
          .select(ITEM_COLUMNS)
          .or('status.in.(open,snoozed),closed_at.gte."' + since + '"')
          .order("created_at", { ascending: false })
          .limit(500),
        sb.from("channels").select("space, slack_channel_id, name, kind").limit(5000),
        sb.from("accounts").select("space, slack_url, slack_user_id, slack_team_id, email"),
        sb.from("tasks")
          .select("id, space, project_id, title, notes, context, links, steps, related, repeat, horizon, urgent, status, due_on, source_item_id, slips, first_due_on, created_at, done_at, est_minutes, deadline_hard, start_on, auto_schedule, pinned_at, asked_by, sources, projects(name)")
          .or('status.eq.open,and(status.eq.done,done_at.gte."' + since + '")')
          .order("created_at", { ascending: true })
          .limit(1000),
        sb.from("projects").select("id, space, name, kind, parent_id, open_now, is_plan, what, stage, depends_on, next_step, target_on, people, tools, links, standing, review, reviewed_at, updated_at").eq("status", "active").order("name").limit(1000),
        // From the start of today (a little earlier, so all-day events dated in another time zone are not missed).
        sb.from("meetings")
          .select("id, space, event_id, title, starts_at, ends_at, all_day, status, my_response, join_url, event_url, location, organizer, attendees, recurring_event_id, brief, owed, prep, prepped_at, my_notes, my_notes_at")
          .gte("starts_at", new Date(dayStart(new Date()) - 14 * 60 * 60 * 1000).toISOString())
          .neq("status", "cancelled")
          .order("starts_at", { ascending: true })
          .limit(200),
        sb.from("notes")
          .select("id, space, project_id, body, pinned, created_at, updated_at")
          .order("created_at", { ascending: false })
          .limit(500),
        sb.from("cover_reviews").select("space, review, points, written_at"),
        sb.from("starts").select(START_COLUMNS),
        sb.from("runs").select(RUN_COLUMNS).order("created_at", { ascending: false }).limit(50),
        sb.from("quick_links").select(LINK_COLS).order("space", { ascending: true }).order("position", { ascending: true }).order("id", { ascending: true }),
        sb.from("project_changes").select(CHANGE_COLS).gte("changed_on", localDay(new Date(Date.now() - CHANGE_DAYS * DAY)))
          .order("changed_on", { ascending: false }).order("created_at", { ascending: false }).limit(400),
        sb.from("key_dates").select(KD_COLS)
          .or('status.in.(proposed,open),and(status.eq.done,done_at.gte."' + new Date(Date.now() - KD_DONE_DAYS * DAY).toISOString() + '")')
          .order("on_date", { ascending: true }).limit(1000),
        loadReactions(), // extra, and never rejects
        sb.from("call_followups").select(CALL_COLS)
          .or('meeting_on.gte.' + localDay(new Date(Date.now() - CALL_DAYS * DAY)) + ',created_at.gte."' + new Date(Date.now() - CALL_DAYS * DAY).toISOString() + '"')
          .order("meeting_on", { ascending: false }).limit(100),
        sb.from("planner_settings").select("windows, days, block_minutes, block_project, buffer_minutes, holds").limit(1),
      ]);
      var failed = results.slice(0, 9).filter(function (r) { return r.error; })[0];
      if (failed) throw new Error(failed.error.message);

      state.channels = index(results[1].data, function (c) { return c.space + ":" + c.slack_channel_id; });
      state.accounts = index(results[2].data, function (a) { return a.space; });
      state.tasks = results[3].data || [];
      state.projects = results[4].data || [];
      state.meetings = mergeMeetNotes(mergePreps(results[5].data || []));
      // A note you just saved stays on screen until the database has it.
      state.notes = (results[6].data || []).concat(state.notes.filter(function (n) { return n.pending; }));
      state.covers = mergeCovers(results[7].data || []);
      state.starts = mergeStarts(results[8].data || []);
      // The runs are extra: if they cannot be read the rest of the Desk still loads, with the runs it had.
      if (!results[9].error) state.runs = mergeRuns(results[9].data || []);
      // The links are extra too: if they cannot be read the rest of the Desk still loads.
      if (!results[10].error) state.links = results[10].data || [];
      else if (state.view === "links") notice("The links could not be read: " + results[10].error.message);
      // The change log is extra too.
      if (!results[11].error) state.changes = results[11].data || [];
      else if (state.view === "projects") notice("The changes could not be read: " + results[11].error.message);
      // The key dates are extra too.
      if (!results[12].error) state.keyDates = results[12].data || [];
      else if (state.view === "today" || state.view === "projects") notice("The reminders could not be read: " + results[12].error.message);
      // The reactions are extra too: with none readable, only the ones confirmed in this page session show.
      state.reacted = mergeReactions(results[13] || {});
      // The follow-ups after your calls are extra too.
      if (!results[14].error) state.followups = mergeFollowups(results[14].data || []);
      else if (state.view === "today") notice("The follow-ups after your calls could not be read: " + results[14].error.message);
      // Your working hours are extra too: without them the plan uses the usual ones.
      if (!results[15].error && results[15].data && results[15].data[0]) state.planSettings = results[15].data[0];
      else if (results[15].error && state.view === "week") notice("Your working hours could not be read: " + results[15].error.message);
      syncRunPoll();
      var items = results[0].data || [];
      var fetched = await loadSourceItems(state.tasks, items);
      state.sourceItems = fetched;
      state.people = await loadPeople(items.concat(Object.keys(fetched).map(function (k) { return fetched[k]; })));
      announceNew(items);
      state.items = items;

      // The owner can always see the two workspace rows; nobody else can see any.
      if (!(results[2].data || []).length) { notice("This sign-in does not have access to the Desk.", true); recheckStep(); }
      else if (state.noticeFromLoad) notice("");
      render();
      $("updated").textContent = "Updated " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) + " · version " + VERSION;
    } catch (err) {
      var why = err && err.message ? String(err.message) : "unknown error";
      // The sign-in token ran out while the page was in the background: renew it and load again straight away.
      if (/jwt|token is expired|invalid claim/i.test(why) && !state.renewing && typeof sb.auth.refreshSession === "function") {
        state.renewing = true;
        notice("Renewing your sign-in.", true);
        sb.auth.refreshSession().then(function (r) {
          state.renewing = false;
          if (r && r.error) {
            notice("Your sign-in has expired. Sign in again.", true);
            sb.auth.signOut();
          } else {
            listen();
            load();
          }
        }, function () {
          state.renewing = false;
          notice("Could not renew your sign-in. Check your connection; the Desk will try again.", true);
        });
      } else if (!state.renewing) {
        notice("Could not load the Desk: " + why + ". Retrying.", true);
      }
    } finally {
      state.loading = false;
      if (state.loadAgain) {
        state.loadAgain = false;
        load();
      }
    }
  }

  // Names for the authors and for everyone mentioned in the Slack messages on the page.
  async function loadPeople(items) {
    var ids = {};
    items.forEach(function (item) {
      var m = item.messages || {};
      if (m.source === "gmail") return;
      if (m.author_id) ids[m.author_id] = true;
      var re = /<@([A-Z0-9]+)/g, hit;
      while ((hit = re.exec(String(m.body || "")))) ids[hit[1]] = true;
    });
    var list = Object.keys(ids);
    var out = {};
    // The key people are always loaded, even when none of them wrote anything on the page.
    var keysAsked = sb.from("people").select("space, slack_user_id, name, is_vip, is_key").eq("is_key", true); // runs alongside the rest
    for (var i = 0; i < list.length; i += 150) {
      var res = await sb.from("people").select("space, slack_user_id, name, is_vip, is_key").in("slack_user_id", list.slice(i, i + 150));
      if (res.error) throw new Error(res.error.message);
      (res.data || []).forEach(function (p) { out[p.space + ":" + p.slack_user_id] = p; });
    }
    var keys = await keysAsked;
    if (keys.error) throw new Error(keys.error.message);
    (keys.data || []).forEach(function (p) { out[p.space + ":" + p.slack_user_id] = p; });
    return out;
  }

  function reloadSoon() {
    clearTimeout(state.reloadTimer);
    state.reloadTimer = setTimeout(load, 250);
  }

  async function act(id, action, at) {
    var item = state.items.filter(function (i) { return i.id === id; })[0];
    var saving = sb.rpc("set_item_state", { p_item: id, p_action: action, p_until: at || null }); // saved at once
    var closing = action === "done" || action === "dismiss";
    if (item && closing) {
      var label = action === "dismiss" ? "Dismissed" : item.kind === "decision" ? "✓ Noted" : "✓ Done";
      await leave(onPage('[data-item="' + id + '"]'), label, action === "done" ? "ok" : "dismissed");
    }
    // Show the change without waiting for fresh data.
    if (item) {
      if (closing) {
        item.status = action === "done" ? "done" : "dismissed";
        item.closed_by = "user";
        item.closed_at = new Date().toISOString();
        item.snooze_until = null;
      } else if (action === "snooze") {
        item.status = "snoozed";
        item.snooze_until = at;
      } else if (action === "reopen") {
        item.status = "open";
        item.closed_by = null;
        item.closed_at = null;
        item.snooze_until = null;
      }
      render();
    }
    var res = await saving;
    if (res.error) {
      notice("That did not save: " + res.error.message);
    } else if (action !== "reopen") {
      var said = action === "dismiss" ? "Dismissed." : action === "snooze" ? "Back " + until(at) + "." : item && item.kind === "decision" ? "Noted." : "Marked done.";
      toast(said, function () { act(id, "reopen"); });
    }
    await load();
  }

  // ---------- Live updates ----------

  function setLive(text, ok) {
    var n = $("live");
    n.textContent = text;
    n.className = "live" + (ok ? " ok" : "");
  }

  function listen() {
    if (state.channel) sb.removeChannel(state.channel);
    state.channel = sb.channel("desk-items")
      .on("postgres_changes", { event: "*", schema: "public", table: "items" }, reloadSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, reloadSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "meetings" }, reloadSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "projects" }, reloadSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "project_changes" }, function () { state.log = {}; reloadSoon(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "key_dates" }, reloadSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "notes" }, reloadSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "quick_links" }, reloadSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "cover_reviews" }, reloadSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "call_followups" }, reloadSoon)
      .on("postgres_changes", { event: "*", schema: "public", table: "runs" }, loadRunsSoon)
      .subscribe(function (status) {
        if (status === "SUBSCRIBED") { setLive("Live", true); reloadSoon(); }
        else setLive("Reconnecting", false);
      });
  }

  // ---------- Alerts while this page is open ----------

  function alertsUsable() {
    return "Notification" in window;
  }

  function refreshAlertsButton() {
    var b = $("alerts");
    b.hidden = !alertsUsable() || Notification.permission !== "default";
    // The foot of the page always says where alerts stand, and lets you try one.
    var f = $("alerts-state");
    if (!f) return;
    var p = alertsUsable() ? Notification.permission : "none";
    f.textContent = p === "granted" ? "Alerts: on (send a test)" : p === "denied" ? "Alerts: blocked (how to fix)" : p === "default" ? "Alerts: off (turn on)" : "Alerts: not available here";
    f.disabled = p === "none";
  }

  // ----- The chime: the Desk's own short sound with an alert, since a browser may show its notifications silently -----
  // A browser only lets a page make sound after you have clicked or typed in it once, so the sound is made ready
  // at your first click or key in the Desk and stays ready for the reminders that come later.

  var chimeCtx = null;

  function chimeOn() { return readPref("desk.chime", "on") !== "off"; }

  function chimeReady() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      if (!chimeCtx) chimeCtx = new AC();
      if (chimeCtx.state === "suspended") chimeCtx.resume();
    } catch (_) { return null; }
    return chimeCtx;
  }

  // Two soft notes, about half a second in all.
  function chime() {
    if (!chimeOn()) return;
    var ctx = chimeReady();
    if (!ctx) return;
    try {
      var t0 = ctx.currentTime + 0.02;
      [[660, 0], [880, 0.18]].forEach(function (n) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = n[0];
        gain.gain.setValueAtTime(0.0001, t0 + n[1]);
        gain.gain.exponentialRampToValueAtTime(0.18, t0 + n[1] + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n[1] + 0.32);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0 + n[1]);
        osc.stop(t0 + n[1] + 0.34);
      });
    } catch (_) { /* no sound here */ }
  }

  function refreshChimeButton() {
    var b = $("chime-state");
    if (b) b.textContent = "Chime: " + (chimeOn() ? "on" : "off");
  }

  function alertsClicked() {
    if (!alertsUsable()) return;
    var p = Notification.permission;
    if (p === "default") { Notification.requestPermission().then(function () { refreshAlertsButton(); if (Notification.permission === "granted") alertsClicked(); }); return; }
    if (p === "denied") {
      notice("This browser is blocking alerts from the Desk. Click the icon at the left of the address bar, open the site's settings and set Notifications to Allow, then load the page again.");
      return;
    }
    try {
      chime();
      new Notification("Test from the Desk", { body: "Alerts work in this browser. If no banner appeared, allow notifications for your browser in your computer's settings (on a Mac: System Settings, Notifications) and check that Do Not Disturb or a Focus is off.", tag: "desk-test" });
      toast("A test alert was sent. If you saw no banner, your computer is holding it back: check the notification settings for your browser, and Do Not Disturb.", null);
    } catch (_) {
      notice("This browser could not show an alert. On a phone, alerts need the Desk installed to the home screen.");
    }
  }

  // ----- Reminders for meetings and planned tasks, while the Desk is open in a tab -----
  // A meeting: ten minutes before, and again as it starts. A task: as its planned time starts. Each is said once,
  // in whichever tab gets there first (what was said is kept in this browser for a day).

  var ALERTED_KEY = "desk.alerted";
  var REMIND_SOON = 10 * 60 * 1000;
  var REMIND_NOW = 90 * 1000;      // "starting": from a minute and a half before (a tab in the background is only woken about once a minute)
  var REMIND_LATE = 3 * 60 * 1000; // and no later than three minutes after

  function alertedMap() {
    var map;
    try { map = JSON.parse(localStorage.getItem(ALERTED_KEY) || "{}"); } catch (_) { map = {}; }
    if (!map || typeof map !== "object") map = {};
    var cut = Date.now() - DAY;
    Object.keys(map).forEach(function (k) { if (!(map[k] > cut)) delete map[k]; });
    return map;
  }

  function sayOnce(key, title, body, onClick) {
    var map = alertedMap();
    if (map[key]) return false;
    map[key] = Date.now();
    try { localStorage.setItem(ALERTED_KEY, JSON.stringify(map)); } catch (_) { /* private mode: it may be said again after a reload */ }
    try {
      chime();
      var n = new Notification(title, { body: body, tag: "desk-" + key });
      n.onclick = function () { try { window.focus(); } catch (_) { /* not allowed here */ } if (onClick) onClick(); n.close(); };
    } catch (_) { return false; }
    return true;
  }

  function remindTick() {
    if (!started || !alertsUsable() || Notification.permission !== "granted") return;
    var now = Date.now();
    planMeetings().forEach(function (m) {
      var start = meetingDate(m).getTime();
      var left = start - now;
      var where = clock(new Date(start)) + " · " + spaceLabel(m.space);
      var open = function () { goToMeeting(m); };
      if (left <= REMIND_NOW && left > -REMIND_LATE) sayOnce("meeting-now:" + m.id + ":" + start, "Starting now: " + m.title, where + (m.join_url ? " · click to open it in the Desk and join" : ""), open);
      else if (left <= REMIND_SOON && left > REMIND_NOW) sayOnce("meeting-soon:" + m.id + ":" + start, "In " + Math.max(1, Math.round(left / 60000)) + " minutes: " + m.title, where, open);
    });
    var plan;
    try { plan = currentPlan(); } catch (_) { plan = state.plan; }
    ((plan && plan.slots) || []).forEach(function (x) {
      var left = x.start - now;
      if (left > REMIND_NOW || left <= -REMIND_LATE) return;
      var name = projectName(x.task);
      sayOnce("task:" + x.task.id + ":" + x.start, "Next task: " + x.task.title,
        clock(new Date(x.start)) + " to " + clock(new Date(x.end)) + " · " + spaceLabel(x.task.space) + (name ? " · " + name : "") + (x.parts > 1 ? " · part " + x.part + " of " + x.parts : ""),
        function () { goToTask(x.task); });
    });
  }
  setInterval(remindTick, 20000);

  function announceNew(items) {
    var fresh = [];
    var ids = {};
    items.forEach(function (item) {
      ids[item.id] = true;
      if (state.seen && !state.seen[item.id] && item.status === "open" && item.lane === "waiting") fresh.push(item);
    });
    state.seen = ids;
    if (!fresh.length || !alertsUsable() || Notification.permission !== "granted") return;
    fresh.slice(0, 3).forEach(function (item) {
      try {
        new Notification(authorLabel(item).replace(" ★", "") + " · " + spaceLabel(item.space), {
          body: item.title,
          tag: "desk-item-" + item.id,
        });
      } catch (_) { /* phones need the installed version of the Desk for alerts; that comes later */ }
    });
  }

  // ---------- Sign-in ----------

  function show(signedIn) {
    $("signin").hidden = signedIn;
    $("app").hidden = !signedIn;
  }

  $("signin-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var problem = $("signin-error");
    problem.hidden = true;
    var res = await sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("password").value });
    $("password").value = "";
    if (res.error) {
      problem.textContent = "Sign-in failed: " + res.error.message;
      problem.hidden = false;
    }
  });

  $("signout").addEventListener("click", function () { sb.auth.signOut(); });

  // ---------- Second sign-in step ----------
  // A code from an authenticator app, asked for after the password once you have added an app. The database and
  // the functions refuse a session that has not given it, so this part only asks; it guards nothing by itself.

  function plainCode(id) { return $(id).value.replace(/\D/g, ""); }

  function sayProblem(id, text) {
    $(id).textContent = text || "";
    $(id).hidden = !text;
  }

  function codeProblem(error) {
    var why = error && error.message ? String(error.message) : "unknown error";
    return /invalid totp|invalid.*code|mfa_verification_failed/i.test(why + " " + (error && error.code))
      ? "That code did not work. Wait for the next one and try again."
      : "Could not check the code: " + why;
  }

  // True when you have an authenticator app and this session has only given the password.
  async function codeNeeded() {
    var res = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    return !res.error && res.data.nextLevel === "aal2" && res.data.currentLevel !== "aal2";
  }

  function showCodeForm(on) {
    if ($("code-form").hidden === !on) return; // already so: leave what you are typing alone
    $("signin-form").hidden = on;
    $("code-form").hidden = !on;
    $("code").value = "";
    sayProblem("code-error", "");
    if (on) { show(false); $("code").focus(); }
  }

  // Nothing readable: an app may have been added on another device since this page signed in. Renewing the
  // session brings the current answer; the reload then starts at the code. Tried once per page load.
  var stepRechecked = false;
  async function recheckStep() {
    if (stepRechecked) return;
    stepRechecked = true;
    var res = await sb.auth.refreshSession();
    if (res.error) { sb.auth.signOut({ scope: "local" }); return; }
    if (await codeNeeded()) location.reload();
  }

  // Tries the code against each app you added: any of them opens the Desk.
  async function tryCode(code) {
    var res = await sb.auth.mfa.listFactors();
    if (res.error) return res.error;
    var apps = res.data.totp;
    var problem = { message: "no authenticator app was found on this account" };
    for (var i = 0; i < apps.length; i++) {
      var done = await sb.auth.mfa.challengeAndVerify({ factorId: apps[i].id, code: code });
      if (!done.error) return null;
      problem = done.error;
    }
    return problem;
  }

  $("code-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var code = plainCode("code");
    if (code.length !== 6) { sayProblem("code-error", "The code has 6 digits."); return; }
    sayProblem("code-error", "");
    $("code-go").disabled = true;
    var problem = await tryCode(code);
    $("code-go").disabled = false;
    $("code").value = "";
    if (problem) { sayProblem("code-error", codeProblem(problem)); $("code").focus(); return; }
    enter();
  });

  $("code-back").addEventListener("click", function () { sb.auth.signOut({ scope: "local" }); });

  // The window behind "Second sign-in step" at the bottom of the page.
  var step = { apps: [], fresh: null, ask: null, busy: false };

  function drawStep() {
    var on = step.apps.length > 0;
    $("sd-state").textContent = step.fresh ? ""
      : on ? "On. The Desk asks for a code after your password."
        + (step.apps.length === 1 ? " Add a second app as a spare, so a lost phone does not lock you out." : "")
      : "Off. Your password alone opens the Desk.";
    var list = $("sd-list");
    list.textContent = "";
    if (!step.fresh) step.apps.forEach(function (app) {
      var row = el("div", "sd-row");
      row.appendChild(el("span", null, "App added " + new Date(app.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })));
      var sure = step.ask === app.id;
      var b = el("button", "quiet", sure ? (step.apps.length === 1 ? "Yes, turn the step off" : "Yes, remove it") : "Remove");
      b.type = "button";
      b.disabled = step.busy;
      b.addEventListener("click", function () {
        if (!sure) { step.ask = app.id; drawStep(); return; }
        removeApp(app.id);
      });
      row.appendChild(b);
      list.appendChild(row);
    });
    $("sd-setup").hidden = !step.fresh;
    $("sd-go").textContent = step.fresh ? "Turn it on" : on ? "Add a spare app" : "Set up";
    $("sd-go").disabled = step.busy;
    $("sd-cancel").textContent = step.fresh ? "Cancel" : "Close";
  }

  // The setup key stays on the page only while you are setting up.
  function dropFresh() {
    step.fresh = null;
    $("sd-qr").removeAttribute("src");
    $("sd-link").removeAttribute("href");
    $("sd-key").value = "";
    $("sd-code").value = "";
  }

  async function readApps() {
    var res = await sb.auth.mfa.listFactors();
    if (res.error) { sayProblem("sd-error", "Could not read your apps: " + res.error.message); return null; }
    step.apps = res.data.totp;
    return res.data.all;
  }

  async function removeApp(id) {
    step.busy = true;
    drawStep();
    var res = await sb.auth.mfa.unenroll({ factorId: id });
    if (!res.error) await sb.auth.refreshSession();
    step.busy = false;
    step.ask = null;
    sayProblem("sd-error", res.error ? "Could not remove it: " + res.error.message : "");
    await readApps();
    drawStep();
  }

  async function startSetup() {
    var all = await readApps();
    if (!all) return;
    // A setup you left half way leaves an app that was never confirmed: clear it first.
    for (var i = 0; i < all.length; i++) {
      if (all[i].status !== "verified") await sb.auth.mfa.unenroll({ factorId: all[i].id });
    }
    var res = await sb.auth.mfa.enroll({ factorType: "totp", issuer: "Desk", friendlyName: "Desk " + new Date().toISOString() });
    if (res.error) { sayProblem("sd-error", "Could not start: " + res.error.message); return; }
    step.fresh = res.data.id;
    var svg = res.data.totp.qr_code.replace(/^data:image\/svg\+xml;utf-8,/, "");
    $("sd-qr").src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    if (/^otpauth:/.test(res.data.totp.uri || "")) $("sd-link").href = res.data.totp.uri;
    $("sd-key").value = res.data.totp.secret;
  }

  async function finishSetup() {
    var code = plainCode("sd-code");
    if (code.length !== 6) { sayProblem("sd-error", "The code has 6 digits."); return; }
    var res = await sb.auth.mfa.challengeAndVerify({ factorId: step.fresh, code: code });
    if (res.error) { $("sd-code").value = ""; sayProblem("sd-error", codeProblem(res.error)); return; }
    dropFresh();
    await readApps();
    listen();
    load();
    toast("The second step is on");
  }

  $("step-open").addEventListener("click", async function () {
    dropFresh();
    step.ask = null;
    step.apps = [];
    sayProblem("sd-error", "");
    var all = await readApps();
    drawStep();
    if (!all) { $("sd-state").textContent = ""; $("sd-go").disabled = true; }
    $("step-dialog").showModal();
  });

  $("sd-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    if (step.busy) return;
    sayProblem("sd-error", "");
    step.busy = true;
    step.ask = null;
    drawStep();
    if (step.fresh) await finishSetup(); else await startSetup();
    step.busy = false;
    drawStep();
    if (step.fresh) $("sd-code").focus();
  });

  $("sd-key").addEventListener("focus", function () { $("sd-key").select(); });
  $("sd-close").addEventListener("click", function () { $("step-dialog").close(); });
  $("sd-cancel").addEventListener("click", function () { $("step-dialog").close(); });
  $("step-dialog").addEventListener("close", dropFresh);

  $("task-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var text = $("task-title").value.trim();
    if (!text) return;
    var add = $("task-add");
    add.disabled = true;
    add.textContent = "Working it out…";
    var space = state.filter !== "all" ? state.filter : readPref("desk.task-space", "metaculus");
    var s = await suggest({ text: text, space: state.filter !== "all" ? state.filter : null });
    var typed = withMeeting(withSuggestion(blankTask(space, text), s), s);
    showDialog(typed, typedHint(typed, s));
    add.disabled = false;
    add.textContent = "Add";
    $("task-title").value = "";
  });

  // v46: Quick capture on Today. "Add as task" takes the same text through the one-line add of the Tasks view.
  $("cvnote-task").addEventListener("click", async function () {
    var box = $("cvnote-body");
    var text = box.value.trim().slice(0, 500);
    if (!text) { box.focus(); return; }
    var add = $("cvnote-task");
    add.disabled = true;
    add.textContent = "Working it out…";
    var picked = $("cvnote-space").value;
    var space = state.filter !== "all" ? state.filter : (picked || readPref("desk.task-space", "metaculus"));
    var s = await suggest({ text: text, space: state.filter !== "all" ? state.filter : (picked || null) });
    var typed = withMeeting(withSuggestion(blankTask(space, text), s), s);
    showDialog(typed, typedHint(typed, s));
    add.disabled = false;
    add.textContent = "Add as task";
    box.value = "";
  });

  $("plan-add").addEventListener("click", function () { openPlanDialog(null, null); });
  $("pd-space").addEventListener("change", function () { fillParentChoices($("pd-space").value, null, null); });
  $("pd-form").addEventListener("submit", function (event) { event.preventDefault(); savePlan(); });
  $("pd-cancel").addEventListener("click", function () { $("plan-dialog").close(); });
  STAGES.forEach(function (st) {
    var o = el("option", null, st.label);
    o.value = st.id;
    $("pd-stage").appendChild(o);
  });

  $("td-form").addEventListener("submit", function (event) { event.preventDefault(); saveDraft(); });
  $("td-sched").addEventListener("change", showPinBox);
  $("td-due").addEventListener("change", drawPageDueChips);
  $("td-title").addEventListener("keydown", function (event) { if (event.key === "Enter") event.preventDefault(); });
  $("td-space").addEventListener("change", function () {
    writePref("desk.task-space", $("td-space").value);
    fillProjectChoices($("td-space").value, "");
  });
  $("td-project").addEventListener("change", function () {
    var fresh = $("td-project-new");
    fresh.hidden = $("td-project").value !== "__new__";
    if (!fresh.hidden) fresh.focus();
  });
  $("td-cancel").addEventListener("click", function () { $("task-dialog").close(); });
  $("td-done").addEventListener("click", function () {
    $("task-dialog").close();
    var task = state.tasks.filter(function (t) { return t.id === draft.id; })[0];
    if (task) finishTask(task, null);
  });
  $("td-drop").addEventListener("click", function () {
    $("task-dialog").close();
    saveTask(draft.id, { status: "dropped", done_at: new Date().toISOString() });
  });
  $("td-step-add").addEventListener("click", addStep);
  // Enter in the small "add" boxes adds the step or link instead of saving the whole task.
  $("td-step-text").addEventListener("keydown", function (event) {
    if (event.key === "Enter") { event.preventDefault(); addStep(); }
  });
  ["td-link-label", "td-link-url"].forEach(function (id) {
    $(id).addEventListener("keydown", function (event) {
      if (event.key === "Enter") { event.preventDefault(); $("td-link-add").click(); }
    });
  });
  $("td-link-add").addEventListener("click", function () {
    var url = F.safeUrl($("td-link-url").value.trim());
    if (!url) { $("td-link-url").focus(); return; }
    draft.links.push({ label: $("td-link-label").value.trim() || F.host(url), url: url });
    $("td-link-label").value = "";
    $("td-link-url").value = "";
    drawLinks();
  });

  $("td-close").addEventListener("click", function () { $("task-dialog").close(); });
  $("pd-close").addEventListener("click", function () { $("plan-dialog").close(); });

  // Search: the current view shows only what contains every word typed. The box itself is never redrawn.
  $("search").addEventListener("input", function () {
    $("search-clear").hidden = !$("search").value;
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(function () { state.query = $("search").value; render(); }, 150);
  });
  $("search-clear").addEventListener("click", function () {
    clearSearch();
    render();
    $("search").focus();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape" || !$("search").value || document.querySelector("dialog[open]")) return;
    clearSearch();
    render();
  });
  FOLDS.forEach(function (id) {
    var fold = $(id);
    fold.querySelector("summary").addEventListener("click", function () {
      state.folds[id] = !fold.open;
      if (!needles.length) setBar(id, state.folds[id]);
    });
  });

  [false, true].forEach(function (quick) {
    var pre = quick ? "cvnote-" : "note-";
    $(pre + "form").addEventListener("submit", function (event) { event.preventDefault(); saveNote(quick); });
    $(pre + "body").addEventListener("input", function () { grow($(pre + "body")); });
    $(pre + "body").addEventListener("keydown", function (event) {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); saveNote(quick); }
    });
    $(pre + "space").addEventListener("change", function () { $(pre + "error").hidden = true; syncNoteForm(); });
  });
  $("link-form").addEventListener("submit", function (event) { event.preventDefault(); addLink(); });
  $("link-space").addEventListener("change", function () {
    $("link-error").hidden = true;
    $("link-section").value = ""; // sections belong to one organisation
    fillSectionChoices($("link-sections"), $("link-space").value);
  });
  $("links-edit").addEventListener("click", function () {
    state.linksEditing = !state.linksEditing;
    state.linkAsk = null;
    state.linkEdit = null;
    state.sectionEdit = null;
    render();
  });
  window.addEventListener("resize", function () {
    if (state.view === "notes") fitNotes();
    fitDrafts();
  });

  $("alerts-state").addEventListener("click", alertsClicked);
  $("chime-state").addEventListener("click", function () {
    writePref("desk.chime", chimeOn() ? "off" : "on");
    refreshChimeButton();
    if (chimeOn()) chime();
  });
  refreshChimeButton();
  // The first click or key in the Desk makes the chime ready for later.
  ["pointerdown", "keydown"].forEach(function (kind) {
    window.addEventListener(kind, function ready() { chimeReady(); window.removeEventListener(kind, ready, true); }, true);
  });
  $("alerts").addEventListener("click", function () {
    Notification.requestPermission().then(refreshAlertsButton);
  });

  startVisit();
  startLooked();
  var started = false;
  // Opens the Desk for a signed-in session, or asks for the code first.
  var entering = false;
  async function enter() {
    if (started || entering) return;
    entering = true;
    var ask = await codeNeeded();
    entering = false;
    if (started || !signedIn) return;
    if (ask) { showCodeForm(true); return; }
    started = true;
    showCodeForm(false);
    show(true);
    refreshAlertsButton();
    load();
    listen();
  }

  var signedIn = false;
  sb.auth.onAuthStateChange(function (_event, session) {
    signedIn = !!session;
    // Supabase asks that no other Supabase call is made inside this callback, so defer.
    setTimeout(function () {
      if (session && !started) {
        enter();
      } else if (!session) {
        started = false;
        showCodeForm(false);
        if ($("step-dialog").open) $("step-dialog").close();
        if (state.channel) { sb.removeChannel(state.channel); state.channel = null; }
        state.items = [];
        state.meetings = [];
        state.notes = [];
        state.links = [];
        state.linkEdit = null;
        state.sectionEdit = null;
        state.linkAsk = null;
        state.linksEditing = false;
        state.covers = [];
        state.starts = [];
        state.runs = [];
        state.runBusy = {};
        state.runMsg = {};
        state.runHist = {};
        state.runEvents = {};
        state.planOpen = {};
        state.changes = [];
        state.log = {};
        state.fix = null;
        state.addLine = null;
        state.upd = {};
        state.updEdit = null;
        state.updAsk = null;
        state.refresh = {};
        state.ins = {};
        state.does = {};
        state.fwd = {};
        state.keyDates = [];
        state.kdForm = null;
        state.kdEdit = null;
        state.kdAsk = null;
        state.kdMore = {};
        state.openProject = null;
        syncRunPoll();
        state.sendFlow = {};
        state.sent = {};
        state.reacted = {};
        state.reactFresh = {};
        state.reactBusy = {};
        state.reactErr = {};
        state.reactOff = {};
        state.reactNote = {};
        state.seen = null;
        show(false);
      }
    }, 0);
  });

  // Safety net if the live connection drops, and to move "Later" items back when their time comes.
  setInterval(function () { if (started && !document.hidden) load(); }, 60000);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      hiddenAt = Date.now();
      writePref(VISIT_ACTIVE_KEY, String(hiddenAt));
      return;
    }
    // Shown again after 30 minutes or more: a new visit, taken before markLooked overwrites the last look.
    if (hiddenAt && Date.now() - hiddenAt >= VISIT_GAP) beginVisit();
    hiddenAt = 0;
    if (started) { markLooked(); load(); }
  });
})();
