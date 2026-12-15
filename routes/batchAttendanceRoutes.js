const express=require('express');
const {createHash}=require('node:crypto');
const mongoose=require('mongoose');
const {Batch,Devotee}=require('../models');
const {id,validRef,byRef,rights,requireApproved}=require('../middleware/preachingAccess');
const router=express.Router();
const schema=new mongoose.Schema({
 _id:{type:String}, batch:{type:String,index:true}, sessionId:String, date:String, revision:Number,
 marks:[{_id:false,devotee:String,status:String}]
},{timestamps:true});
const Record=mongoose.models.SharedBatchAttendance||mongoose.model('SharedBatchAttendance',schema);
const statuses=new Set(['Present','Absent','Late','Excused']);
const presentable=d=>({sessionId:d.sessionId,date:d.date,revision:d.revision,marks:d.marks||[]});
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
  const sessions=await Record.find({batch:id(req.preachingBatch)}).sort({date:1,sessionId:1}).lean();
  const batchKeys=[id(req.preachingBatch),req.preachingBatch.customId].filter(Boolean);
  const rows=await Devotee.find({batch:req.preachingBatch._id}).select('_id customId name joined status history phone').sort({name:1}).lean();
  const members=rows.map(d=>({
   id:d.customId||id(d),name:d.name,joined:d.joined,status:d.status,phone:cleanPhone(d.phone),
   history:(d.history||[]).filter(h=>h.type==='Batch'&&(batchKeys.includes(h.from)||batchKeys.includes(h.to)))
    .map(h=>({type:'Batch',from:batchKeys.includes(h.from)?h.from:'',to:batchKeys.includes(h.to)?h.to:'',date:h.date}))
  }));
  res.json({success:true,members,sessions:sessions.map(presentable)});
 }catch(e){next(e)}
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
  res.json({success:true,session:presentable(result)});
 }catch(e){if(e.code===11000)return res.status(409).json({message:'Attendance already saved. Reload before saving.'});next(e)}
});
const noteSchema=new mongoose.Schema({
 _id:String,batch:{type:String,required:true},member:{type:String,required:true},
 author:{type:String,required:true},sessionId:{type:String,default:null},text:{type:String,required:true,maxlength:2000}
},{timestamps:true});
noteSchema.index({batch:1,member:1,createdAt:-1,_id:1});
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
const noteView=(n,d)=>({id:n._id,memberId:d.customId||id(d),sessionId:n.sessionId||null,text:n.text,createdAt:n.createdAt});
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
 if(!author||!validRef(input.id)||!text||text.length>2000||(input.sessionId!=null&&input.sessionId!==''&&!validRef(input.sessionId)))return res.sendStatus(400);
 const _id=createHash('sha256').update(JSON.stringify([bid,id(d),author,input.id])).digest('hex');
 const fields={batch:bid,member:id(d),author,sessionId,text};
 async function replyIfExisting(){
  const n=await CallNote.findById(_id).lean();
  if(!n)return false;
  if(n.text!==text||(n.sessionId||null)!==sessionId)res.status(409).json({message:'This note was already saved. Start a new note to change the text.'});
  else res.json({success:true,note:noteView(n,d)});
  return true;
 }
 try{
  if(await replyIfExisting())return;
  if(sessionId){
   const x=await mongoose.model('SharedProgramme').findOne({_id:sessionId,batch:bid,archived:false}).lean();
   if(!x||x.record?.type!=='Class'||x.record?.status==='Cancelled'||x.record?.schedule?.noClass)return res.sendStatus(404);
  }
  const n=await CallNote.create({_id,...fields});
  res.status(201).json({success:true,note:noteView(n,d)});
 }catch(e){
  if(e.code===11000){try{if(await replyIfExisting())return;}catch(err){return next(err);}}
  next(e);
 }
});

module.exports=router;