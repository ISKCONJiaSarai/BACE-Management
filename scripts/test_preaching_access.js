const assert=require('node:assert/strict'),Module=require('node:module'),base=Module._load,express=require('express');
const batch={_id:'batch-internal',customId:'b1',name:'Batch one',level:1,status:'Active',facilitators:['p1'],budget:{allocated:20},time:'19:00'};
const other={_id:'other-internal',customId:'b2',name:'Other',level:2,status:'Inactive',coordinator:'p1'};
const member={_id:'m1',customId:'student',name:'Student'};
const batches=[batch,other];
const q=f=>({sort(){return this},select(){return this},lean:async()=>f()});
const Batch={find:()=>q(()=>batches),findOne:f=>q(()=>batches.find(b=>b.customId===f.customId))};
const Devotee={find:f=>q(()=>f.batch===batch._id?[member]:[])};
const docs=new Map();
const Record={find:f=>q(()=>[...docs.values()].filter(x=>x.batch===f.batch)),findById:id=>q(()=>docs.get(id)),
 create:async d=>{ if(docs.has(d._id))throw Object.assign(Error(),{code:11000});docs.set(d._id,d);return{toObject:()=>d};},
 findOneAndUpdate:(f,u)=>q(()=>{const old=docs.get(f._id);if(old?.revision!==f.revision)return null;
   const d={...old,...u.$set};docs.set(f._id,d);return d;})};
class Schema {}
const Programme={findOne:f=>q(()=>f._id==='class1'&&f.batch===batch._id?{record:{type:'Class',status:'Completed',date:'2026-12-15'}}:null)};
const people={
 regular:[{role:'devotee',approvalStatus:'approved'},{_id:'p9'}],
 facilitator:[{role:'facilitator',approvalStatus:'approved'},{_id:'p1'}],
 admin:[{role:'admin',approvalStatus:'approved'},{_id:'p2'}],
 pending:[{role:'admin',approvalStatus:'pending_approval'},{_id:'p2'}],
};
const auth={getAdminEmails:()=>[],isBaceAdminEmail:()=>false,isSuryaEmail:()=>false,protect:(req,res,next)=>{
 const n=people[req.headers.authorization?.split(' ')[1]];if(!n)return res.sendStatus(401);
 [req.user,req.devotee]=n;next();
}};
Module._load=function(path,owner,...rest){
 if(owner?.filename?.endsWith('preachingAccess.js')&&path==='./auth')return auth;
 if(owner?.filename?.endsWith('batchRoutes.js')||owner?.filename?.endsWith('batchAttendanceRoutes.js')){
  if(path==='../models')return{Batch,Devotee};
  if(path==='mongoose')return{Schema,models:{SharedBatchAttendance:Record},model:()=>Programme};
 }
 return base.call(this,path,owner,...rest);
};
process.env.JWT_SECRET='fixture-only';
const app=express();app.use(express.json());app.use('/batch',require('../routes/batchRoutes'));app.use('/att',require('../routes/batchAttendanceRoutes'));
Module._load=base;
const server=app.listen(0,'127.0.0.1',async()=>{
 const origin='http://127.0.0.1:'+server.address().port;
 async function req(path,who,data){
  const r=await fetch(origin+path,{method:data?'PUT':'GET',headers:{...(who?{Authorization:'Bearer '+who}:{}),'Content-Type':'application/json'},body:JSON.stringify(data)});
  return [r.status,r.headers.get('content-type')?.includes('json')?await r.json():null,r.headers.get('cache-control')];
 }
 try{
  assert.equal((await req('/batch'))[0],401);
  assert.equal((await req('/batch','pending'))[0],403);
  const [,reg,cache]=await req('/batch','regular');
  assert.match(cache,/no-store/);assert.equal(reg.batches.length,1);assert(!reg.batches[0].time);assert(!reg.batches[0].budget);assert.equal(reg.batches[0].access.view,false);assert.deepEqual(reg.inactiveLevels,[2]);
  const [,fac]=await req('/batch','facilitator');
  assert.equal(fac.batches[0].access.edit,true);assert.equal(fac.batches[0].time,'19:00');assert(!fac.batches[0].budget);assert.equal(fac.batches[1].access.view,false);
  assert.equal((await req('/att/b1','regular'))[0],404);
  assert.equal((await req('/att/b2','facilitator'))[0],404);
  assert.equal((await req('/att/b2','admin'))[0],200);
  const body={revision:0,marks:[{devotee:'student',status:'Present'}]};
  assert.equal((await req('/att/b1/class1','regular',body))[0],404);
  assert.equal((await req('/att/b1/class2','facilitator',body))[0],404);
  assert.equal((await req('/att/b1/class1','facilitator',{revision:0,marks:[{devotee:'notmember',status:'Present'}]}))[0],400);
  assert.equal((await req('/att/b1/class1','facilitator',body))[1].session.revision,1);
  assert.equal((await req('/att/b1/class1','admin',body))[0],409);
  const [,snap]=await req('/att/b1','admin');
  assert.equal(snap.members[0].id,'student');assert.deepEqual(snap.sessions[0].marks,body.marks);
  assert.deepEqual((await req('/att/b1/class1','facilitator',{revision:1,marks:[{devotee:'student',status:''}]}))[1].session.marks,[]);
  console.log('PASS: scoped batch list, unpublished data excluded, scoped roster, attendance reconciliation and stale revision.');
 }catch(e){console.error(e);process.exitCode=1;}finally{server.close();server.closeAllConnections();}
});
