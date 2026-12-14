const express = require('express');
const router = express.Router();
const { DepartmentRoster } = require('../models');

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
    res.json({
      success: true,
      rosters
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
    res.json({
      success: true,
      roster: roster || null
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

    const doc = await DepartmentRoster.findOneAndUpdate(
      { deptKey },
      { $set: updateData },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.json({
      success: true,
      roster: doc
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
    const { dayKey, serviceId, devotees, time } = req.body || {};
    if (!dayKey || !serviceId) {
      return res.status(400).json({ success: false, message: 'dayKey and serviceId are required' });
    }

    const doc = await DepartmentRoster.findOne({ deptKey });
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Roster not found' });
    }

    const weeklySlots = doc.weeklySlots || {};
    if (!weeklySlots[dayKey]) weeklySlots[dayKey] = {};
    const existing = weeklySlots[dayKey][serviceId] || {};
    weeklySlots[dayKey][serviceId] = {
      ...existing,
      devotees: devotees !== undefined ? devotees : (existing.devotees || ''),
      time: time !== undefined ? time : (existing.time || '')
    };

    const slots = doc.slots || {};
    Object.keys(slots).forEach(dateStr => {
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

    res.json({ success: true, roster: updated });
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

    const updated = await DepartmentRoster.findOneAndUpdate(
      { deptKey },
      { $set: { slots } },
      { new: true }
    );

    res.json({ success: true, roster: updated });
  } catch (err) {
    console.error('Error updating daily slot:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
