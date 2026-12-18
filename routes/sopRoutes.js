const express = require('express');
const mongoose = require('mongoose');
const { protect } = require('../middleware/auth');
const router = express.Router();
const Schema = mongoose.Schema;
const sopSchema = new Schema({
  recordId: { type: String, required: true, unique: true },
  revision: { type: Number, required: true },
  record: { type: Schema.Types.Mixed, required: true }
}, { timestamps: true });
const progressSchema = new Schema({
  owner: { type: Schema.Types.ObjectId, required: true },
  sop: { type: String, required: true },
  revision: { type: Number, required: true },
  index: { type: Number, required: true },
  done: { type: Boolean, required: true }
});
progressSchema.index({ owner: 1, sop: 1, revision: 1, index: 1 }, { unique: true });
const SOP = mongoose.models.SharedSop || mongoose.model('SharedSop', sopSchema);
const Progress = mongoose.models.SharedSopProgress || mongoose.model('SharedSopProgress', progressSchema);
const editorRoles = new Set(['admin', 'area_leader', 'counsellor','co_director','assistant_director', 'coordinator', 'internal_manager']);
function editor(u) {
  return editorRoles.has(u.role);
}
router.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  return process.env.JWT_SECRET ? next() : res.status(503).json({ success: false });
}, protect, (req, res, next) => {
  if (req.user.active !== false && req.user.approvalStatus === 'approved') return next();
  return res.status(403).json({ success: false });
});
const validId = id => /^[a-zA-Z0-9_-]{1,80}$/.test(id);
function sanitize(input, id) {
  if (!input || typeof input.name !== 'string' || !input.name.trim() ||
      input.name.length > 200 || !['Active', 'Archived'].includes(input.status)) return null;
  const str = (v, n = 2000) => typeof v === 'string' ? v.slice(0, n) : '';
  const list = (v, n) => Array.isArray(v) ? v.slice(0, n).filter(x => x && typeof x === 'object') : [];
  return {
    id, name: input.name.trim(), dept: str(input.dept || input.cat, 120), cat: str(input.dept || input.cat, 120),
    status: input.status, freq: str(input.freq, 50), version: str(input.version, 40), updated: str(input.updated, 40),
    standardsList: list(input.standardsList, 80).map(x => ({ k: str(x.k, 100), l: str(x.l, 200), q: str(x.q), a: str(x.a, 5000) })),
    checklist: list(input.checklist, 150).map(x => ({ t: str(x.t, 3000) })).filter(x => x.t),
    versions: list(input.versions, 100).map(x => ({ v: str(x.v, 40), at: str(x.at, 40) })),
    purpose: str(input.purpose, 5000), scope: str(input.scope, 5000), standards: str(input.standards, 5000),
    escalation: str(input.escalation, 5000)
  };
}
router.get('/', async (req, res, next) => {
  try {
    const docs = await SOP.find(editor(req.user) ? {} : { 'record.status': 'Active' }).sort({ recordId: 1 }).lean();
    const ticks = await Progress.find({ owner: req.user._id, done: true }).select('sop revision index').lean();
    const checks = new Set(ticks.map(t => [t.sop, t.revision, t.index].join(':')));
    res.json({ success: true, sops: docs.map(d => ({
      ...d.record, sharedRevision: d.revision,
      checklist: (d.record.checklist || []).map((c, i) => ({ t: c.t, done: checks.has([d.recordId, d.revision, i].join(':')) }))
    })) });
  } catch (err) { next(err); }
});
router.put('/:id', async (req, res, next) => {
  if (!editor(req.user)) return res.status(403).json({ success: false });
  const { id } = req.params;
  const revision = req.body?.revision;
  const record = validId(id) && sanitize(req.body?.record, id);
  if (!record || !Number.isSafeInteger(revision) || revision < 0) return res.status(400).json({ success: false });
  try {
    if (revision === 0) {
      if (record.status !== 'Active') return res.status(400).json({ success: false });
      const created = await SOP.create({ recordId: id, revision: 1, record });
      return res.status(201).json({ success: true, sop: { ...created.record, sharedRevision: 1 } });
    }
    const updated = await SOP.findOneAndUpdate({ recordId: id, revision }, { $set: { record }, $inc: { revision: 1 } }, { new: true }).lean();
    if (!updated) return res.status(409).json({ success: false, message: 'This SOP changed on another device. Reopen it before saving.' });
    return res.json({ success: true, sop: { ...updated.record, sharedRevision: updated.revision } });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ success: false, message: 'A shared copy already exists.' });
    return next(err);
  }
});
router.put('/:id/checklist/:index', async (req, res, next) => {
  const { id } = req.params;
  const index = Number(req.params.index);
  const { revision, done } = req.body || {};
  if (!validId(id) || !/^\d{1,3}$/.test(req.params.index) || !Number.isSafeInteger(revision) || revision < 1 || typeof done !== 'boolean') return res.status(400).json({ success: false });
  try {
    const sop = await SOP.findOne({ recordId: id, revision, 'record.status': 'Active' }).lean();
    if (!sop?.record.checklist?.[index]) return res.status(409).json({ success: false });
    await Progress.updateOne({ owner: req.user._id, sop: id, revision, index }, { $set: { done } }, { upsert: true });
    return res.json({ success: true, done });
  } catch (err) { return next(err); }
});
module.exports = router;
