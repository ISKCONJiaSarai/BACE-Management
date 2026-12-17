const express = require('express');
const router = express.Router();
const { DepartmentRoster } = require('../models');

const cleaning = require('../public/cleaning-roster');
const cleaningServices = cleaning.services.map(s => ({...s}));

function cleanRosterView(doc) {
  if (!doc || doc.deptKey !== 'cleaning') return doc;
  const raw = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {...raw, ...cleaning.normalize(raw)};
}

async function ensureCleaningServices(doc) {
  if (doc && JSON.stringify(doc.services) !== JSON.stringify(cleaningServices)) {
    await DepartmentRoster.updateOne({ _id: doc._id }, { $set: { services: cleaningServices } });
  }
}

const VALID_DEPTS = new Set(['deity', 'cleaning']);

function getDayKey(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] || 'Mon';
}

// @route   GET /api/rosters
// @desc    Get all department rosters (deity & cleaning) from MongoDB
router.get('/', async (req, res) => {
  try {
    const rosters = await DepartmentRoster.find({ deptKey: { $in: ['deity', 'cleaning'] } });
    await ensureCleaningServices(rosters.find(r => r.deptKey === 'cleaning'));
    res.json({
      success: true,
      rosters: rosters.map(cleanRosterView)
    });
  } catch (err) {
    console.error('Error fetching rosters:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   GET /api/rosters/:deptKey
// @desc    Get a single department roster from MongoDB
router.get('/:deptKey', async (req, res) => {
  try {
    const { deptKey } = req.params;
    if (!VALID_DEPTS.has(deptKey)) {
      return res.status(400).json({ success: false, message: 'Invalid department key' });
    }
    const roster = await DepartmentRoster.findOne({ deptKey });
    if (deptKey === 'cleaning') await ensureCleaningServices(roster);
    res.json({
      success: true,
      roster: cleanRosterView(roster) || null
    });
  } catch (err) {
    console.error('Error fetching roster:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   PUT /api/rosters/:deptKey
// @desc    Upsert full department roster (weeklySlots, slots, services, dressingSchedule)
async function upsertRosterHandler(req, res) {
  try {
    const { deptKey } = req.params;
    if (!VALID_DEPTS.has(deptKey)) {
      return res.status(400).json({ success: false, message: 'Invalid department key' });
    }

    const { services, weeklySlots, slots, dressingSchedule } = req.body || {};
    const updateData = { deptKey };
    if (Array.isArray(services)) updateData.services = services;
    if (weeklySlots && typeof weeklySlots === 'object') updateData.weeklySlots = weeklySlots;
    if (slots && typeof slots === 'object') updateData.slots = slots;
    if (Array.isArray(dressingSchedule)) updateData.dressingSchedule = dressingSchedule;

    if (deptKey === 'cleaning') {
      const canonical = cleaning.normalize(updateData);
      updateData.services = canonical.services;
      if (updateData.weeklySlots) updateData.weeklySlots = canonical.weeklySlots;
      if (updateData.slots) {
        const prior = await DepartmentRoster.findOne({ deptKey }).lean();
        const combined = { ...(prior?.slots || {}) };
        for (const [date, row] of Object.entries(canonical.slots)) combined[date] = { ...(combined[date] || {}), ...row };
        updateData.slots = combined;
      }
    }

    const doc = await DepartmentRoster.findOneAndUpdate(
      { deptKey },
      { $set: updateData },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.json({
      success: true,
      roster: cleanRosterView(doc)
    });
  } catch (err) {
    console.error('Error saving roster:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

router.put('/:deptKey', upsertRosterHandler);
router.post('/:deptKey', upsertRosterHandler);

// @route   PATCH /api/rosters/:deptKey/weekly
// @desc    Update a single weekly master slot and reflect on non-overridden daily slots
router.patch('/:deptKey/weekly', async (req, res) => {
  try {
    const { deptKey } = req.params;
    if (!VALID_DEPTS.has(deptKey)) {
      return res.status(400).json({ success: false, message: 'Invalid department key' });
    }
    const { dayKey, serviceId, devotees, time, western, indian } = req.body || {};
    if (!dayKey || !serviceId) {
      return res.status(400).json({ success: false, message: 'dayKey and serviceId are required' });
    }

    const doc = await DepartmentRoster.findOne({ deptKey });
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Roster not found' });
    }

    if (deptKey === 'cleaning' && !(cleaning.days.includes(dayKey) && (cleaning.dailyIds.has(serviceId) || (dayKey === 'Sun' && serviceId === cleaning.sundayId)))) {
      return res.status(400).json({ success: false, message: 'Invalid cleaning service for this day' });
    }
    const weeklySlots = doc.weeklySlots || {};
    if (!weeklySlots[dayKey]) weeklySlots[dayKey] = {};
    const existing = weeklySlots[dayKey][serviceId] || {};
    weeklySlots[dayKey][serviceId] = {
      ...existing,
      devotees: devotees !== undefined ? devotees : (existing.devotees || ''),
      time: time !== undefined ? time : (existing.time || '')
    };

    if (deptKey === 'cleaning') {
      if (serviceId === cleaning.sundayId) weeklySlots.Sun[serviceId] = { western: typeof western === 'string' ? western.trim() : existing.western || '', indian: typeof indian === 'string' ? indian.trim() : existing.indian || '' };
      else weeklySlots[dayKey][serviceId].time = cleaning.time;
    }
    const slots = doc.slots || {};
    if (deptKey === 'cleaning') cleaning.syncDaily({slots, weeklySlots}, dayKey, serviceId, new Date(Date.now() + 19800000).toISOString().slice(0,10));
    else Object.keys(slots).forEach(dateStr => {
      if (getDayKey(dateStr) === dayKey && slots[dateStr] && slots[dateStr][serviceId] && !slots[dateStr][serviceId].isDailyOverride) {
        slots[dateStr][serviceId].devotees = weeklySlots[dayKey][serviceId].devotees;
        if (weeklySlots[dayKey][serviceId].time) {
          slots[dateStr][serviceId].time = weeklySlots[dayKey][serviceId].time;
        }
      }
    });

    const updated = await DepartmentRoster.findOneAndUpdate(
      { deptKey },
      { $set: { weeklySlots, slots } },
      { new: true }
    );

    res.json({ success: true, roster: cleanRosterView(updated) });
  } catch (err) {
    console.error('Error updating weekly slot:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   PATCH /api/rosters/:deptKey/daily
// @desc    Update a single daily slot without modifying weeklySlots
router.patch('/:deptKey/daily', async (req, res) => {
  try {
    const { deptKey } = req.params;
    if (!VALID_DEPTS.has(deptKey)) {
      return res.status(400).json({ success: false, message: 'Invalid department key' });
    }
    const { dateStr, serviceId, devotees, time, status, isDailyOverride } = req.body || {};
    if (!dateStr || !serviceId) {
      return res.status(400).json({ success: false, message: 'dateStr and serviceId are required' });
    }

    const doc = await DepartmentRoster.findOne({ deptKey });
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Roster not found' });
    }

    const toilet = deptKey === 'cleaning' ? cleaning.sundayById.get(serviceId) : null;
    if (deptKey === 'cleaning' && (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !(cleaning.dailyIds.has(serviceId) || (toilet && cleaning.dayKey(dateStr) === 'Sun')))) {
      return res.status(400).json({ success: false, message: 'Invalid daily cleaning service' });
    }
    const slots = doc.slots || {};
    if (!slots[dateStr]) slots[dateStr] = {};
    const existing = slots[dateStr][serviceId] || {};
    slots[dateStr][serviceId] = {
      ...existing,
      devotees: devotees !== undefined ? devotees : (existing.devotees || ''),
      time: time !== undefined ? time : (existing.time || ''),
      status: status !== undefined ? status : (existing.status || 'pending'),
      isDailyOverride: isDailyOverride !== undefined ? Boolean(isDailyOverride) : true
    };

    if (deptKey === 'cleaning') slots[dateStr][serviceId].time = toilet ? '' : cleaning.time;
    const updated = await DepartmentRoster.findOneAndUpdate(
      { deptKey },
      { $set: { slots } },
      { new: true }
    );

    res.json({ success: true, roster: cleanRosterView(updated) });
  } catch (err) {
    console.error('Error updating daily slot:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
