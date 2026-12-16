// The Desk's own calendar. Given the open tasks, the meetings the Desk already has and your working hours,
// it works out when each task can be done. It only computes: nothing here reads or writes the database or
// any calendar, and the same inputs always give the same plan.
(function (root) {
  "use strict";

  var MIN = 60 * 1000;
  var DAY = 24 * 60 * MIN;
  var STEP = 15;          // slots start on a quarter of an hour
  var WHOLE = 90;         // a task this long or shorter is never split
  var MIN_PIECE = 45;     // the shortest piece of a split task
  var DAYS_AHEAD = 30;    // far enough to fill this week, next week and the two after
  var LUNCH = { start: 720, end: 780 }; // 12:00 to 13:00 is never given to a task (meetings and fixed tasks may still sit there)
  var DEFAULTS = {
    windows: [{ start: 720, end: 1170 }, { start: 1440, end: 1560 }],
    days: [1, 2, 3, 4, 5],
    block_minutes: 60,
    block_project: "Compliance",
    buffer_minutes: 5,
  };

  function settingsOf(raw) {
    var s = raw || {};
    var windows = (Array.isArray(s.windows) ? s.windows : []).map(function (w) {
      return { start: Math.round(Number(w && w.start)), end: Math.round(Number(w && w.end)) };
    }).filter(function (w) {
      return isFinite(w.start) && isFinite(w.end) && w.start >= 0 && w.end > w.start && w.end <= 1440 + 12 * 60;
    }).sort(function (a, b) { return a.start - b.start; });
    var days = (Array.isArray(s.days) ? s.days : []).map(Number).filter(function (d) { return d >= 0 && d <= 6; });
    var block = Number(s.block_minutes);
    var buffer = s.buffer_minutes === undefined || s.buffer_minutes === null ? DEFAULTS.buffer_minutes : Number(s.buffer_minutes);
    return {
      windows: windows.length ? windows : DEFAULTS.windows,
      days: days.length ? days : DEFAULTS.days,
      block_minutes: isFinite(block) && block >= 0 ? Math.min(240, Math.round(block)) : DEFAULTS.block_minutes,
      block_project: typeof s.block_project === "string" ? s.block_project.trim() : DEFAULTS.block_project,
      buffer_minutes: isFinite(buffer) && buffer >= 0 ? Math.min(60, Math.round(buffer)) : DEFAULTS.buffer_minutes,
    };
  }

  function midnight(ms) {
    var d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }

  // Midnight of the day `n` days after the day of `ms` (through the calendar, so a clock change does not shift it).
  function addDays(ms, n) {
    var d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
  }

  function dayKey(ms) {
    var d = new Date(ms);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  // The working day a moment belongs to: the hours after midnight that a window reaches into still belong to the day before.
  function workDayOf(ms, s) {
    var spill = 0;
    s.windows.forEach(function (w) { if (w.end > 1440) spill = Math.max(spill, w.end - 1440); });
    var m0 = midnight(ms);
    return ms - m0 < spill * MIN ? addDays(m0, -1) : m0;
  }

  // The end of the working day that starts on the date "2026-12-09": the end of its last window.
  function endOfWorkDay(day, s) {
    var m0 = new Date(day + "T00:00:00").getTime();
    var last = 0;
    s.windows.forEach(function (w) { last = Math.max(last, w.end); });
    return m0 + Math.max(last, 1440) * MIN;
  }

  // `spans` minus `holes`; both are lists of { start, end } in ms. Returns sorted spans.
  function subtract(spans, holes) {
    var out = spans.map(function (x) { return { start: x.start, end: x.end, day: x.day, first: x.first }; });
    holes.forEach(function (h) {
      var next = [];
      out.forEach(function (x) {
        if (h.end <= x.start || h.start >= x.end) { next.push(x); return; }
        if (h.start > x.start) next.push({ start: x.start, end: h.start, day: x.day, first: x.first });
        if (h.end < x.end) next.push({ start: h.end, end: x.end, day: x.day, first: x.first });
      });
      out = next;
    });
    return out.sort(function (a, b) { return a.start - b.start; });
  }

  function roundUp(ms) { var q = STEP * MIN; return Math.ceil(ms / q) * q; }
  function roundDown(ms) { var q = STEP * MIN; return Math.floor(ms / q) * q; }

  // Takes `minutes` out of the free time, earliest first, not before `notBefore`.
  // A short task needs one stretch; a longer one may be split into pieces of at least MIN_PIECE.
  // Returns the pieces, or null when it does not fit; `free` is changed only when it fits.
  // `gap` (ms) is the break left free after each piece.
  function take(free, minutes, notBefore, whole, gap) {
    gap = gap || 0;
    var need = minutes * MIN;
    var pieces = [];
    var i;
    if (whole) {
      for (i = 0; i < free.length; i++) {
        var a = Math.max(free[i].start, notBefore);
        if (free[i].end - a >= need) { pieces.push({ start: a, end: a + need, at: i }); break; }
      }
      if (!pieces.length) return null;
    } else {
      var left = need;
      for (i = 0; i < free.length && left > 0; i++) {
        var from = Math.max(free[i].start, notBefore);
        var room = free[i].end - from;
        if (room <= 0) continue;
        var use = Math.min(room, left);
        // No crumbs: a piece is at least MIN_PIECE unless it finishes the task.
        if (use < MIN_PIECE * MIN && use < left) continue;
        if (left - use > 0 && left - use < STEP * MIN) continue;
        pieces.push({ start: from, end: from + use, at: i });
        left -= use;
      }
      if (left > 0) return null;
    }
    // Cut the pieces out, last first so the positions stay right.
    pieces.slice().sort(function (x, y) { return y.at - x.at; }).forEach(function (p) {
      var f = free[p.at];
      var rest = [];
      if (p.start > f.start) rest.push({ start: f.start, end: p.start, day: f.day, first: f.first });
      if (p.end + gap < f.end) rest.push({ start: p.end + gap, end: f.end, day: f.day, first: f.first });
      Array.prototype.splice.apply(free, [p.at, 1].concat(rest));
    });
    return pieces.map(function (p) { return { start: p.start, end: p.end }; });
  }

  // The day a task is ranked by: its due date; urgent counts as today. A task without a date ranks after every
  // task that has one (the oldest first), so it only gets the time that dated tasks leave.
  function rankDay(task, today) {
    var day = task.due_on || "9999-12-31";
    var t = dayKey(today);
    return task.urgent && day > t ? t : day;
  }

  function order(today) {
    return function (a, b) {
      var x = rankDay(a, today), y = rankDay(b, today);
      if (x !== y) return x < y ? -1 : 1;
      if (!!a.deadline_hard !== !!b.deadline_hard) return a.deadline_hard ? -1 : 1;
      if (!!a.urgent !== !!b.urgent) return a.urgent ? -1 : 1;
      if ((a.slips || 0) !== (b.slips || 0)) return (b.slips || 0) - (a.slips || 0);
      if (!!a.due_on !== !!b.due_on) return a.due_on ? -1 : 1;
      var ca = String(a.created_at || ""), cb = String(b.created_at || "");
      if (ca !== cb) return ca < cb ? -1 : 1;
      return String(a.id) < String(b.id) ? -1 : 1;
    };
  }

  // input: { tasks, meetings, now (ms), settings, inBlock(task) -> bool, holds: [{ start, end }] (ms, time a Push keeps free) }
  // output: { slots: [{ task, start, end, part, parts, block, fixed }], when: { taskId: [slots] }, risk: { taskId: "hard"|"soft" },
  //           unplaced: [tasks], off: [tasks], days: [midnight ms of each working day], free: [what is left], settings, from, until }
  function build(input) {
    var s = settingsOf(input.settings);
    var now = input.now;
    var start = roundUp(now);
    var firstDay = workDayOf(now, s);
    var inBlock = typeof input.inBlock === "function" ? input.inBlock : function () { return false; };

    // The working time ahead, as stretches that know their working day.
    var spans = [];
    var days = [];
    for (var n = 0; n < DAYS_AHEAD; n++) {
      var d0 = addDays(firstDay, n);
      if (s.days.indexOf(new Date(d0).getDay()) === -1) continue;
      days.push(d0);
      s.windows.forEach(function (w) {
        var a = d0 + w.start * MIN, b = d0 + w.end * MIN;
        if (b <= start) return;
        spans.push({ start: Math.max(a, start), end: b, day: d0, first: false });
      });
    }

    // Lunch is taken out of every working day before anything is placed.
    spans = subtract(spans, days.map(function (d0) { return { start: d0 + LUNCH.start * MIN, end: d0 + LUNCH.end * MIN }; }));

    var busy = (input.meetings || []).filter(function (m) {
      return m && !m.all_day && m.status !== "cancelled" && m.my_response !== "declined" && m.starts_at;
    }).map(function (m) {
      var a = Date.parse(m.starts_at);
      var b = m.ends_at ? Date.parse(m.ends_at) : a + 30 * MIN;
      return { start: roundDown(a), end: roundUp(Math.max(b, a + STEP * MIN)) };
    }).filter(function (x) { return isFinite(x.start) && x.end > start; });
    // A Push keeps time free for the work you are doing: nothing is placed in it, so the rest of the plan moves later.
    (input.holds || []).forEach(function (h) {
      var a = Number(h && h.start), b = Number(h && h.end);
      if (isFinite(a) && isFinite(b) && b > a && b > start) busy.push({ start: roundDown(a), end: roundUp(b) });
    });

    var open = (input.tasks || []).filter(function (t) { return t && t.status === "open"; });
    var slots = [];
    var risk = {};
    var unplaced = [];
    var off = [];
    function put(task, pieces, extra) {
      pieces.forEach(function (p, i) {
        slots.push({ task: task, start: p.start, end: p.end, part: i + 1, parts: pieces.length, block: !!(extra && extra.block), fixed: !!(extra && extra.fixed) });
      });
    }
    function minutesOf(task) {
      var m = Math.round(Number(task.est_minutes));
      return isFinite(m) && m >= 5 ? Math.min(m, 960) : 60;
    }

    // 1. Tasks you fixed at a time sit there; one whose time has passed goes back to being placed.
    var fixed = [];
    var auto = [];
    open.forEach(function (t) {
      var at = t.auto_schedule === false && t.pinned_at ? Date.parse(t.pinned_at) : NaN;
      if (t.auto_schedule === false && !isFinite(at)) { off.push(t); return; }
      if (isFinite(at) && at + minutesOf(t) * MIN > start) {
        fixed.push({ start: at, end: at + minutesOf(t) * MIN });
        put(t, [{ start: at, end: at + minutesOf(t) * MIN }], { fixed: true });
        return;
      }
      auto.push(t);
    });

    // The break: left free on both sides of a meeting or a fixed task, and after every task that is placed.
    var gap = s.buffer_minutes * MIN;
    var padded = function (x) { return { start: x.start - gap, end: x.end + gap }; };
    var free = subtract(spans, busy.concat(fixed).map(padded)).filter(function (x) { return x.end - x.start >= STEP * MIN; });
    var today = midnight(firstDay);
    var byRank = order(today);

    // 1b. Urgent tasks come next: each takes the earliest time that holds it, ahead of the protected block and of
    // everything that is not urgent, so marking a task urgent moves other tasks later; it does not wait for a gap.
    var urgentFirst = auto.filter(function (t) { return !!t.urgent; }).sort(byRank);
    auto = auto.filter(function (t) { return !t.urgent; });
    urgentFirst.forEach(function (t) {
      var notBefore = t.start_on ? new Date(t.start_on + "T00:00:00").getTime() : 0;
      var m = minutesOf(t);
      var pieces = take(free, m, notBefore, m <= WHOLE, gap) || (m <= WHOLE ? null : take(free, m, notBefore, true, gap));
      if (!pieces) { unplaced.push(t); if (t.due_on) risk[t.id] = t.deadline_hard ? "hard" : "soft"; return; }
      put(t, pieces, { block: inBlock(t) });
    });

    // 2. The protected block: the first block_minutes of each working day's free time, kept for the block project.
    // Time in it that no block task uses stays free for anything.
    var blockTasks = s.block_minutes > 0 ? auto.filter(inBlock).sort(byRank) : [];
    var general = auto.filter(function (t) { return blockTasks.indexOf(t) === -1; });
    var reserve = [];
    if (blockTasks.length) {
      days.forEach(function (d0) {
        var left = s.block_minutes * MIN;
        var i;
        // One unbroken stretch when the day has one; otherwise the first free time of the day, added up.
        for (i = 0; i < free.length; i++) {
          if (free[i].day === d0 && free[i].end - free[i].start >= left) {
            reserve.push({ start: free[i].start, end: free[i].start + left, day: d0 });
            return;
          }
        }
        for (i = 0; i < free.length && left > 0; i++) {
          if (free[i].day !== d0) continue;
          var use = Math.min(free[i].end - free[i].start, left);
          if (use < STEP * MIN) continue;
          reserve.push({ start: free[i].start, end: free[i].start + use, day: d0 });
          left -= use;
        }
      });
    }
    function notBeforeOf(t) { return t.start_on ? new Date(t.start_on + "T00:00:00").getTime() : 0; }
    function lateFor(t, pieces) { return !!(pieces && t.due_on && pieces[pieces.length - 1].end > endOfWorkDay(t.due_on, s)); }
    // Places a block task in the block; returns false when it does not fit there by its date.
    function inReserve(t) {
      var copy = reserve.map(function (r) { return { start: r.start, end: r.end, day: r.day }; });
      var pieces = take(copy, minutesOf(t), notBeforeOf(t), false, 0);
      if (!pieces || lateFor(t, pieces)) return false;
      reserve = copy;
      free = subtract(free, pieces.map(padded));
      put(t, pieces, { block: true });
      return true;
    }
    // Takes the earliest free time from `pool` (a copy is used; nothing changes).
    function tryIn(pool, t) {
      var copy = pool.map(function (x) { return { start: x.start, end: x.end, day: x.day, first: x.first }; });
      var m = minutesOf(t);
      return take(copy, m, notBeforeOf(t), m <= WHOLE, gap) || (m <= WHOLE ? null : take(copy, m, notBeforeOf(t), true, gap));
    }
    function place(t, useReserve) {
      // Outside the block, with the break kept next to it.
      var pieces = tryIn(subtract(free, reserve.map(padded)), t);
      if (useReserve === "late") {
        // A dated task that would miss its date outside the block may use block time no block task has taken.
        if ((!pieces || lateFor(t, pieces)) && reserve.length) {
          var withBlock = tryIn(free, t);
          if (withBlock && (!pieces || !lateFor(t, withBlock))) pieces = withBlock;
        }
      }
      if (!pieces) { unplaced.push(t); if (t.due_on) risk[t.id] = t.deadline_hard ? "hard" : "soft"; return; }
      free = subtract(free, pieces.map(padded));
      reserve = subtract(reserve, pieces.map(padded));
      put(t, pieces, { block: inBlock(t) });
    }

    // 3. Tasks with a due date, soonest date first, whether in the block project or not: a block task takes the block,
    // or ordinary time when the block would make it miss its date; any other task takes the earliest free time
    // outside the block, or block time that is still free when that is what keeps it on time.
    // 4. Tasks without a date come only after all of these, so they fill what is left: block tasks in the block
    // time still free, then everything else.
    blockTasks.concat(general).filter(function (t) { return !!t.due_on; }).sort(byRank).forEach(function (t) {
      if (blockTasks.indexOf(t) !== -1 && inReserve(t)) return;
      place(t, "late");
    });
    var undated = [];
    blockTasks.filter(function (t) { return !t.due_on; }).forEach(function (t) { if (!inReserve(t)) undated.push(t); });
    reserve = [];
    undated.concat(general.filter(function (t) { return !t.due_on; })).sort(byRank).forEach(function (t) { place(t, "never"); });

    slots.sort(function (a, b) { return a.start - b.start; });
    var when = {};
    slots.forEach(function (x) { (when[x.task.id] = when[x.task.id] || []).push(x); });
    Object.keys(when).forEach(function (id) {
      var list = when[id];
      var t = list[0].task;
      if (t.due_on && list[list.length - 1].end > endOfWorkDay(t.due_on, s)) risk[id] = t.deadline_hard ? "hard" : "soft";
    });

    return {
      slots: slots, when: when, risk: risk, unplaced: unplaced, off: off, days: days, settings: s, free: free,
      from: start, until: days.length ? addDays(days[days.length - 1], 1) : start,
    };
  }

  root.DeskPlan = {
    build: build, settingsOf: settingsOf, workDayOf: workDayOf, endOfWorkDay: endOfWorkDay,
    dayKey: dayKey, addDays: addDays, midnight: midnight, DEFAULTS: DEFAULTS, DAYS_AHEAD: DAYS_AHEAD, LUNCH: LUNCH,
  };
})(typeof window !== "undefined" ? window : globalThis);
