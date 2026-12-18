const express = require('express');
const mongoose = require('mongoose');
const { protect } = require('../middleware/auth');
const { scopes }=require('../middleware/preachingAccess');
const { Department, Batch } = require('../models');
const router = express.Router();
const schema = new mongoose.Schema({
  _id: String, revision: Number, creator: String, dept: String, batch: String, archived: Boolean, scheduleSlot: String,
  record: mongoose.Schema.Types.Mixed, assignments: [mongoose.Schema.Types.Mixed]
}, { timestamps: true });
schema.index({ archived: 1, dept: 1 });
schema.index({ archived: 1, batch: 1 });
schema.index({scheduleSlot:1},{unique:true,partialFilterExpression:{archived:false,scheduleSlot:{$type:'string'}}});
schema.index({ archived: 1, creator: 1 });
schema.index({ archived: 1, 'assignments.devotee': 1 });
const Entry = mongoose.models.SharedProgramme || mongoose.model('SharedProgramme', schema);
const top = new Set(['admin','area_leader','counsellor','co_director','assistant_director']);
const types = new Set(['Seva','Service','Class','Event','Task','Responsibility']);
const states = new Set(['Scheduled','Assigned','Accepted','Declined','In Progress','Completed','Completed by Another','Missed','Cancelled','Excused','Active','Paused']);
const slots = new Set(['Assigned','Accepted','Declined','In Progress','Completed','Completed by Another','Missed','Cancelled','Excused']);
const idOK = x => typeof x === 'string' && /^[\w-]{1,100}$/.test(x);
const ref = x => String(x?._id || x || '');
const ids = d => [ref(d), d?.customId].filter(Boolean);
const near = (x, y) => !!x && !!y && ref(x) === ref(y);
const equal = (x,y) => {
  const norm = v => Array.isArray(v)?v.map(norm):v && typeof v==='object'?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,norm(v[k])])):v;
  return JSON.stringify(norm(x)) === JSON.stringify(norm(y));
};
const failure = (status,message) => Object.assign(Error(message),{status});
const scopeQuery = value => /^[a-f0-9]{24}$/i.test(value)?{$or:[{_id:value},{customId:value}]}:{customId:value};

router.use((req,res,next)=>{
  res.set('Cache-Control','private, no-store');
  return process.env.JWT_SECRET ? next() : res.sendStatus(503);
},protect,(req,res,next)=>req.user.active!==false && req.user.approvalStatus==='approved'?next():res.sendStatus(403));

function text(value, length=3000) {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > length) throw failure(400,'An activity field has an invalid value.');
  return value;
}
function amount(value, cap = 100000000) {
  if (value == null || value === '') return 0;
  const n=Number(value);
  if (!Number.isFinite(n) || n<0 || n>cap) throw failure(400,'An activity number is out of range.');
  return n;
}
function iso(value) {
  if (!value) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0,10) !== value) throw failure(400,'Use a valid calendar date.');
  return value;
}
function recordFor(data,id,kind){
  if(!data || !data.name || !types.has(data.type) || !states.has(data.status)) throw failure(400,'Invalid activity details.');
  for (const key of ['dept','batch','templateId']) if(data[key] && !idOK(data[key])) throw failure(400,'Invalid activity reference.');
  if(data.dept && data.batch)throw failure(400,'Choose one department or batch.');
  const r={id,type:data.type,name:text(data.name,260),kind,status:data.status};
  if(!r.name.trim())throw failure(400,'An activity needs a name.');
  for(const [key,len] of Object.entries({title:260,cat:70,start:12,end:12,location:350,desc:6000,priority:25,responsible:260,owner:100,
    recurrence:60,freq:60,prasadamMenu:3000,report:5000,proof:700})) r[key]=text(data[key],len);
  for (const key of ['date','endDate','due','created']) r[key]=iso(data[key]);
  if(kind==='activity' && !r.date)throw failure(400,'An activity needs a date.');
  Object.assign(r,{dept:data.dept||null,batch:data.batch||null,templateId:data.templateId||null,
    overridden:data.overridden===true,need:amount(data.need,10000),vols:amount(data.vols,10000),expected:amount(data.expected,100000),
    budget:{allocated:amount(data.budget?.allocated),spent:amount(data.budget?.spent)},skills:[]});
  if(data.actionItems && (!Array.isArray(data.actionItems) || data.actionItems.length>250)) throw failure(400,'Too many action items.');
  r.actionItems=(data.actionItems||[]).map(x=>({t:text(x?.t,1000),done:x?.done===true}));
  if(data.schedule != null){
    if(!/^ms_\d{4}-\d{2}_[1-6]_/.test(id)||kind!=='activity'||r.type!=='Class'||!r.batch||!idOK(data.schedule.group))
      throw failure(400,'Invalid schedule class.');
    r.schedule={group:data.schedule.group,noClass:data.schedule.noClass===true,reason:text(data.schedule.reason,150),topic:text(data.schedule.topic,260),announcements:text(data.schedule.announcements,400)};
  }
  return r;
}
function assignmentsFor(raw,id){
  if(!Array.isArray(raw)||raw.length>300)throw failure(400,'Invalid assignment list.');
  const used=new Set(),people=new Set();
  return raw.map(x=>{
    if(!idOK(x?.id)||x.activity!==id||used.has(x.id)||!slots.has(x.state)||!text(x.devotee,260).trim()||people.has(x.devotee))
      throw failure(400,'Invalid or duplicate assignment.');
    used.add(x.id);people.add(x.devotee);
    return {id:x.id,activity:id,devotee:x.devotee,state:x.state,actualPerformer:text(x.actualPerformer,260)||null,completedAt:text(x.completedAt,45)||null};
  });
}
async function permissions(req) {
  const u=req.user, d=req.devotee, who=new Set(ids(d)), userId=ref(u);
  const all=top.has(u.role), whoList=[...who];
  const deptFilters=[...(d?.dept?[{_id:ref(d.dept)}]:[]),...(whoList.length?[{head:{$in:whoList}},{incharge:{$in:whoList}}]:[])];
  const [departments,batches]=await Promise.all([
    all||!deptFilters.length?[]:Department.find({$or:deptFilters}).lean(),
    Batch.find().lean()
  ]);
  const ds=departments.filter(x=>who.has(ref(x.head)) || who.has(x.incharge) || (u.role==='dept_head' && near(x,d?.dept))).map(ref);
  const bs=scopes(u,d,batches,'edit'), visibleBatches=scopes(u,d,batches);
  function canManage(x){
    if(x.batch)return bs.includes(x.batch);
    if(all)return true;
    if(x.dept)return u.role==='internal_manager'||ds.includes(x.dept);
    return x.creator===userId && ['internal_manager','preaching_manager','coordinator'].includes(u.role);
  }
  return {all,who,userId,canManage,ds,visibleBatches,internal:u.role==='internal_manager'};
}
function publicView(d,p){
  const full=p.canManage(d), r=d.record;
  if(full)return {id:d._id,revision:d.revision,record:r,assignments:d.assignments,canEdit:true};
  const own=d.assignments.filter(a=>p.who.has(a.devotee));
  const summary = Object.fromEntries(['id','kind','type','name','title','cat','date','endDate','start','end','location','status','dept','batch','recurrence','due','need','vols','expected'].map(k=>[k,r[k]]));
  if(d._id.startsWith('ms_') && r.type==='Class') { summary.responsible=r.responsible; if(r.schedule) summary.schedule=r.schedule; }
  return {id:d._id,revision:d.revision,record:{...summary,desc:'',priority:'Medium',actionItems:[],skills:[],budget:{allocated:0,spent:0}},assignments:own,canEdit:false};
}
function listQuery(p){
  const batchFilter={batch:{$in:p.visibleBatches}};
  const management=[{batch:''},{batch:null}];
  if(p.all)return {archived:false,$or:[batchFilter,...management]};
  return {archived:false,$or:[batchFilter,{$and:[{$or:management},{$or:[
    {creator:p.userId},{'assignments.devotee':{$in:[...p.who]}},
    {dept:{$in:p.ds}},
    ...(p.internal?[{dept:{$ne:''}}]:[]),
    {dept:'','record.kind':'activity','record.type':{$in:['Class','Event']}}
  ]}]}]};
}
async function readScope(record,session){
  const d=record.dept?await Department.findOne(scopeQuery(record.dept)).session(session).lean():null;
  const b=record.batch?await Batch.findOne(scopeQuery(record.batch)).session(session).lean():null;
  if((record.dept&&!d)||(record.batch&&!b))throw failure(400,'The department or batch was not found.');
  return {dept:ref(d),batch:ref(b)};
}
router.get('/',async(req,res,next)=>{
  try {
    const p=await permissions(req);
    const rows=await Entry.find(listQuery(p)).sort({'record.date':1,_id:1}).lean();
    res.json({success:true,entries:rows.map(x=>publicView(x,p))});
  }catch(e){next(e);}
});
router.post('/changes',async(req,res,next)=>{
  const changes=req.body?.changes;
  if(!Array.isArray(changes)||!changes.length||changes.length>100)return res.sendStatus(400);
  const seen=new Set();
  for(const x of changes){
    if(!idOK(x?.id)||seen.has(x.id)||!Number.isSafeInteger(x.revision)||x.revision<0||
      !['activity','template'].includes(x.kind))return res.sendStatus(400);
    seen.add(x.id);
  }
  try {
    const p=await permissions(req);
    if(typeof Entry.init==='function')await Entry.init();
    const result=await mongoose.connection.transaction(async session=>{
      const out=[];
      for(const x of changes){
        const old=await Entry.findById(x.id).session(session).lean();
        if(old?.batch&&!p.visibleBatches.includes(old.batch))throw failure(404,'This activity was not found.');
        if(old?.archived|| (old?.revision||0)!==x.revision)throw failure(409,'Another device changed this entry.');
        if(x.remove){
          if(!old||!p.canManage(old))throw failure(403,'You cannot remove this activity.');
          const reply=await Entry.updateOne({_id:x.id,revision:x.revision},{$set:{archived:true},$inc:{revision:1}},{session});
          if(reply.matchedCount!==1)throw failure(409,'Another device changed this entry.');
          out.push({id:x.id,removed:true});continue;
        }
        const record=recordFor(x.record,x.id,x.kind);
        const assignments=assignmentsFor(x.assignments,x.id);
        if(old?.record.schedule && !record.schedule && record.type==='Class') record.schedule=old.record.schedule;
        const scope=await readScope(record,session);
        if(scope.batch&&!p.canManage(scope))throw failure(403,'You cannot change this batch activity.');
        if(old&&(old.batch||scope.batch)&&old.batch!==scope.batch)throw failure(403,'Cannot move a batch activity to a different scope.');
        const scheduleSlot=record.schedule ? x.id.match(/^ms_\d{4}-\d{2}_[1-6]_/)[0]+scope.batch : null;
        const creator=old?.creator||p.userId;
        let update={...scope,creator,record,assignments,archived:false,scheduleSlot};
        if((old && !p.canManage(old)) || !p.canManage(update)){
          if(!old||x.kind!=='activity'||old.record.kind!=='activity'||old.dept!==scope.dept||old.batch!==scope.batch)
            throw failure(403,'You cannot change this activity.');
          if(!equal(record,recordFor(publicView(old,p).record,x.id,'activity'))&&
            !equal({...record,status:old.record.status},recordFor(publicView(old,p).record,x.id,'activity')))
            throw failure(403,'Only your own assignment status can be changed.');
          const mine=old.assignments.filter(a=>p.who.has(a.devotee));
          if(assignments.length!==mine.length || !mine.length)throw failure(403,'Only your own assignment can be updated.');
          const now=new Date().toISOString();
          const replacements=new Map(assignments.map(a=>{
            const previous=mine.find(m=>m.id===a.id&&m.devotee===a.devotee);
            if(!previous || (!equal(a,previous) &&
              (!['Assigned','Accepted','In Progress'].includes(previous.state) || !['Accepted','Declined','Completed'].includes(a.state))))
              throw failure(403,'That assignment action is not allowed.');
            return [a.id,a.state===previous.state?previous:{...previous,state:a.state,actualPerformer:a.state==='Completed'?a.devotee:null,
              completedAt:a.state==='Completed'?now:null}];
          }));
          const rows=old.assignments.map(a=>replacements.get(a.id)||a);
          update={...update,record:{...old.record,status:rows.every(a=>a.state.startsWith('Completed'))?'Completed':old.record.status},assignments:rows};
        }
        if(old && old.record.kind!==x.kind)throw failure(400,'Cannot change the record type.');
        const revision=x.revision+1;
        if(old){
          const reply=await Entry.updateOne({_id:x.id,revision:x.revision},{$set:{...update,revision}},{session});
          if(reply.matchedCount!==1)throw failure(409,'Another device changed this entry.');
        } else await Entry.create([{_id:x.id,...update,revision}],{session});
        out.push(publicView({_id:x.id,...update,revision},p));
      }
      return out;
    });
    res.json({success:true,entries:result});
  } catch(e) {
    if(e.code===11000)return res.status(409).json({message:'This entry already exists.'});
    if(e.status)return res.status(e.status).json({message:e.message});
    next(e);
  }
});
module.exports=router;
