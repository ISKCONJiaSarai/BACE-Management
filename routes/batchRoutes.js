const router=require('express').Router();
const {Batch,Devotee}=require('../models');
const {id,validRef,byRef,active,rights,requireApproved}=require('../middleware/preachingAccess');
const statuses=new Set(['Active','Inactive','Archived','Paused','Completed']);
const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const objectId=x=>typeof x==='string'&&/^[a-f0-9]{24}$/i.test(x);
router.use(...requireApproved);
function visible(b,access){
 const front={_id:id(b),customId:b.customId,name:b.name,level:b.level,status:b.status,access};
 if(!access.view)return front;
 const {budget,__v,...details}=b;
 return {...details,...front,revision:Number(b.revision)||0};
}
function fields(input,p,create=false){
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const output={};
 for(const [k,max] of Object.entries({name:120,desc:2000,time:40,freq:60})){
  if(input[k]===undefined)continue;
  if(typeof input[k]!=='string'||input[k].length>max||(k==='name'&&!input[k].trim()))return null;
  output[k]=input[k].trim();
 }
 if(input.day!==undefined){
  const found=days.find(d=>d.toLowerCase()===String(input.day).toLowerCase()||d.slice(0,3).toLowerCase()===String(input.day).toLowerCase());
  if(!found)return null; output.day=found;
 }
 if(input.level!==undefined){
  if(!p.manage||![1,2,3,4].includes(Number(input.level)))return null;
  output.level=Number(input.level);
 }
 if(input.status!==undefined){
  if(!p.manage||!statuses.has(input.status))return null; output.status=input.status;
 }
 for(const k of ['coordinator','incharge','secretary']){
  if(input[k]===undefined)continue;
  if(!(k==='secretary'?p.manage:p.manageTeam)||(input[k]!==null&&input[k]!==''&&!objectId(input[k])))return null;
  output[k]=input[k]||null;
 }
 for(const k of ['facilitators','volunteers']){
  if(input[k]===undefined)continue;
  if(!p.manageTeam||!Array.isArray(input[k])||input[k].length>100||input[k].some(x=>!objectId(x)))return null;
  output[k]=[...new Set(input[k])];
 }
 if(create&&(!output.name||!output.level))return null;
 return output;
}
router.get('/',async(req,res,next)=>{
 try{
  const rows=await Batch.find().sort({level:1,createdAt:1}).lean();
  const authRows=rows.map(b=>[b,rights(req.user,req.devotee,b)]);
  const viewIds=authRows.filter(([,p])=>p.view).map(([b])=>b._id);
  const counts=viewIds.length?await Devotee.aggregate([
   {$match:{batch:{$in:viewIds}}},
   {$group:{_id:'$batch',count:{$sum:1}}}
  ]):[];
  const byId=new Map(counts.map(x=>[id(x),x.count]));
  const batches=authRows.flatMap(([b,p])=>p.listed?[{...visible(b,p),...(p.view?{memberCount:byId.get(id(b))||0}:{})}]:[]);
  const inactiveLevels=[...new Set(rows.filter(b=>!active(b)).map(b=>b.level))];
  res.json({success:true,count:batches.length,batches,inactiveLevels});
 }catch(e){next(e)}
});
router.post('/',async(req,res,next)=>{
 const p=rights(req.user,req.devotee);
 if(!p.manage)return res.sendStatus(403);
 const customId=req.body?.id||req.body?.customId, patch=fields(req.body,p,true);
 if(!validRef(customId)||!patch)return res.sendStatus(400);
 try{
  const b=(await Batch.create({customId,status:'Inactive',...patch,revision:1})).toObject();
  res.status(201).json({success:true,batch:visible(b,rights(req.user,req.devotee,b))});
 }catch(e){if(e.code===11000)return res.sendStatus(409);next(e)}
});
router.put('/:id',async(req,res,next)=>{
 const ref=req.params.id, revision=req.body?.revision;
 if(!validRef(ref)||!Number.isSafeInteger(revision)||revision<0)return res.sendStatus(400);
 try{
  const existing=await Batch.findOne(byRef(ref)).lean();
  const p=rights(req.user,req.devotee,existing);
  if(!existing||!p.view)return res.sendStatus(404);
  if(!p.configure)return res.sendStatus(403);
  const patch=fields(req.body,p);
  if(!patch||!Object.keys(patch).length)return res.sendStatus(400);
  if(p.manageTeam&&!p.manage){
   const additions=new Set();
   for(const key of ['coordinator','incharge','facilitators','volunteers']){
    if(!Object.hasOwn(patch,key))continue;
    const old=new Set([].concat(existing[key]||[]).map(x=>String(x).toLowerCase()));
    for(const x of [].concat(patch[key]||[]))if(!old.has(x.toLowerCase()))additions.add(x.toLowerCase());
   }
   if(additions.size){
    const eligible=await Devotee.find({_id:{$in:[...additions]},status:{$in:['Active','New','Irregular']},email:{$not:/terkadamba/i},appointment:{$nin:['BACE Administrator','System Administrator']},name:{$ne:'ISKCON BACE Admin'}}).select('_id').lean();
    if(eligible.length!==additions.size)return res.status(400).json({message:'Choose existing devotees who are eligible for batch service.'});
   }
  }
  const optimistic=revision===0?{$or:[{revision:0},{revision:{$exists:false}}]}:{revision};
  const b=await Batch.findOneAndUpdate({_id:existing._id,...(!p.manage&&p.manageTeam?{status:'Active'}:{}),...optimistic},{$set:patch,$inc:{revision:1}},{new:true,runValidators:true}).lean();
  if(!b)return res.status(409).json({message:'This batch changed on another device. Reopen it before saving.'});
  res.json({success:true,batch:visible(b,rights(req.user,req.devotee,b))});
 }catch(e){if(e.code===11000)return res.sendStatus(409);next(e)}
});
// Preserve attendance, history and references. Use a revisioned status update to archive.
router.delete('/:id',(req,res)=>res.status(405).json({message:'Archive the batch instead of deleting it.'}));
module.exports=router;
