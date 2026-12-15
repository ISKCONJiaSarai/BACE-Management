const express = require('express');
const router = express.Router();
const { Contact } = require('../models');
const { both,guard }=require('./outreachAccess');
router.use(...guard);

// @route   GET /api/contacts
// @desc    Get all outreach contacts (separate from Devotee database)
router.get('/', async (req, res, next) => {
  try {
    const docs = await Contact.find(req.outreach.contacts).sort({ updatedAt: -1 }).lean();
    const data = docs.map(c => ({
      ...c,
      id: c.customId || c._id.toString(),
      _id: c._id.toString()
    }));
    res.json({ success: true, count: data.length, data });
  } catch (err) {
    if(err.code===11000)return res.status(409).json({message:'This record changed; reload and retry.'});
    next(err);
  }
});

// @route   POST /api/contacts
// @desc    Create or upsert an outreach contact
router.post('/', async (req, res, next) => {
  try {
    const p = req.body || {};
    if (!p.name || !String(p.name).trim()) {
      return res.status(400).json({ success: false, message: 'Contact name is required' });
    }
    const customId = p.customId || p.id || `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const updateData = {
      customId,
      name: String(p.name).trim(),
      phone: p.phone || '',
      email: p.email || '',
      org: p.org || '',
      profession: p.profession || '',
      source: p.source || 'Other',
      stage: p.stage || 'First Contact',
      batch: p.batch || '',
      classes: Number(p.classes) || 0,
      last: p.last || new Date().toISOString().slice(0, 10),
      notes: p.notes || '',
      owner: p.owner || (!req.outreach.global?req.outreach.person[0]:'') || '',
      timeline: Array.isArray(p.timeline) ? p.timeline : []
    };
    if(!req.outreach.allows(updateData,'contact'))return res.sendStatus(403);
    const prior=await Contact.findOne({customId}).lean();
    if(prior&&!req.outreach.allows(prior,'contact'))return res.sendStatus(404);
    const doc=prior?await Contact.findOneAndUpdate(both({_id:prior._id,updatedAt:prior.updatedAt},req.outreach.contacts),{$set:updateData},{new:true,runValidators:true}):await Contact.create(updateData);
    if(!doc)return res.status(409).json({message:'This record changed; reload and retry.'});

    res.status(201).json({
      success: true,
      data: { ...doc.toObject(), id: doc.customId || doc._id.toString(), _id: doc._id.toString() }
    });
  } catch (err) {
    if(err.code===11000)return res.status(409).json({message:'This record changed; reload and retry.'});
    next(err);
  }
});

// @route   DELETE /api/contacts/:id
// @desc    Delete a contact
router.delete('/:id', async (req, res, next) => {
  try {
    const id = req.params.id;
    const deleted = await Contact.findOneAndDelete(both(req.outreach.contacts,{
      $or: [
        ...(id.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: id }] : []),
        { customId: id }
      ]
    }));
    if (!deleted) return res.status(404).json({ success: false, message: 'Contact not found' });
    res.json({ success: true, message: 'Contact deleted' });
  } catch (err) {
    if(err.code===11000)return res.status(409).json({message:'This record changed; reload and retry.'});
    next(err);
  }
});

module.exports = router;
