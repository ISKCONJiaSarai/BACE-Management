const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const {
  Notification,
  Camp,
  Outing,
  Devotee,
  DepartmentRoster,
  Activity,
  Batch,
  Followup
} = require('../models');

// Clean up any historical dummy seed notifications once on module load
(async function cleanupDummySeedNotifications() {
  try {
    await Notification.deleteMany({
      customId: { $in: ['notif_1', 'notif_2', 'notif_3', 'notif_4', 'notif_5', 'notif_6'] }
    });
  } catch (err) {
    console.warn('Notice cleaning up dummy notifications:', err.message);
  }
})();

function getISTDateString(offsetDays = 0) {
  const now = new Date();
  const istMs = now.getTime() + (5.5 * 60 * 60 * 1000) + (offsetDays * 86400000);
  return new Date(istMs).toISOString().slice(0, 10);
}

function getDayKey(dateStr) {
  const d = new Date(dateStr + 'T12:00:00Z');
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()] || 'Mon';
}

function getFullDayName(dateStr) {
  const d = new Date(dateStr + 'T12:00:00Z');
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getUTCDay()] || 'Monday';
}

function fmtShortDate(dateStr) {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${d} ${months[(m - 1) || 0] || ''}`.trim();
  } catch {
    return dateStr;
  }
}

function cleanDevName(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/(^|\s)(pr|prabhu|das|dasa|ji|sharma|kumar|singh|roy)($|\s)/gi, ' ')
    .replace(/[^a-z0-9\s]/g, '')
    .trim();
}

function isDevoteeMatch(rawTarget, dev) {
  if (!rawTarget || !dev) return false;
  const targetStr = String(rawTarget?._id || rawTarget).trim();
  if (!targetStr || targetStr === '—' || targetStr === 'Unassigned') return false;

  const devMongoId = dev._id ? dev._id.toString() : '';
  const devCustomId = dev.customId ? String(dev.customId) : '';
  if (targetStr === devMongoId || (devCustomId && targetStr === devCustomId)) {
    return true;
  }

  const ca = cleanDevName(targetStr);
  const cb = cleanDevName(dev.name);
  if (!ca || !cb) return false;
  if (ca === cb) return true;

  const wordsA = ca.split(/\s+/).filter(Boolean);
  const wordsB = cb.split(/\s+/).filter(Boolean);
  if (!wordsA.length || !wordsB.length) return false;

  const phon = s => s.replace(/[ei]+/g, 'i').replace(/[ou]+/g, 'u').replace(/v/g, 'w').replace(/h/g, '');

  if (wordsA.length === 1) {
    const wa = wordsA[0];
    const wb0 = wordsB[0];
    if (wa === wb0 || phon(wa) === phon(wb0)) return true;
    if (wa.length >= 4 && wb0.length >= 4 && (phon(wa).startsWith(phon(wb0)) || phon(wb0).startsWith(phon(wa)))) {
      return true;
    }
    return false;
  }

  // Both have multiple words: require all words of shorter name to match words in longer name
  const shorter = wordsA.length <= wordsB.length ? wordsA : wordsB;
  const longer = wordsA.length <= wordsB.length ? wordsB : wordsA;
  const longerPhon = longer.map(phon);
  return shorter.every(w => {
    const pw = phon(w);
    return longer.includes(w) || longerPhon.includes(pw);
  });
}

function getEffectiveRosterSlot(roster, dateStr, serviceId) {
  const dayKey = getDayKey(dateStr);
  const dailySlot = roster?.slots?.[dateStr]?.[serviceId];
  const weeklySlot = roster?.weeklySlots?.[dayKey]?.[serviceId];
  const svcMeta = (roster?.services || []).find(s => s.id === serviceId);

  if (dailySlot && dailySlot.isDailyOverride) {
    return {
      devotees: dailySlot.devotees || '',
      time: dailySlot.time || (svcMeta ? svcMeta.time : ''),
      status: dailySlot.status || 'pending'
    };
  }
  return {
    devotees: (weeklySlot && weeklySlot.devotees) || (dailySlot && dailySlot.devotees) || '',
    time: (weeklySlot && weeklySlot.time) || (dailySlot && dailySlot.time) || (svcMeta ? svcMeta.time : ''),
    status: (dailySlot && dailySlot.status) || 'pending'
  };
}

function extractActiveSlotNames(rawDevs) {
  const raw = String(rawDevs || '').trim();
  if (!raw || raw === '—' || raw === 'Unassigned') return [];
  if (raw.includes('❌')) {
    const parts = raw.split('❌');
    const sub = (parts[1] || '').trim();
    if (!sub || sub === '—' || sub === 'Unassigned') return [];
    return sub.split(/[&,]/).map(s => s.trim()).filter(Boolean);
  }
  return raw.split(/[&,]/).map(s => s.trim()).filter(Boolean);
}

function safeIdToken(str) {
  return String(str || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
}

/**
 * Synchronize personal service/duty notifications for today & tomorrow
 * for devotees who have a profile inside the website.
 */
async function syncDevoteeServiceNotifications() {
  const todayStr = getISTDateString(0);
  const tomorrowStr = getISTDateString(1);
  const targetDates = [
    { dateStr: todayStr, isToday: true, label: 'Today', shortDate: fmtShortDate(todayStr) },
    { dateStr: tomorrowStr, isToday: false, label: 'Tomorrow', shortDate: fmtShortDate(tomorrowStr) }
  ];

  const SharedProgramme = mongoose.models.SharedProgramme;

  const [devotees, rosters, sharedProgrammes, activities, batches, followups, outings, camps] = await Promise.all([
    Devotee.find({ status: { $ne: 'inactive' } }).lean(),
    DepartmentRoster.find({ deptKey: { $in: ['deity', 'cleaning'] } }).lean(),
    SharedProgramme ? SharedProgramme.find({ archived: false }).lean() : Promise.resolve([]),
    Activity.find({
      date: {
        $gte: new Date(todayStr + 'T00:00:00.000Z'),
        $lte: new Date(tomorrowStr + 'T23:59:59.999Z')
      }
    }).lean(),
    Batch.find({ status: 'Active' }).lean(),
    Followup.find({ status: 'Pending', due: { $in: [todayStr, tomorrowStr] } }).lean(),
    Outing.find({ status: { $ne: 'Completed' }, date: { $in: [todayStr, tomorrowStr] } }).lean(),
    Camp.find({ status: { $ne: 'Completed' } }).lean()
  ]);

  if (!devotees.length) return;

  const deityRoster = rosters.find(r => r.deptKey === 'deity');
  const cleaningRoster = rosters.find(r => r.deptKey === 'cleaning');

  const candidates = [];

  function queueNotif(dev, dateInfo, sourceKey, { title, body, em, category, link }) {
    const primaryDevId = dev.customId || dev._id.toString();
    const customId = `svc_${safeIdToken(primaryDevId)}_${dateInfo.dateStr}_${safeIdToken(sourceKey)}`;
    candidates.push({
      customId,
      devoteeId: primaryDevId,
      title,
      body,
      em: em || '🔔',
      category: category || 'Management',
      link: link || '#/today',
      read: false,
      date: new Date().toISOString()
    });
  }

  for (const dateInfo of targetDates) {
    const { dateStr, isToday, label, shortDate } = dateInfo;
    const prefix = isToday ? "Today's" : "Tomorrow's";
    const whenText = isToday ? `today (${shortDate})` : `tomorrow (${shortDate})`;
    const fullDay = getFullDayName(dateStr);

    // 1. Deity & Cleaning Department Rosters
    for (const [deptKey, roster, deptLabel, em, link] of [
      ['deity', deityRoster, 'Deity Seva', '🪔', '#/dept/dp3'],
      ['cleaning', cleaningRoster, 'Cleaning Seva', '🧹', '#/dept/dp8']
    ]) {
      if (!roster || !Array.isArray(roster.services)) continue;
      for (const svc of roster.services) {
        const slot = getEffectiveRosterSlot(roster, dateStr, svc.id);
        if (slot.status === 'done' || slot.status === 'missed') continue;
        const names = extractActiveSlotNames(slot.devotees);
        if (!names.length) continue;

        for (const dev of devotees) {
          if (names.some(nm => isDevoteeMatch(nm, dev))) {
            const timeStr = slot.time ? ` (${slot.time})` : '';
            queueNotif(dev, dateInfo, `${deptKey}_${svc.id}`, {
              title: `${em} ${prefix} ${deptLabel}: ${svc.name}${timeStr}`,
              body: `You are scheduled for ${svc.name} (${deptLabel}) ${whenText}${slot.time ? ' at ' + slot.time : ''}.`,
              em,
              category: 'Management',
              link
            });
          }
        }
      }
    }

    // 2. Deity Dressing Schedule
    if (deityRoster && Array.isArray(deityRoster.dressingSchedule)) {
      for (const entry of deityRoster.dressingSchedule) {
        if (!entry || entry.date !== dateStr) continue;
        const names = extractActiveSlotNames(entry.devotees);
        if (!names.length) continue;
        for (const dev of devotees) {
          if (names.some(nm => isDevoteeMatch(nm, dev))) {
            queueNotif(dev, dateInfo, `dressing_${entry.id || dateStr}`, {
              title: `🌺 ${prefix} Deity Dressing Seva`,
              body: `You are scheduled for Deity Dressing Seva ${whenText}.`,
              em: '🌺',
              category: 'Management',
              link: '#/dept/dp3'
            });
          }
        }
      }
    }

    // 3. SharedProgrammes (Seva, Service, Class, Event, Task, Responsibility)
    const coveredBatchIdsForDate = new Set();
    for (const sp of sharedProgrammes) {
      const r = sp.record || {};
      if (r.kind === 'template') continue;
      if (r.status === 'Cancelled' || r.status === 'Completed') continue;
      if (r.schedule?.noClass) {
        if (sp.batch) coveredBatchIdsForDate.add(sp.batch);
        continue;
      }
      const inRange = r.date === dateStr || (r.date && r.endDate && r.date <= dateStr && r.endDate >= dateStr);
      if (!inRange) continue;
      if (sp.batch) coveredBatchIdsForDate.add(sp.batch);

      const assignments = Array.isArray(sp.assignments) ? sp.assignments : [];
      for (const dev of devotees) {
        const myAsg = assignments.find(a =>
          isDevoteeMatch(a.devotee, dev) &&
          !['Declined', 'Cancelled', 'Excused', 'Completed by Another', 'Completed'].includes(a.state)
        );
        const isResponsible = r.responsible && isDevoteeMatch(r.responsible, dev);
        if (!myAsg && !isResponsible) continue;

        const actType = r.type || 'Service';
        const timeStr = r.start ? ` (${r.start}${r.end ? '–' + r.end : ''})` : '';
        const em = actType === 'Class' ? '📖' : actType === 'Event' ? '✨' : actType === 'Task' ? '✅' : actType === 'Responsibility' ? '🛡️' : '🛕';
        const cat = (actType === 'Class' || actType === 'Event' || sp.batch) ? 'Preaching' : 'Management';

        queueNotif(dev, dateInfo, `prog_${sp._id}`, {
          title: `${em} ${prefix} ${actType}: ${r.name}${timeStr}`,
          body: `You have ${actType.toLowerCase()} "${r.name}" ${whenText}${r.start ? ' at ' + r.start : ''}${r.location ? ' · ' + r.location : ''}.`,
          em,
          category: cat,
          link: `#/activity/${sp._id}`
        });
      }
    }

    // 4. Legacy / Direct Activity collection
    for (const act of activities) {
      if (['Cancelled', 'Completed', 'Missed', 'Excused'].includes(act.status)) continue;
      const actDate = act.date ? new Date(act.date).toISOString().slice(0, 10) : '';
      if (actDate !== dateStr) continue;
      const assignedIds = Array.isArray(act.assignedTo) ? act.assignedTo : [];
      if (!assignedIds.length) continue;

      for (const dev of devotees) {
        if (assignedIds.some(id => isDevoteeMatch(id, dev))) {
          const actType = act.type || 'Service';
          const timeStr = act.start ? ` (${act.start})` : '';
          const em = actType === 'Class' ? '📖' : actType === 'Event' ? '✨' : '🛕';
          queueNotif(dev, dateInfo, `act_${act.customId || act._id}`, {
            title: `${em} ${prefix} ${actType}: ${act.name}${timeStr}`,
            body: `You have ${actType.toLowerCase()} "${act.name}" ${whenText}${act.start ? ' at ' + act.start : ''}${act.location ? ' · ' + act.location : ''}.`,
            em,
            category: actType === 'Class' || actType === 'Event' ? 'Preaching' : 'Management',
            link: `#/activity/${act.customId || act._id}`
          });
        }
      }
    }

    // 5. Weekly Batch Classes (if not already overridden by SharedProgramme)
    for (const b of batches) {
      if (b.day !== fullDay) continue;
      const bIds = [b._id?.toString(), b.customId].filter(Boolean);
      if (bIds.some(id => coveredBatchIdsForDate.has(id))) continue;

      const stewards = [
        b.coordinator,
        b.secretary,
        b.incharge,
        ...(Array.isArray(b.facilitators) ? b.facilitators : []),
        ...(Array.isArray(b.volunteers) ? b.volunteers : [])
      ].filter(Boolean);

      if (!stewards.length) continue;
      for (const dev of devotees) {
        if (stewards.some(st => isDevoteeMatch(st, dev))) {
          const timeStr = b.time ? ` (${b.time})` : '';
          queueNotif(dev, dateInfo, `batch_${b.customId || b._id}`, {
            title: `📖 ${prefix} Batch Session: ${b.name}${timeStr}`,
            body: `Your batch "${b.name}" meets ${whenText}${b.time ? ' at ' + b.time : ''}.`,
            em: '📖',
            category: 'Preaching',
            link: `#/batch/${b.customId || b._id}`
          });
        }
      }
    }

    // 6. Follow-ups due on dateStr
    for (const fu of followups) {
      if (fu.due !== dateStr || !fu.assigned) continue;
      for (const dev of devotees) {
        if (isDevoteeMatch(fu.assigned, dev)) {
          const subj = fu.subjectName || fu.subject || 'Devotee';
          queueNotif(dev, dateInfo, `fu_${fu.customId || fu._id}`, {
            title: `⏰ ${prefix} Follow-up: ${subj}`,
            body: `Follow-up due ${whenText} for ${subj}${fu.purpose ? ' (' + fu.purpose + ')' : ''}.`,
            em: '⏰',
            category: fu.kind === 'Care' ? 'Care' : 'Preaching',
            link: fu.kind === 'Care' ? '#/care-followups' : '#/followups'
          });
        }
      }
    }

    // 7. Outings on dateStr
    for (const out of outings) {
      if (out.date !== dateStr) continue;
      const people = [out.coordinator, ...(Array.isArray(out.attendees) ? out.attendees : [])].filter(Boolean);
      for (const dev of devotees) {
        if (people.some(p => isDevoteeMatch(p, dev))) {
          queueNotif(dev, dateInfo, `outing_dev_${out.customId || out._id}`, {
            title: `🚌 ${prefix} Outing: ${out.name}`,
            body: `You are part of "${out.name}" at ${out.location || 'venue'} ${whenText}.`,
            em: '🚌',
            category: 'Community',
            link: '#/camps'
          });
        }
      }
    }

    // 8. Camps / Retreats covering dateStr
    for (const camp of camps) {
      const inRange = camp.startDate === dateStr || (camp.startDate && camp.endDate && camp.startDate <= dateStr && camp.endDate >= dateStr);
      if (!inRange || !camp.lead) continue;
      for (const dev of devotees) {
        if (isDevoteeMatch(camp.lead, dev)) {
          queueNotif(dev, dateInfo, `camp_dev_${camp.customId || camp._id}`, {
            title: `⛺ ${prefix} Camp Seva: ${camp.name}`,
            body: `You are leading "${camp.name}"${camp.loc ? ' at ' + camp.loc : ''} ${whenText}.`,
            em: '⛺',
            category: 'Care',
            link: '#/camps'
          });
        }
      }
    }
  }

  if (!candidates.length) return;

  const candidateIds = candidates.map(c => c.customId);
  const existingDocs = await Notification.find({ customId: { $in: candidateIds } }, { customId: 1 }).lean();
  const existingSet = new Set(existingDocs.map(d => d.customId));
  const toInsert = candidates.filter(c => !existingSet.has(c.customId));

  if (toInsert.length) {
    try {
      await Notification.insertMany(toInsert, { ordered: false });
    } catch (err) {
      // Ignore duplicate key errors (E11000) under concurrent requests
      if (err && err.code !== 11000 && !String(err.message).includes('E11000')) {
        console.warn('Notice inserting service notifications:', err.message);
      }
    }
  }
}

/**
 * Synchronize REAL system notifications based on live MongoDB records
 * (e.g. open camps, upcoming outings, pending devotee approvals, and devotee services for today & tomorrow)
 */
async function syncRealSystemNotifications() {
  try {
    // 1. Check for real open camps (e.g. Vrindavan Kartik Maha-Retreat)
    const openCamps = await Camp.find({ status: 'Open' }).lean();
    for (const camp of openCamps) {
      const notifId = 'camp_' + (camp.customId || camp._id.toString());
      const exists = await Notification.findOne({ customId: notifId });
      if (!exists) {
        await Notification.create({
          customId: notifId,
          devoteeId: 'all',
          title: `Registration Open: ${camp.name}`,
          body: camp.desc ? camp.desc.slice(0, 160) : `${camp.type || 'Camp'} scheduled for ${camp.dates} at ${camp.loc}.`,
          em: '⛺',
          category: 'Care',
          link: '#/camps',
          read: false,
          date: new Date().toISOString()
        });
      }
    }

    // 2. Check for real pending devotee registrations awaiting leader approval
    const pendingDevotees = await Devotee.find({ status: 'pending' }).lean();
    for (const dev of pendingDevotees) {
      const notifId = 'dev_pending_' + (dev.customId || dev._id.toString());
      const exists = await Notification.findOne({ customId: notifId });
      if (!exists) {
        await Notification.create({
          customId: notifId,
          devoteeId: 'all',
          title: `Devotee Approval: ${dev.name}`,
          body: `New devotee registration received for ${dev.name} (${dev.phone || 'No phone'}). Please review and approve access.`,
          em: '👤',
          category: 'Management',
          link: '#/devotees',
          read: false,
          date: new Date().toISOString()
        });
      }
    }

    // 3. Check for any upcoming non-completed outings
    const activeOutings = await Outing.find({ status: { $nin: ['Completed', 'completed'] } }).lean();
    for (const outing of activeOutings) {
      const notifId = 'outing_' + (outing.customId || outing._id.toString());
      const exists = await Notification.findOne({ customId: notifId });
      if (!exists) {
        await Notification.create({
          customId: notifId,
          devoteeId: 'all',
          title: `Upcoming Outing: ${outing.name}`,
          body: outing.description ? outing.description.slice(0, 160) : `${outing.category} at ${outing.location} on ${outing.date}.`,
          em: '🚌',
          category: 'Community',
          link: '#/camps',
          read: false,
          date: new Date().toISOString()
        });
      }
    }

    // 4. Sync personal service/duty notifications for today & tomorrow
    await syncDevoteeServiceNotifications();
  } catch (err) {
    console.error('Error synchronizing real notifications:', err.message);
  }
}

async function resolveDevoteeIdAliases(rawDevoteeId) {
  if (!rawDevoteeId) return [];
  const rawList = String(rawDevoteeId).split(',').map(s => s.trim()).filter(Boolean);
  const aliases = new Set(rawList);
  try {
    const orConds = [];
    for (const id of rawList) {
      orConds.push({ customId: id });
      if (/^[0-9a-fA-F]{24}$/.test(id)) {
        orConds.push({ _id: id });
      }
    }
    if (orConds.length) {
      const devs = await Devotee.find({ $or: orConds }, { _id: 1, customId: 1 }).lean();
      for (const d of devs) {
        if (d._id) aliases.add(d._id.toString());
        if (d.customId) aliases.add(d.customId);
      }
    }
  } catch (err) {
    console.warn('Notice resolving devotee aliases:', err.message);
  }
  return [...aliases];
}

// @route   GET /api/notifications
// @desc    Get all real notifications (optionally filtered by devoteeId, category, unread)
router.get('/', async (req, res) => {
  try {
    await syncRealSystemNotifications();

    const query = {
      dismissed: { $ne: true }
    };

    if (req.query.category && req.query.category !== 'All') {
      query.category = req.query.category;
    }
    if (req.query.unread === 'true') {
      query.read = false;
    }
    if (req.query.devoteeId) {
      const aliases = await resolveDevoteeIdAliases(req.query.devoteeId);
      query.$or = [
        { devoteeId: 'all' },
        { devoteeId: { $in: aliases } }
      ];
    }

    const notifs = await Notification.find(query).sort({ createdAt: -1, date: -1 }).lean();

    // Normalize id field for frontend compatibility
    const formatted = notifs.map(n => ({
      ...n,
      id: n.customId || n._id.toString()
    }));

    const unreadCount = formatted.filter(n => !n.read).length;

    res.json({
      success: true,
      count: formatted.length,
      unreadCount,
      notifications: formatted
    });
  } catch (err) {
    console.error('Error fetching real notifications:', err.message);
    res.status(500).json({ success: false, message: 'Server error fetching notifications' });
  }
});

// @route   POST /api/notifications
// @desc    Create a new real notification
router.post('/', async (req, res) => {
  try {
    const { title, body, em, category, link, devoteeId, customId } = req.body;

    if (!title || !body) {
      return res.status(400).json({ success: false, message: 'Title and body are required' });
    }

    const generatedId = customId || ('notif_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));

    const notification = await Notification.create({
      customId: generatedId,
      devoteeId: devoteeId || 'all',
      title,
      body,
      em: em || '🔔',
      category: category || 'General',
      link: link || '',
      read: false,
      date: new Date().toISOString()
    });

    res.status(201).json({
      success: true,
      notification: {
        ...notification.toObject(),
        id: notification.customId || notification._id.toString()
      }
    });
  } catch (err) {
    console.error('Error creating real notification:', err.message);
    res.status(500).json({ success: false, message: 'Server error creating notification' });
  }
});

// @route   POST /api/notifications/mark-all-read
// @desc    Mark all notifications as read
router.post('/mark-all-read', async (req, res) => {
  try {
    const filter = { dismissed: { $ne: true } };
    if (req.body.devoteeId) {
      const aliases = await resolveDevoteeIdAliases(req.body.devoteeId);
      filter.$or = [
        { devoteeId: 'all' },
        { devoteeId: { $in: aliases } }
      ];
    }
    const result = await Notification.updateMany(filter, { $set: { read: true } });
    res.json({ success: true, message: 'All notifications marked as read', modifiedCount: result.modifiedCount });
  } catch (err) {
    console.error('Error marking all notifications read:', err.message);
    res.status(500).json({ success: false, message: 'Server error updating notifications' });
  }
});

// @route   PATCH /api/notifications/:id/read
// @desc    Mark a single notification as read
router.patch('/:id/read', async (req, res) => {
  try {
    const target = req.params.id;
    let notif = await Notification.findOne({ customId: target });
    if (!notif && target.match(/^[0-9a-fA-F]{24}$/)) {
      notif = await Notification.findById(target);
    }
    if (!notif) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }

    notif.read = true;
    await notif.save();

    res.json({
      success: true,
      notification: {
        ...notif.toObject(),
        id: notif.customId || notif._id.toString()
      }
    });
  } catch (err) {
    console.error('Error marking notification as read:', err.message);
    res.status(500).json({ success: false, message: 'Server error updating notification' });
  }
});

// Also support PUT /api/notifications/:id/read
router.put('/:id/read', async (req, res) => {
  try {
    const target = req.params.id;
    let notif = await Notification.findOne({ customId: target });
    if (!notif && target.match(/^[0-9a-fA-F]{24}$/)) {
      notif = await Notification.findById(target);
    }
    if (!notif) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }

    notif.read = true;
    await notif.save();

    res.json({
      success: true,
      notification: {
        ...notif.toObject(),
        id: notif.customId || notif._id.toString()
      }
    });
  } catch (err) {
    console.error('Error marking notification as read:', err.message);
    res.status(500).json({ success: false, message: 'Server error updating notification' });
  }
});

// @route   DELETE /api/notifications/:id
// @desc    Delete a notification permanently (marks as dismissed so sync won't recreate it)
router.delete('/:id', async (req, res) => {
  try {
    const target = req.params.id;
    const query = {
      $or: [
        { customId: target }
      ]
    };
    if (target.match(/^[0-9a-fA-F]{24}$/)) {
      query.$or.push({ _id: target });
    }

    const updated = await Notification.updateMany(query, { $set: { dismissed: true, read: true } });

    res.json({
      success: true,
      message: 'Notification deleted successfully',
      deletedCount: updated.modifiedCount
    });
  } catch (err) {
    console.error('Error deleting notification:', err.message);
    res.status(500).json({ success: false, message: 'Server error deleting notification' });
  }
});

// @route   POST /api/notifications/clear-read
// @desc    Clear all read notifications permanently
router.post('/clear-read', async (req, res) => {
  try {
    const filter = { read: true, dismissed: { $ne: true } };
    if (req.body.devoteeId) {
      const aliases = await resolveDevoteeIdAliases(req.body.devoteeId);
      filter.$or = [
        { devoteeId: 'all' },
        { devoteeId: { $in: aliases } }
      ];
    }
    const result = await Notification.updateMany(filter, { $set: { dismissed: true } });
    res.json({ success: true, message: 'Read notifications cleared', deletedCount: result.modifiedCount });
  } catch (err) {
    console.error('Error clearing read notifications:', err.message);
    res.status(500).json({ success: false, message: 'Server error clearing notifications' });
  }
});

module.exports = router;
