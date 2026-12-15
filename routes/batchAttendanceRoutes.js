const express=require('express');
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
  const rows=await Devotee.find({batch:req.preachingBatch._id}).select('_id customId name joined status history').sort({name:1}).lean();
  const members=rows.map(d=>({
   id:d.customId||id(d),name:d.name,joined:d.joined,status:d.status,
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
module.exports=router;