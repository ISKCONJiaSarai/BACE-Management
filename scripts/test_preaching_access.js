const assert=require('node:assert/strict'),Module=require('node:module'),base=Module._load,express=require('express');
const batch={_id:'batch-internal',customId:'b1',name:'Batch one',level:1,status:'Active',facilitators:['p1'],coordinator:'p3',budget:{allocated:20},time:'19:00'};
const other={_id:'other-internal',customId:'b2',name:'Other',level:2,status:'Inactive',coordinator:'p1'};
const member={_id:'m1',customId:'student',name:'Student',phone:'+91 90000 00000'};
const batches=[batch,other];
const activeId='000000000000000000000001',lead='000000000000000000000002',second='000000000000000000000003';
const q=f=>({sort(){return this},limit(){return this},select(){return this},lean:async()=>f()});
const Batch={find:()=>q(()=>batches),findOne:f=>q(()=>batches.find(b=>b.customId===f.customId)),
 findOneAndUpdate:(f,u)=>q(()=>{const row=batches.find(b=>b._id===f._id);if(!row||f.status&&row.status!==f.status||(row.revision||0)!==(f.revision||0))return null;
  Object.assign(row,u.$set,{revision:(row.revision||0)+u.$inc.revision});return row;
 })};
const Devotee={
 find:f=>q(()=>f._id?.$in?f._id.$in.filter(x=>[lead,second].includes(x)).map(_id=>({_id})):f.batch===batch._id?[member]:[]),
 findOne:f=>q(()=>f.$and[0].batch===batch._id&&f.$and[1].customId===member.customId?member:null),
 aggregate:async ([{$match}])=>$match.batch.$in.includes(batch._id)?[{_id:batch._id,count:1}]:[]
};
const docs=new Map();
const Record={find:f=>q(()=>[...docs.values()].filter(x=>x.batch===f.batch)),findById:id=>q(()=>docs.get(id)),
 create:async d=>{ if(docs.has(d._id))throw Object.assign(Error(),{code:11000});docs.set(d._id,d);return{toObject:()=>d};},
 findOneAndUpdate:(f,u)=>q(()=>{const old=docs.get(f._id);if(old?.revision!==f.revision)return null;
   const d={...old,...u.$set};docs.set(f._id,d);return d;})};
const notes = new Map();
const CallNote={
 find:f=>q(()=>[...notes.values()].filter(x=>x.batch===f.batch&&x.member===f.member)),
 findById:key=>q(()=>notes.get(key)),
 create:async d=>{if(notes.has(d._id))throw Object.assign(Error(),{code:11000});
  const n={...d,createdAt:'2026-12-15T00:00:00Z'};notes.set(n._id,n);return n}
};
class Schema {index(){}}
const Programme={findOne:f=>q(()=>f._id==='class1'&&f.batch===batch._id?{record:{type:'Class',status:'Completed',date:'2026-12-15'}}:null)};
const people={
 regular:[{role:'devotee',approvalStatus:'approved'},{_id:'p9'}],
 facilitator:[{role:'facilitator',approvalStatus:'approved'},{_id:'p1'}],
 coordinator:[{role:'preaching_coord',approvalStatus:'approved'},{_id:'p3'}],
 manager:[{role:'preaching_manager',approvalStatus:'approved'},{_id:'p4'}],
 oc:[{role:'coordinator',approvalStatus:'approved'},{_id:'p5'}],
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
  if(path==='mongoose')return{Schema,models:{SharedBatchAttendance:Record,PreachingCallNote:CallNote},model:()=>Programme};
 }
 return base.call(this,path,owner,...rest);
};
process.env.JWT_SECRET='fixture-only';
const app=express();app.use(express.json());app.use('/batch',require('../routes/batchRoutes'));app.use('/att',require('../routes/batchAttendanceRoutes'));
Module._load=base;
const server=app.listen(0,'127.0.0.1',async()=>{
 const origin='http://127.0.0.1:'+server.address().port;
 async function req(path,who,data,method){
  const r=await fetch(origin+path,{method:method||(data?'PUT':'GET'),headers:{...(who?{Authorization:'Bearer '+who}:{}),'Content-Type':'application/json'},body:JSON.stringify(data)});
  return [r.status,r.headers.get('content-type')?.includes('json')?await r.json():null,r.headers.get('cache-control')];
 }
 try{
  assert.equal((await req('/batch'))[0],401);
  assert.equal((await req('/batch','pending'))[0],403);
  const [,reg,cache]=await req('/batch','regular');
  assert.match(cache,/no-store/);assert.equal(reg.batches.length,1);assert(!reg.batches[0].time);assert(!reg.batches[0].budget);assert(!Object.hasOwn(reg.batches[0],'memberCount'));assert.equal(reg.batches[0].access.view,false);assert.deepEqual(reg.inactiveLevels,[2]);
  const [,fac]=await req('/batch','facilitator');
  assert.equal(fac.batches[0].access.edit,true);assert.equal(fac.batches[0].access.report,false);
  assert.equal((await req('/batch','coordinator'))[1].batches[0].access.report,true);assert.equal(fac.batches[0].memberCount,1);assert(!Object.hasOwn(fac.batches[1],'memberCount'));assert.equal(fac.batches[0].time,'19:00');assert(!fac.batches[0].budget);assert.equal(fac.batches[1].access.view,false);
  assert.equal((await req('/att/b1','regular'))[0],404);
  assert.equal((await req('/att/b1/call-notes','facilitator'))[0],403);
  assert.equal((await req('/att/b1/call-notes','coordinator'))[0],200);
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
  assert.equal(snap.members[0].phone,'+91 90000 00000');
  const url='/att/b1/members/student/call-notes';
  const note={id:'note-fixture',text:'Confirmed the next class.',sessionId:'class1'};
  assert.equal((await req(url,'regular',note,'POST'))[0],404);
  assert.equal((await req('/att/b1/members/other/call-notes','facilitator',note,'POST'))[0],404);
  assert.equal((await req(url,'facilitator',{...note,sessionId:'another-class'},'POST'))[0],404);
  const [created,post]=await req(url,'facilitator',note,'POST');
  assert.equal(created,201);assert.equal(post.note.memberId,'student');
  assert.equal((await req(url,'facilitator',note,'POST'))[0],200);
  assert.equal((await req(url,'facilitator',{...note,text:'Different retry'},'POST'))[0],409);
  assert.equal((await req(url,'admin'))[1].notes.length,1);
  assert(!Object.hasOwn((await req('/att/b1','admin'))[1],'notes'));
  assert.equal((await req(url,'facilitator',{id:'without-class',text:'No class selected'},'POST'))[0],201);
  batches.push({_id:activeId,customId:'active-later',name:'New batch',status:'Inactive',level:2});
  const batchURL='/batch/active-later', usable=async who=>(await req('/batch',who))[1].batches.find(r=>r.customId==='active-later').access;
  assert.equal((await usable('manager')).configure,false);
  assert.equal((await req(batchURL,'manager',{revision:0,coordinator:lead}))[0],404);
  assert.equal((await req(batchURL,'admin',{revision:0,status:'Active'}))[0],200);
  assert.equal((await usable('manager')).manageTeam,true);
  assert.equal((await usable('oc')).manageTeam,false);
  assert.equal((await req('/batch/b1','coordinator',{revision:0,coordinator:lead}))[0],400);
  assert.equal((await req(batchURL,'oc',{revision:1,coordinator:lead}))[0],400);
  assert.equal((await req(batchURL,'regular',{revision:1,coordinator:lead}))[0],404);
  for(const extra of [{status:'Inactive'},{level:3},{secretary:lead}]){
   assert.equal((await req(batchURL,'manager',{revision:1,coordinator:lead,...extra}))[0],400);
  }
  assert.equal((await req(batchURL,'manager',{revision:1,coordinator:activeId}))[0],400);
  const next={coordinator:lead,incharge:second,facilitators:[lead,second,lead],volunteers:[second]};
  const [ok,saved]=await req(batchURL,'manager',{revision:1,...next});
  assert.equal(ok,200);
  assert.equal(saved.batch.coordinator,lead);assert.equal(saved.batch.incharge,second);
  assert.deepEqual(saved.batch.facilitators,[lead,second]);assert.deepEqual(saved.batch.volunteers,[second]);
  assert.equal((await req(batchURL,'manager',{revision:1,volunteers:[]}))[0],409);
  const [removed,result]=await req(batchURL,'manager',{revision:2,coordinator:null,volunteers:[]});
  assert.equal(removed,200);assert.equal(result.batch.coordinator,null);assert.deepEqual(result.batch.volunteers,[]);assert.equal(result.batch.incharge,second);
  console.log('PASS: scoped batch team edits, active batch discovery, attendance, and stale-save protection.');
 }catch(e){console.error(e);process.exitCode=1;}finally{server.close();server.closeAllConnections();}
});
