const express = require('express');
const router = express.Router();
const { Department } = require('../models');

const { protect } = require('../middleware/auth');
const departmentWriters = new Set(['admin', 'area_leader', 'counsellor','co_director','assistant_director']);
const managementEditors = new Set(['coordinator','internal_manager']);
const managementFields = ['name','desc','icon','color','reportFreq'];
router.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
router.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  if (req.method === 'POST' && req.path.replace(/\/$/, '') === '/sync') {
    return res.status(410).json({ success: false, message: 'Bulk browser sync is retired. Reload the app.' });
  }
  if (!process.env.JWT_SECRET) return res.status(503).json({ success: false });
  return protect(req, res, () => {
    if (req.user.active === false || req.user.approvalStatus !== 'approved') return res.status(403).json({ success: false });
    if (departmentWriters.has(req.user.role)) return next();
    if (req.method === 'PUT' && managementEditors.has(req.user.role)) {
      req.editManagementBasics = true;
      return next();
    }
    return res.status(403).json({ success: false });
  });
});
// @route   GET /api/departments
// @desc    Get all departments from MongoDB
router.get('/', async (req, res) => {
  try {
    const departments = await Department.find().sort({ createdAt: 1 });
    res.json({
      success: true,
      count: departments.length,
      departments
    });
  } catch (err) {
    console.error('Error fetching departments:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   POST /api/departments
// @desc    Create or upsert a department
router.post('/', async (req, res) => {
  try {
    const d = req.body;
    const cid = d.id || d.customId || `dp_${Date.now().toString(36)}`;
    const updateData = {
      customId: cid,
      name: d.name,
      desc: d.desc || '',
      icon: d.icon || '🏛️',
      color: d.color || '#C9601B',
      category: d.category || 'Facilities',
      reportFreq: d.reportFreq || 'Weekly',
      module: d.module || null,
      head: d.head || null,
      incharge: d.incharge || '',
      assistants: d.assistants || [],
      status: d.status || 'Active',
      perf: typeof d.perf === 'number' ? d.perf : 80,
      budget: d.budget || { allocated: 0, spent: 0 }
    };

    const match = await Department.exists({ $or: [{ customId: cid }, { name: d.name }] });
    if (match) return res.status(409).json({ success: false, message: 'Department already exists. Reload the shared list before editing.' });
    const doc = await Department.create(updateData);
    res.status(201).json({
      success: true,
      department: doc
    });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ success: false, message: 'Department already exists.' });
    console.error('Error creating department:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   PUT /api/departments/:id
// @desc    Update a department by customId or _id
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const d = req.body;
    const filter = mongooseIdValid(id) ? { _id: id } : { customId: id };

    if (req.editManagementBasics) {
      if (!d || typeof d !== 'object' || Array.isArray(d) || !Object.keys(d).length || Object.keys(d).some(k => !managementFields.includes(k)))
        return res.status(403).json({ success:false, message:'Only department details can be edited with this role.' });
      const unit = await Department.findOne(filter);
      if (!unit || unit.status !== 'Active' || String(unit.category || '').trim().toLowerCase() === 'preaching')
        return res.status(404).json({ success:false, message:'No active Management department found.' });
      const updated = await Department.findOneAndUpdate({...filter,status:'Active',category:unit.category ?? null}, {$set:d}, {new:true,runValidators:true});
      if (!updated) return res.status(409).json({success:false,message:'The department changed. Reload before editing.'});
      return res.json({success:true,department:updated});
    }

    const updateFields = {};
    if (d.name !== undefined) updateFields.name = d.name;
    if (d.desc !== undefined) updateFields.desc = d.desc;
    if (d.icon !== undefined) updateFields.icon = d.icon;
    if (d.color !== undefined) updateFields.color = d.color;
    if (d.category !== undefined) updateFields.category = d.category;
    if (d.reportFreq !== undefined) updateFields.reportFreq = d.reportFreq;
    if (d.module !== undefined) updateFields.module = d.module;
    if (d.head !== undefined) updateFields.head = d.head;
    if (d.incharge !== undefined) updateFields.incharge = d.incharge;
    if (d.assistants !== undefined) updateFields.assistants = d.assistants;
    if (d.status !== undefined) updateFields.status = d.status;
    if (d.perf !== undefined) updateFields.perf = d.perf;
    if (d.budget !== undefined) updateFields.budget = d.budget;

    const doc = await Department.findOneAndUpdate(filter, { $set: updateFields }, { new: true, runValidators: true });
    if (!doc) {
      // Try fallback by name
      const fallbackDoc = await Department.findOneAndUpdate({ name: d.name || id }, { $set: updateFields }, { new: true, runValidators: true });
      if (!fallbackDoc) {
        return res.status(404).json({ success: false, message: 'Department not found' });
      }
      return res.json({ success: true, department: fallbackDoc });
    }

    res.json({
      success: true,
      department: doc
    });
  } catch (err) {
    console.error('Error updating department:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   DELETE /api/departments/:id
// @desc    Delete department from MongoDB
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const filter = mongooseIdValid(id) ? { _id: id } : { customId: id };

    let doc = await Department.findOneAndDelete(filter);
    if (!doc) {
      doc = await Department.findOneAndDelete({ name: id });
    }

    res.json({
      success: true,
      deleted: !!doc,
      message: 'Department deleted from database'
    });
  } catch (err) {
    console.error('Error archiving department:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

function mongooseIdValid(id) {
  return /^[0-9a-fA-F]{24}$/.test(id);
}

module.exports = router;

