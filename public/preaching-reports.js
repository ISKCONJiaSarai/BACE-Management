/* Shared pure selectors for Preaching screen and print. No network or persistence. */
(function (root, init) {
  if (typeof module === 'object' && module.exports) module.exports = init();
  else root.BACEPreachingReports = init();
})(globalThis, function () {
  const getId = x => x == null ? '' : typeof x === 'object' ? String(x._id || x.id || x.customId || '') : String(x);
  const ids = x => [getId(x?.id), getId(x?._id), getId(x?.customId)].filter(Boolean);
  const day = x => {
    const s = x instanceof Date && Number.isFinite(+x) ? x.toISOString() : String(x || '');
    const m = /^(\d{4}-\d{2}-\d{2})(?:T|$)/.exec(s);
    if (!m) return '';
    const d = new Date(m[1] + 'T00:00:00Z');
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === m[1] ? m[1] : '';
  };
  const normalized = x => String(x || '').trim().toLowerCase();
  const state = x => {
    const v = normalized(x);
    return v === 'late' ? 'Late' : ['present', 'on time', 'grace'].includes(v) ? 'Present' :
      v === 'absent' ? 'Absent' : v === 'excused' ? 'Excused' : '';
  };
  const completed = x => ['completed', 'completed by another', 'held'].includes(normalized(x));
  function dates(year, month) {
    const d = new Date(Date.UTC(year, month - 1, 1));
    const m = d.toISOString().slice(0, 7);
    return [m + '-01', new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10)];
  }
  function monday(iso) {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
    return day(d);
  }
  const empty = () => ({ eligible: 0, present: 0, onTime: 0, late: 0, absent: 0, excused: 0, unmarked: 0, unknownEligibility: 0 });
  const finish = c => ({...c, rate: c.eligible ? Math.round(1000 * c.present / c.eligible) / 10 : null,
    coverage: c.eligible ? Math.round(1000 * (c.eligible - c.unmarked) / c.eligible) / 10 : null,
    provisional: c.unmarked > 0 || c.unknownEligibility > 0 });
  function apply(c, status) {
    if (status === 'Excused') { c.excused++; return; }
    if (status === 'Eligibility unknown') { c.unknownEligibility++; return; }
    c.eligible++;
    if (status === 'Present' || status === 'Late') {
      c.present++;
      if (status === 'Late') c.late++; else c.onTime++;
    }
    else if (status === 'Absent') c.absent++;
    else c.unmarked++;
  }
  function build({ sessions = [], members = [], attendance = [], followups = [], from, to, today, trendMonths = 6 } = {}) {
    from = day(from); to = day(to); today = day(today);
    if (!from || !to || !today || from > to) throw new TypeError('Expected an inclusive date range and local today as YYYY-MM-DD');
    const months = [];
    const [year, month] = to.slice(0, 7).split('-').map(Number);
    for (let n = Math.min(24, Math.max(1, Math.floor(Number(trendMonths) || 6))) - 1; n >= 0; n--) {
      const [start, end] = dates(year, month - n);
      months.push({ month: start.slice(0, 7), from: start, to: end > to ? to : end });
    }
    const rows = [];
    const memberMap = new Map();
    for (const m of members) {
      const aliases = ids(m);
      if (!aliases.length) continue;
      let row = aliases.map(id => memberMap.get(id)).find(Boolean);
      if (!row) {
        row = { id: aliases[0], name: String(m.name || ''), periods: [], tally: empty(), sessions: [], trend: months.map(period => ({ ...period, tally: empty() })) };
        rows.push(row);
      }
      for (const id of aliases) memberMap.set(id, row);
      const suppliedPeriods = Array.isArray(m.membershipPeriods) ? m.membershipPeriods :
        [{ from: m.membershipStart || m.joined, to: m.membershipEnd || m.left }];
      for (const p of suppliedPeriods) {
        const start = day(p.from), end = day(p.to);
        if (start && (!end || start <= end)) row.periods.push({ from: start, to: end });
      }
    }
    const activities = [];
    const activityMap = new Map();
    for (const a of sessions) {
      const aliases = ids(a), date = day(a.dateStr || a.date);
      if (!aliases.length || !date) continue;
      let row = aliases.map(id => activityMap.get(id)).find(Boolean);
      if (!row) {
        row = { id: aliases[0], date, row: a, marks: new Map() };
        activities.push(row);
      }
      for (const id of aliases) activityMap.set(id, row);
    }
    for (const mark of attendance) {
      const a = activityMap.get(getId(mark.activity)) || activityMap.get(getId(mark.ref));
      const person = memberMap.get(getId(mark.devotee || mark.devoteeId || mark.studentId));
      const status = state(mark.status);
      if (!a || !person || !status) continue;
      const value = mark.updatedAt || mark.createdAt;
      const time = value ? Date.parse(value) : NaN;
      const prior = a.marks.get(person.id);
      if (!prior || (Number.isFinite(time) && (!Number.isFinite(prior.time) || time > prior.time))) {
        a.marks.set(person.id, { status, time });
      } else if ((!Number.isFinite(time) && !Number.isFinite(prior.time) || time === prior.time) && status !== prior.status) {
        a.marks.set(person.id, { status: '', time });
      }
    }
    const tally = empty(), weekly = new Map(), log = [], reached = new Set();
    let planned = 0, held = 0;
    activities.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    for (const a of activities) {
      const record = a.row, st = normalized(record.status), type = normalized(record.type);
      const inRange = a.date >= from && a.date <= to;
      const isClass = type === 'class';
      const isHeld = a.date <= today && !['cancelled', 'canceled', 'missed', 'excused'].includes(st) &&
        (completed(st) || (isClass && Array.from(a.marks.values()).some(x => x.status)));
      if (inRange && isClass) planned++;
      if (!isHeld) continue;
      const item = { id: a.id, date: a.date, title: String(record.title || record.name || ''), type: String(record.type || ''), facilitator: String(record.facilitatorName || (typeof record.facilitator === 'string' ? record.facilitator : '')) };
      let week, turnout = null, sessionTally = null;
      if (isClass) {
        if (inRange) {
          held++;
          const start = monday(a.date);
          if (!weekly.has(start)) weekly.set(start, { held: 0, tally: empty() });
          week = weekly.get(start);
          week.held++;
        }
        let attendanceKnown = false, present = 0;
        sessionTally = empty();
        for (const person of rows) {
          const recorded = a.marks.get(person.id)?.status;
          const isEligible = person.periods.some(p => a.date >= p.from && (!p.to || a.date <= p.to));
          if (!isEligible && person.periods.length) continue;
          const status = recorded || (isEligible ? 'Not marked' : 'Eligibility unknown');
          if (recorded) attendanceKnown = true;
          apply(sessionTally, status);
          if (status === 'Present' || status === 'Late') {
            present++;
            if (inRange) reached.add(person.id);
          }
          for (const t of person.trend) if (a.date >= t.from && a.date <= t.to) apply(t.tally, status);
          if (inRange) {
            apply(person.tally, status);
            apply(tally, status);
            apply(week.tally, status);
            person.sessions.push({ id: a.id, date: a.date, title: item.title, status });
          }
        }
        turnout = attendanceKnown ? present : null;
      } else {
        if (!['event', 'seva', 'service', 'responsibility', 'task'].includes(type)) continue;
        const marks = Array.from(a.marks.values()).filter(m => m.status);
        if (marks.length) turnout = marks.filter(m => m.status === 'Present' || m.status === 'Late').length;
      }
      if (inRange) log.push({ ...item, turnout, attendance: sessionTally ? finish(sessionTally) : null });
    }
    const due = new Set();
    for (const f of followups) {
      const date = day(f.dueDate || f.due), status = normalized(f.status);
      if (date && date >= from && date <= to && date <= today &&
          !['completed', 'done', 'cancelled', 'canceled'].includes(status)) {
        due.add(ids(f)[0] || f);
      }
    }
    return {
      students: rows.map(p => ({
        id: p.id, name: p.name, ...finish(p.tally), sessions: p.sessions,
        trend: p.trend.map(t => ({ month: t.month, ...finish(t.tally) }))
      })),
      batch: { planned, held, uniqueReached: reached.size, reachedIds: [...reached], ...finish(tally), followupsDue: due.size,
        weekly: Array.from(weekly, ([date, w]) => ({ date, held: w.held, ...finish(w.tally) })), activities: log }
    };
  }
  // Build periods only from explicit Batch transition history. The person-level
  // joined date does not prove a historical date of entry into this batch.
  function membershipPeriods(member, batch) {
    const key = v => normalized(getId(v));
    const aliases = new Set([...ids(batch), batch?.name].map(key).filter(Boolean));
    if (!aliases.size) return [];
    if (Array.isArray(member?.membershipPeriods)) return member.membershipPeriods;
    const changes = (member?.history || []).filter(h => normalized(h.type) === 'batch' && day(h.date))
      .map(h => ({ from: key(h.from), to: key(h.to), date: day(h.date), sort: String(h.date) }))
      .sort((a,b) => a.date.localeCompare(b.date) || a.sort.localeCompare(b.sort));
    const result = [];
    const start = day(member?.membershipStart);
    let opened = start;
    for (const change of changes) {
      const left = aliases.has(change.from), joined = aliases.has(change.to);
      if (left && !joined && opened && opened <= change.date) {
        const d = new Date(change.date + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() - 1);
        const end = day(d);
        if (opened <= end) result.push({ from: opened, to: end });
        opened = '';
      } else if (joined && !left && !opened) {
        opened = change.date;
      }
    }
    if (opened && (aliases.has(key(member?.batch)) || day(member?.membershipEnd))) {
      result.push({ from: opened, to: day(member?.membershipEnd) });
    }
    return result;
  }

    // Merge already scoped reports from one reporting period; never guess when
  // a requested batch is missing. Student identities are used only to dedupe.
  function combine(reports) {
    if (!Array.isArray(reports) || !reports.length || reports.some(r => !r?.batch || !Array.isArray(r.batch.reachedIds))) return null;
    const tally = empty(), weekly = new Map(), activities = [], reached = new Set();
    const add = (target,source) => {
      for (const key of Object.keys(target)) if (Number.isFinite(source[key])) target[key] += source[key];
    };
    let planned=0,held=0,followupsDue=0;
    const perBatch=[];
    for (const {id,name,batch:b} of reports) {
      add(tally,b);
      planned+=b.planned; held+=b.held; followupsDue+=b.followupsDue;
      for(const person of b.reachedIds)reached.add(person);
      for(const w of b.weekly){
        if(!weekly.has(w.date))weekly.set(w.date,{held:0,tally:empty()});
        const entry=weekly.get(w.date);entry.held+=w.held;add(entry.tally,w);
      }
      for(const a of b.activities)activities.push({...a,batchName:name});
      perBatch.push({id,name,planned:b.planned,held:b.held,uniqueReached:b.uniqueReached,
        rate:b.rate,provisional:b.provisional});
    }
    return {students:[],batch:{planned,held,uniqueReached:reached.size,
      ...finish(tally),followupsDue,perBatch,
      weekly:Array.from(weekly,([date,w])=>({date,held:w.held,...finish(w.tally)})).sort((a,b)=>a.date.localeCompare(b.date)),
      activities:activities.sort((a,b)=>a.date.localeCompare(b.date)||a.batchName.localeCompare(b.batchName)||a.title.localeCompare(b.title))}};
  }

  return { build, membershipPeriods, combine };
});
