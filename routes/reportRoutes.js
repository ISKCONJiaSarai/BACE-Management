const express = require('express');
const mongoose = require('mongoose');
const { createHash } = require('node:crypto');
const { protect } = require('../middleware/auth');
const { rights, scopes }=require('../middleware/preachingAccess');
const { Department, Batch } = require('../models');
const router = express.Router();
const schema = new mongoose.Schema({
  _id: String, kind: String, scope: String, periodKey: String,
  revision: Number, status: String, record: mongoose.Schema.Types.Mixed
}, { timestamps: true });
schema.index({ scope: 1, periodKey: -1 });
const Report = mongoose.models.SharedReport || mongoose.model('SharedReport', schema);
const admins = new Set(['admin', 'area_leader', 'counsellor','co_director','assistant_director', 'coordinator']);
const departmental = role => role === 'internal_manager';
const preaching = role => role === 'preaching_manager';
const isBatch = kind => kind !== 'department';
const kindNames = { department: 'Department weekly', preaching: 'Preaching weekly', narrative: 'Preaching monthly narrative' };
const validRef = x => typeof x === 'string' && /^[\w-]{1,100}$/.test(x);
const idOf = x => String(x?._id || x || '');
const dateValid = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
const dateIST = () => new Date(Date.now() + 19800000).toISOString().slice(0,10);
function approve(user, kind) {
  return admins.has(user.role) || (isBatch(kind) ? preaching(user.role) : departmental(user.role));
}
function scopeFilter(ref) {
  return /^[a-f0-9]{24}$/i.test(ref) ? { $or: [{_id:ref},{customId:ref}] } : { customId:ref };
}
async function scopeFor(kind, ref) {
  return (isBatch(kind) ? Batch : Department).findOne(scopeFilter(ref)).lean();
}
function permitted(user, devotee, kind, scope) {
  if (isBatch(kind)) return rights(user,devotee,scope).report;
  if (approve(user, kind)) return true;
  if (!devotee?._id || !scope) return false;
  const did = idOf(devotee);

  return idOf(scope.head) === did || String(scope.head || '') === String(devotee.customId || did) ||
    idOf(scope.incharge) === did || (validRef(devotee.customId) && scope.incharge === devotee.customId) ||
    (user.role === 'dept_head' && idOf(devotee.dept) === idOf(scope));
}
function publicRecord(d) {
  return { ...d.record, id: d._id, reportType: d.kind, kind: kindNames[d.kind], periodKey: d.periodKey,
    revision: d.revision, status: d.status };
}
function payloadFor(input, kind) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const textKeys = kind === 'department' ? ['activities','challenges','needs','next'] : ['story','challenges','next'];
  const numKeys = kind === 'department' ? ['attendance','volunteers','pending'] :
    kind === 'preaching' ? ['attendance','newContacts','followups','classes'] : [];
  const result = {};
  for (const key of textKeys) {
    if (input[key] !== undefined && (typeof input[key] !== 'string' || input[key].length > 6000)) return null;
    result[key] = input[key] || '';
  }
  for (const key of numKeys) {
    if (!Number.isFinite(input[key]) || input[key] < 0 || input[key] > (key === 'attendance' ? 100 : 100000)) return null;
    result[key] = input[key];
  }
  return result;
}
router.use((req,res,next) => {
  res.set('Cache-Control','private, no-store');
  if (!process.env.JWT_SECRET) return res.sendStatus(503);
  return next();
}, protect, (req,res,next) => req.user.active !== false && req.user.approvalStatus === 'approved' ? next() : res.sendStatus(403));

router.get('/', async (req,res,next) => {
  try {
    const dev = req.devotee;
    const filter = dev?._id ? { $or: [{_id:{$in:[dev.batch,dev.dept].filter(Boolean)}}, ...(validRef(dev.customId) ? [{head:dev.customId},{incharge:dev.customId}] : []),{head:String(dev._id)},{incharge:String(dev._id)}] } : null;
    const [departments,batches] = await Promise.all([
      approve(req.user,'department') || !filter ? [] : Department.find(filter).lean(),
      Batch.find().lean()
    ]);
    const batchIds=scopes(req.user,dev,batches,'report');
    const allowedDepartments=approve(req.user,'department')?{kind:'department'}:
     {kind:'department',scope:{$in:departments.filter(s=>permitted(req.user,dev,'department',s)).map(idOf)}};
    const docs=await Report.find({$or:[allowedDepartments,{kind:{$in:['preaching','narrative']},scope:{$in:batchIds}}]})
      .sort({periodKey:-1,_id:1}).lean();
    res.json({success:true,reports:docs.map(publicRecord)});
  } catch(err) { next(err); }
});
router.put('/:kind/:ref/:periodKey', async (req,res,next) => {
  const {kind,ref,periodKey} = req.params;
  const revision = req.body?.revision;
  const input = Object.hasOwn(kindNames,kind) && payloadFor(req.body?.record,kind);
  const periodOK = kind === 'narrative' ? /^\d{4}-(0[1-9]|1[0-2])$/.test(periodKey) :
    dateValid(periodKey) && new Date(periodKey).getUTCDay() === 0;
  if (!input || !validRef(ref) || !periodOK || !Number.isSafeInteger(revision) || revision < 0) return res.sendStatus(400);
  try {
    const scope = await scopeFor(kind,ref);
    if (!scope) return res.sendStatus(404);
    if (!permitted(req.user,req.devotee,kind,scope)) return res.sendStatus(403);
    const sid = idOf(scope);
    const _id = createHash('sha256').update(JSON.stringify([kind,sid,periodKey])).digest('hex');
    const record = {...input, [isBatch(kind)?'batch':'dept']:String(scope.customId || sid),
      period:(kind === 'narrative'?'Month of ':'Week ending ')+periodKey,
      submitted:dateIST(), by:String(req.devotee?.customId || req.devotee?._id || '')};
    if (revision === 0) {
      const d = await Report.create({_id,kind,scope:sid,periodKey,record,status:'Submitted',revision:1});
      return res.status(201).json({success:true,report:publicRecord(d)});
    }
    const d = await Report.findOneAndUpdate({_id,revision,status:'Submitted'},{$set:{record},$inc:{revision:1}},{new:true}).lean();
    if (!d) return res.status(409).json({message:'This report changed or was approved on another device.'});
    return res.json({success:true,report:publicRecord(d)});
  } catch(err) {
    if (err.code === 11000) return res.status(409).json({message:'A report already exists for this period. Reload to see it.'});
    next(err);
  }
});
router.post('/:id/approve', async (req,res,next) => {
  const {id} = req.params;
  const revision = req.body?.revision;
  if (!/^[a-f0-9]{64}$/.test(id) || !Number.isSafeInteger(revision) || revision < 1) return res.sendStatus(400);
  try {
    const d = await Report.findById(id).lean();
    if (!d) return res.sendStatus(404);
    if (!approve(req.user,d.kind)) return res.sendStatus(403);
    if(isBatch(d.kind)) {
      const batch=await scopeFor(d.kind,d.scope);
      if(!batch||!rights(req.user,req.devotee,batch).report)return res.sendStatus(404);
    }
    const updated = await Report.findOneAndUpdate({_id:id,revision,status:'Submitted'},{$set:{status:'Approved'},$inc:{revision:1}},{new:true}).lean();
    if (!updated) return res.status(409).json({message:'This report changed on another device.'});
    return res.json({success:true,report:publicRecord(updated)});
  } catch(err) { next(err); }
});
module.exports = router;
