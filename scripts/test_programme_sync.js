const assert=require('node:assert/strict'),Module=require('node:module'),express=require('express'),original=Module._load;
let docs=new Map();
const query=fn=>({session(){return this},sort(){return this},lean:async()=>fn()});
class Schema {index(){}} Schema.Types={Mixed:Object};
function matches(d,f){
  if(!d)return false;
  return Object.entries(f).every(([k,v])=>{
    if(k==='$or')return v.some(x=>matches(d,x));
    if(k==='$and')return v.every(x=>matches(d,x));
    const t=k.split('.').reduce((o,key)=>o?.[key],d);
    if(v && typeof v==='object'){
      if(v.$in)return (k==='assignments.devotee'?d.assignments.map(a=>a.devotee):[t]).some(x=>v.$in.includes(x));
      if(v.$ne!==undefined)return t!==v.$ne;
    }
    return v===t;
  });
}
const Entry={
 find:f=>query(()=>[...docs.values()].filter(d=>matches(d,f))),
 findById:id=>query(()=>docs.get(id)),
 updateOne:async(f,u)=>{const d=docs.get(f._id);if(!matches(d,f))return{matchedCount:0};
   docs.set(d._id,{...d,...u.$set,revision:u.$inc?d.revision+u.$inc.revision:u.$set.revision});return{matchedCount:1};},
 create:async rows=>{for(const d of rows){if(docs.has(d._id))throw Object.assign(Error('duplicate'),{code:11000});docs.set(d._id,d);}}
};
const Department={find:f=>query(()=>scopes.filter(x=>matches(x,f))),findOne:f=>query(()=>scopes.find(x=>matches(x,f)))};
const scopes=[{_id:'d-dept-1',customId:'dp3',head:'d1'},{_id:'d-dept-2',customId:'dp5',head:'d2'}];
const batches=[{_id:'test-batch',customId:'b1',status:'Active',facilitators:['p7']}];
const Batch={find:f=>query(()=>batches.filter(x=>!f||matches(x,f))),findOne:f=>query(()=>batches.find(x=>matches(x,f)))};
const user=(role,_id)=>({role,_id,approvalStatus:'approved'});
const people={leader:[user('area_leader','u1')],head:[user('dept_head','u2'),{_id:'p1',customId:'d1',dept:'d-dept-1'}],
 assignee:[user('devotee','u3'),{_id:'p2',customId:'d2'}],other:[user('devotee','u4'),{_id:'p3',customId:'d3'}],student:[user('devotee','u5'),{_id:'p4',batch:'test-batch'}],facilitator:[user('facilitator','u7'),{_id:'p7'}]};
Module._load=function(id,p,...params){
 if(p?.filename?.endsWith('preachingAccess.js') && id==='./auth')return {getAdminEmails:()=>[],isBaceAdminEmail:()=>false,isSuryaEmail:()=>false};
 if(p?.filename?.endsWith('programmeRoutes.js')){
   if(id==='mongoose')return{Schema,models:{SharedProgramme:Entry},connection:{transaction:async fn=>{
     const old=structuredClone(docs);try{return await fn({});}catch(e){docs=old;throw e;}
   }}};
   if(id==='../models')return{Department,Batch};
   if(id==='../middleware/auth')return{protect:(req,res,next)=>{
     const found=people[req.headers.authorization?.split(' ')[1]];
     if(!found)return res.sendStatus(401);
     [req.user,req.devotee]=found;next();
   }};
 }
 return original.call(this,id,p,...params);
};
const app=express();app.use(express.json());app.use('/api/programmes',require('../routes/programmeRoutes'));Module._load=original;
const server=app.listen(0,'127.0.0.1',async()=>{
 const url='http://127.0.0.1:'+server.address().port+'/api/programmes';
 async function request(who,changes){
   const r=await fetch(url+(changes?'/changes':''),{method:changes?'POST':'GET',
      headers:{'Content-Type':'application/json',...(who?{Authorization:'Bearer '+who}:{})},body:changes?JSON.stringify({changes}):undefined});
   return {status:r.status,body:r.headers.get('Content-Type')?.includes('json')?await r.json():null};
 }
 function entry(id,over={}){
   return {id,kind:'activity',revision:0,record:{name:'Roster test',type:'Seva',status:'Assigned',dept:'dp3',date:'2026-12-14',desc:'Staff notes'},assignments:[
     {id:'as0',activity:id,devotee:'d2',state:'Assigned'},{id:'as1',activity:id,devotee:'d3',state:'Assigned'}],...over};
 }
 try{
   process.env.JWT_SECRET='test-only';
   assert.equal((await request(null)).status,401);
   const first=await request('head',[entry('ac1')]);
   assert.equal(first.status,200);
   assert.equal((await request('leader')).body.entries.length,1);
   const member=(await request('assignee')).body.entries[0];
   assert.equal(member.record.desc,'');
   assert.equal(member.assignments.length,1);
   assert.equal(member.canEdit,false);
   assert.equal((await request('head',[entry('ac1')])).status,409);
   assert.equal((await request('head',[entry('ac2'),entry('ac1')])).status,409);
   assert(!docs.has('ac2'));
   const actOnly={...member,kind:'activity'};
   assert.equal((await request('assignee',[{...actOnly,record:{...actOnly.record,name:'Cannot edit'}}])).status,403);
   const ownDone={...actOnly,assignments:[{...actOnly.assignments[0],state:'Completed'}]};
   assert.equal((await request('assignee',[ownDone])).status,200);
   const head=(await request('head')).body.entries[0];
   assert.equal(head.assignments[0].state,'Completed');
   assert.equal(head.assignments[1].state,'Assigned');
   assert.equal(head.record.status,'Assigned');
   assert.equal((await request('other',[{id:'ac1',kind:'activity',revision:2,remove:true}])).status,403);
   assert.equal((await request('leader',[{id:'ac1',kind:'activity',revision:2,remove:true}])).status,200);
   assert.equal((await request('leader')).body.entries.length,0);
   assert.equal(docs.get('ac1').assignments.length,2);
   assert.equal((await request('leader',[entry('ac1')])).status,409);
   const calendar=entry('ac3',{record:{name:'Open event',type:'Event',status:'Scheduled',date:'2026-12-14'},assignments:[]});
   assert.equal((await request('leader',[calendar])).status,200);
   assert.equal((await request('other')).body.entries[0].record.name,'Open event');
   const scheduleId='ms_2026-12_1_fixture';
   const scheduled={id:scheduleId,kind:'activity',revision:0,record:{type:'Class',batch:'b1',name:'Fixture class',
     status:'Completed',date:'2026-12-01',responsible:'Fixture speaker',schedule:{group:'group_one',topic:'Fixture topic'}},assignments:[]};
   const saved=await request('leader',[scheduled]);
   assert.equal(saved.status,200);
   assert.equal(docs.get(scheduleId).scheduleSlot,'ms_2026-12_1_test-batch');
   assert.equal((await request('student')).body.entries.some(e=>e.id===scheduleId),false);
   const facilitator=(await request('facilitator')).body.entries.find(e=>e.id===scheduleId);
   assert.equal(facilitator.record.schedule.topic,'Fixture topic');
   assert.equal(facilitator.canEdit,true);
   assert.equal((await request('other')).body.entries.some(e=>e.id===scheduleId),false);
   assert.equal((await request('leader',[{...scheduled,revision:1,record:{...scheduled.record,status:'Cancelled',
     schedule:{...scheduled.record.schedule,noClass:true,reason:'Festival'}}}])).status,200);
   assert.equal((await request('facilitator')).body.entries.find(e=>e.id===scheduleId).record.schedule.noClass,true);
   console.log('PASS: shared programmes, linked assignments, transactional rollback, scoped permissions and archived history.');
 }catch(e){console.error(e.stack);process.exitCode=1;}finally{server.close();server.closeAllConnections();}
});
