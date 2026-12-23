const express=require('express');
const {createHash}=require('node:crypto');
const mongoose=require('mongoose');
const {Batch,Devotee,User}=require('../models');
const {id,validRef,byRef,rights,requireApproved}=require('../middleware/preachingAccess');
const router=express.Router();
const schema=new mongoose.Schema({
 _id:{type:String}, batch:{type:String,index:true}, sessionId:String, date:String, revision:Number, expensePaise:Number, expenseRevision:Number,
 marks:[{_id:false,devotee:String,status:String}]
},{timestamps:true});
const Record=mongoose.models.SharedBatchAttendance||mongoose.model('SharedBatchAttendance',schema);
const statuses=new Set(['Present','Absent','Late','Excused']);
const presentable=(d,show=false)=>({...(show?{expensePaise:d.expensePaise??null,expenseRevision:d.expenseRevision||0}:{}),sessionId:d.sessionId,date:d.date,revision:d.revision,marks:d.marks||[]});
router.use(...requireApproved);
async function batchAccess(req,res,next){
 try{
  if(!validRef(req.params.batchId))return res.sendStatus(400);
  const batch=await Batch.findOne(byRef(req.params.batchId)).lean();
  if(!batch||!rights(req.user,req.devotee,batch).view)return res.sendStatus(404);
  req.preachingBatch=batch;
  next();
 }catch(e){next(e)}
}
router.get('/:batchId',batchAccess,async(req,res,next)=>{
 try{
  const show=rights(req.user,req.devotee,req.preachingBatch).report;
  const sessions=await Record.find({batch:id(req.preachingBatch)}).sort({date:1,sessionId:1}).lean();
  const batchKeys=[id(req.preachingBatch),req.preachingBatch.customId].filter(Boolean);
  const rows=await Devotee.find({batch:req.preachingBatch._id}).select('_id customId name joined status history phone sadhana').sort({name:1}).lean();
  const members=rows.map(d=>({
   id:d.customId||id(d),name:d.name,joined:d.joined,status:d.status,phone:cleanPhone(d.phone),
   sadhana:{
    rounds:Number.isFinite(d.sadhana?.rounds)?d.sadhana.rounds:null,
    readingBook:typeof d.sadhana?.readingBook==='string'?d.sadhana.readingBook:''
   },
   history:(d.history||[]).filter(h=>h.type==='Batch'&&(batchKeys.includes(h.from)||batchKeys.includes(h.to)))
    .map(h=>({type:'Batch',from:batchKeys.includes(h.from)?h.from:'',to:batchKeys.includes(h.to)?h.to:'',date:h.date}))
  }));
  res.json({success:true,members,sessions:sessions.map(d=>presentable(d,show))});
 }catch(e){next(e)}
});
router.patch('/:batchId/:sessionId/expense',batchAccess,async(req,res,next)=>{
 const b=req.preachingBatch,bid=id(b),sessionId=req.params.sessionId,access=rights(req.user,req.devotee,b);
 if(!access.edit||!access.report)return res.sendStatus(403);
 const {expensePaise,expenseRevision}=req.body||{};
 if(!validRef(sessionId)||!Number.isSafeInteger(expenseRevision)||expenseRevision<0||
    (expensePaise!==null&&(!Number.isSafeInteger(expensePaise)||expensePaise<0||expensePaise>99999999999)))return res.sendStatus(400);
 const conflict=()=>res.status(409).json({message:'Expense changed. Review the latest amount.'});
 try{
  const item=await mongoose.model('SharedProgramme').findOne({_id:sessionId,batch:bid,archived:false}).lean();
  const a=item?.record,today=new Date(Date.now()+19800000).toISOString().slice(0,10);
  if(!a||!['Class','Event'].includes(a.type)||!a.date||a.date>today||a.schedule?.noClass||
     ['cancelled','canceled','missed','excused'].includes(String(a.status).toLowerCase()))return res.sendStatus(404);
  const _id=bid+':'+sessionId,doc=await Record.findById(_id).lean();
  if(!['completed','held','completed by another'].includes(String(a.status).toLowerCase())&&
     !(a.type==='Class'&&doc?.marks?.some(m=>statuses.has(m.status))))return res.sendStatus(400);
  if((doc?.expenseRevision||0)!==expenseRevision)return conflict();
  const patch={expensePaise,expenseRevision:expenseRevision+1};
  const result=doc?await Record.findOneAndUpdate({_id,expenseRevision:doc.expenseRevision??{$exists:false}},{$set:patch},{new:true,runValidators:true}).lean():
    await Record.create({_id,batch:bid,sessionId,date:a.date,revision:0,marks:[],...patch});
  if(!result)return conflict();
  res.json({success:true,...patch});
 }catch(e){if(e.code===11000)return conflict();next(e)}
});
router.put('/:batchId/:sessionId',batchAccess,async(req,res,next)=>{
 const b=req.preachingBatch,bid=id(b), sessionId=req.params.sessionId;
 if(!rights(req.user,req.devotee,b).edit)return res.sendStatus(403);
 const {revision,marks}=req.body||{};
 if(!validRef(sessionId)||!Number.isSafeInteger(revision)||revision<0||!Array.isArray(marks)||!marks.length||marks.length>500||
   marks.some(m=>!validRef(m?.devotee)||!(m.status===''||statuses.has(m.status))))return res.sendStatus(400);
 try{
  const session=await mongoose.model('SharedProgramme').findOne({_id:sessionId,batch:bid,archived:false}).lean();
  if(!session||!['Class','Event'].includes(session.record?.type)||session.record?.status==='Cancelled'||session.record?.schedule?.noClass)
    return res.status(404).json({message:'A saved class or event is required before taking attendance.'});
  const _id=bid+':'+sessionId;
  const existing=await Record.findById(_id).lean();
  if((existing?.revision||0)!==revision)return res.status(409).json({message:'Attendance updated on another device. Reload before saving.'});
  const rows=await Devotee.find({batch:b._id}).select('_id customId').lean();
  const map=new Map(rows.flatMap(d=>[[id(d),d.customId||id(d)],...(d.customId?[[d.customId,d.customId]]:[])]));
  const set=new Map((existing?.marks||[]).map(m=>[m.devotee,m.status]));
  const seen=new Set();
  for(const m of marks){
   const person=map.get(m.devotee);
   if(!person||seen.has(person))return res.sendStatus(400);
   seen.add(person);
   if(m.status)set.set(person,m.status);else set.delete(person);
  }
  const patch={marks:[...set].map(([devotee,status])=>({devotee,status})),date:session.record.date,revision:revision+1};
  const result=existing?await Record.findOneAndUpdate({_id,revision},{$set:patch},{new:true,runValidators:true}).lean():
   (await Record.create({_id,batch:bid,sessionId,...patch})).toObject();
  if(!result)return res.status(409).json({message:'Attendance updated on another device. Reload before saving.'});
  res.json({success:true,session:presentable(result,rights(req.user,req.devotee,b).report)});
 }catch(e){if(e.code===11000)return res.status(409).json({message:'Attendance already saved. Reload before saving.'});next(e)}
});
const callResponseValues=new Set(['','Coming','Not coming','No answer','Not sure']);
const noteSchema=new mongoose.Schema({
 _id:String,batch:{type:String,required:true},member:{type:String,required:true},
 author:{type:String,required:true},authorName:{type:String,default:''},sessionId:{type:String,default:null},
 response:{type:String,enum:['','Coming','Not coming','No answer','Not sure'],default:''},
 text:{type:String,default:'',maxlength:2000}
},{timestamps:true});
noteSchema.index({batch:1,member:1,createdAt:-1,_id:1});
noteSchema.index({batch:1,sessionId:1,createdAt:-1,_id:1});
const CallNote=mongoose.models.PreachingCallNote||mongoose.model('PreachingCallNote',noteSchema);
function cleanPhone(value){
 if(typeof value!=='string')return '';
 const n=value.trim();
 return /^\+?[\d ()-]{7,24}$/.test(n)&&n.replace(/\D/g,'').length>=7?n:'';
}
async function callMember(req,res,next){
 try{
  if(!validRef(req.params.memberId))return res.sendStatus(400);
  const d=await Devotee.findOne({$and:[{batch:req.preachingBatch._id},byRef(req.params.memberId)]}).select('_id customId').lean();
  if(!d)return res.sendStatus(404);
  req.preachingMember=d;next();
 }catch(e){next(e)}
}
const noteView=(n,d)=>({id:n._id,memberId:d.customId||id(d),sessionId:n.sessionId||null,response:n.response||'',text:n.text||'',author:n.author,authorName:n.authorName||'',createdAt:n.createdAt});
const notesURL='/:batchId/members/:memberId/call-notes';
router.get(notesURL,batchAccess,callMember,async(req,res,next)=>{
 try{
  const d=req.preachingMember;
  const notes=await CallNote.find({batch:id(req.preachingBatch),member:id(d)}).sort({createdAt:-1,_id:1}).limit(100).lean();
  res.json({success:true,notes:notes.map(n=>noteView(n,d))});
 }catch(e){next(e)}
});
router.post(notesURL,batchAccess,callMember,async(req,res,next)=>{
 const b=req.preachingBatch,bid=id(b),d=req.preachingMember,author=id(req.user);
 if(!rights(req.user,req.devotee,b).edit)return res.sendStatus(403);
 const input=req.body||{},text=typeof input.text==='string'?input.text.trim():'',sessionId=input.sessionId||null;
 const response=typeof input.response==='string'?input.response.trim():'';
 if(!author||!validRef(input.id)||!callResponseValues.has(response)||(!text&&!response)||text.length>2000||(input.sessionId!=null&&input.sessionId!==''&&!validRef(input.sessionId)))return res.sendStatus(400);
 const authorName=String(req.devotee?.name||req.user?.username||'Staff').trim().slice(0,120);
 const _id=createHash('sha256').update(JSON.stringify([bid,id(d),author,input.id])).digest('hex');
 const fields={batch:bid,member:id(d),author,authorName,sessionId,response,text};
 async function replyIfExisting(){
  const n=await CallNote.findById(_id).lean();
  if(!n)return false;
  if((n.text||'')!==text||(n.response||'')!==response||(n.sessionId||null)!==sessionId)res.status(409).json({message:'This note was already saved. Start a new note to change the text.'});
  else res.json({success:true,note:noteView(n,d)});
  return true;
 }
 try{
  if(await replyIfExisting())return;
  if(sessionId){
   const x=await mongoose.model('SharedProgramme').findOne({_id:sessionId,batch:bid,archived:false}).lean();
   if(!x||!['Class','Event'].includes(x.record?.type)||x.record?.status==='Cancelled'||x.record?.schedule?.noClass)return res.sendStatus(404);
  }
  const n=await CallNote.create({_id,...fields});
  res.status(201).json({success:true,note:noteView(n,d)});
 }catch(e){
  if(e.code===11000){try{if(await replyIfExisting())return;}catch(err){return next(err);}}
  next(e);
 }
});
router.get('/:batchId/call-notes',batchAccess,async(req,res,next)=>{
 try{
  const b=req.preachingBatch,bid=id(b);
  if(!rights(req.user,req.devotee,b).report)return res.sendStatus(403);
  const rows=await Devotee.find({batch:b._id}).select('_id customId name').lean();
  const memberKeyById=new Map(rows.map(r=>[id(r),r.customId||id(r)]));
  const notes=await CallNote.find({batch:bid}).sort({createdAt:-1,_id:1}).limit(2000).lean();
  const missingAuthors=[...new Set(notes.filter(n=>!n.authorName&&n.author).map(n=>n.author))];
  const authorNames=new Map();
  if(missingAuthors.length){
   const users=await User.find({_id:{$in:missingAuthors.filter(a=>/^[a-f0-9]{24}$/i.test(a))}}).populate('devotee','name').select('username devotee').lean();
   for(const u of users)authorNames.set(id(u),u.devotee?.name||u.username||'Staff');
  }
  const list=notes.map(n=>({
   id:n._id,
   memberId:memberKeyById.get(n.member)||n.member,
   sessionId:n.sessionId||null,
   response:n.response||'',
   text:n.text||'',
   authorName:n.authorName||authorNames.get(n.author)||'Staff',
   createdAt:n.createdAt
  }));
  res.json({success:true,notes:list});
 }catch(e){next(e)}
});
router.get('/:batchId/sessions/:sessionId/call-responses',batchAccess,async(req,res,next)=>{
 try{
  const b=req.preachingBatch,bid=id(b),sessionId=req.params.sessionId;
  if(!rights(req.user,req.devotee,b).report)return res.sendStatus(403);
  if(!validRef(sessionId))return res.sendStatus(400);
  const rows=await Devotee.find({batch:b._id}).select('_id customId name').lean();
  const memberKeyById=new Map(rows.map(r=>[id(r),r.customId||id(r)]));
  const memberNameByKey=new Map(rows.map(r=>[r.customId||id(r),r.name||'']));
  const notes=await CallNote.find({batch:bid,sessionId}).sort({createdAt:-1,_id:1}).limit(500).lean();
  const missingAuthors=[...new Set(notes.filter(n=>!n.authorName&&n.author).map(n=>n.author))];
  const authorNames=new Map();
  if(missingAuthors.length){
   const users=await User.find({_id:{$in:missingAuthors.filter(a=>/^[a-f0-9]{24}$/i.test(a))}}).populate('devotee','name').select('username devotee').lean();
   for(const u of users)authorNames.set(id(u),u.devotee?.name||u.username||'Staff');
  }
  const latestMap=new Map();
  const history=[];
  for(const n of notes){
   const mKey=memberKeyById.get(n.member)||n.member;
   const aName=n.authorName||authorNames.get(n.author)||'Staff';
   const item={id:n._id,memberId:mKey,memberName:memberNameByKey.get(mKey)||'',sessionId:n.sessionId,response:n.response||'',text:n.text||'',author:n.author,authorName:aName,createdAt:n.createdAt};
   history.push(item);
   if(!latestMap.has(mKey))latestMap.set(mKey,item);
  }
  res.json({success:true,latest:[...latestMap.values()],history});
 }catch(e){next(e)}
});
router.put('/:batchId/members/:memberId/sadhana',batchAccess,callMember,async(req,res,next)=>{
 try{
  const b=req.preachingBatch,d=req.preachingMember;
  if(!rights(req.user,req.devotee,b).configure)return res.sendStatus(403);
  const body=req.body||{};
  const set={};
  if(body.rounds!==undefined){
   const r=Number(body.rounds);
   if(!Number.isFinite(r)||r<0||r>64)return res.status(400).json({message:'Rounds must be between 0 and 64.'});
   set['sadhana.rounds']=Math.round(r);
  }
  if(body.readingBook!==undefined){
   if(typeof body.readingBook!=='string'||body.readingBook.trim().length>200)return res.status(400).json({message:'Current reading book must be 200 characters or fewer.'});
   set['sadhana.readingBook']=body.readingBook.trim();
  }
  if(!Object.keys(set).length)return res.status(400).json({message:'No sadhana fields provided.'});
  set['sadhana.lastReported']=new Date();
  const updated=await Devotee.findByIdAndUpdate(d._id,{$set:set},{new:true,runValidators:true}).select('_id customId sadhana').lean();
  res.json({
   success:true,
   memberId:updated.customId||id(updated),
   sadhana:{
    rounds:Number.isFinite(updated.sadhana?.rounds)?updated.sadhana.rounds:null,
    readingBook:typeof updated.sadhana?.readingBook==='string'?updated.sadhana.readingBook:''
   }
  });
 }catch(e){next(e)}
});

module.exports=router;