const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { Batch } = require('../models');

const isValidObjId = (id) => mongoose.Types.ObjectId.isValid(id) && String(new mongoose.Types.ObjectId(id)) === String(id);

let gaurvaniLevelMigrated = false;

// @route   GET /api/batches
router.get('/', async (req, res) => {
  try {
    if (!gaurvaniLevelMigrated) {
      gaurvaniLevelMigrated = true;
      await Batch.updateMany(
        { $or: [{ customId: 'b8' }, { name: 'Gaurvani Sabha' }], level: 3 },
        { $set: { level: 4 } }
      );
      await Batch.updateMany(
        { $or: [{ customId: 'b1' }, { name: 'Taksharya' }] },
        { $set: { name: 'Gita for Life' } }
      );
    }
    const batches = await Batch.find().sort({ level: 1, createdAt: 1 }).lean();
    res.json({ success: true, count: batches.length, batches });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   POST /api/batches
router.post('/', async (req, res) => {
  try {
    const b = req.body || {};
    const cid = b.id || b.customId || `b_${Date.now().toString(36)}`;
    const updateData = {
      customId: cid,
      name: b.name,
      desc: b.desc || '',
      level: Number(b.level) || 1,
      day: b.day || 'Thu',
      time: b.time || '7:00 pm',
      freq: b.freq || 'Weekly',
      status: b.status || 'Active',
      coordinator: isValidObjId(b.coordinator) ? b.coordinator : null,
      incharge: isValidObjId(b.incharge) ? b.incharge : null,
      facilitators: Array.isArray(b.facilitators) ? b.facilitators.filter(isValidObjId) : [],
      volunteers: Array.isArray(b.volunteers) ? b.volunteers.filter(isValidObjId) : [],
      budget: b.budget || { allocated: 0, spent: 0 }
    };
    const doc = await Batch.findOneAndUpdate(
      { $or: [{ customId: cid }, { name: b.name }] },
      { $set: updateData },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    res.status(201).json({ success: true, batch: doc });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   PUT /api/batches/:id
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const b = req.body || {};
    const filter = isValidObjId(id) ? { _id: id } : { customId: id };
    const updateFields = {};
    if (b.name !== undefined) updateFields.name = b.name;
    if (b.desc !== undefined) updateFields.desc = b.desc;
    if (b.level !== undefined) updateFields.level = Number(b.level) || 1;
    if (b.day !== undefined) updateFields.day = b.day;
    if (b.time !== undefined) updateFields.time = b.time;
    if (b.freq !== undefined) updateFields.freq = b.freq;
    if (b.status !== undefined) updateFields.status = b.status;
    if (b.budget !== undefined) updateFields.budget = b.budget;
    if (b.coordinator !== undefined) updateFields.coordinator = isValidObjId(b.coordinator) ? b.coordinator : null;
    if (b.incharge !== undefined) updateFields.incharge = isValidObjId(b.incharge) ? b.incharge : null;

    let doc = await Batch.findOneAndUpdate(filter, { $set: updateFields }, { new: true });
    if (!doc && b.name) {
      doc = await Batch.findOneAndUpdate({ name: b.name }, { $set: updateFields }, { new: true });
    }
    if (!doc) return res.status(404).json({ success: false, message: 'Batch not found' });
    res.json({ success: true, batch: doc });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   DELETE /api/batches/:id
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const filter = isValidObjId(id) ? { _id: id } : { customId: id };
    let doc = await Batch.findOneAndDelete(filter);
    if (!doc) doc = await Batch.findOneAndDelete({ name: id });
    res.json({ success: true, deleted: !!doc });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
