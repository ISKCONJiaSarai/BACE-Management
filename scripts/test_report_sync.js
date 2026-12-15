const assert=require('node:assert/strict'),Module=require('node:module'),express=require('express'),base=Module._load;
const docs=new Map();
const query=(fn)=>({sort(){return this},lean:async()=>fn()});
class Schema { index(){} };Schema.Types={Mixed:Object};
const matches=(d,f)=>d && Object.entries(f).every(([k,v])=>v?.$in?v.$in.includes(d[k]):d[k]===v);
const Model={
 find:f=>query(()=>[...docs.values()].filter(d=>f.$or.some(x=>matches(d,x)))),
 findById:key=>query(()=>docs.get(key)),
 create:async d=>{if(docs.has(d._id))throw Object.assign(Error('duplicate'),{code:11000});docs.set(d._id,d);return d},
 findOneAndUpdate:(f,u)=>query(()=>{const old=docs.get(f._id);if(!matches(old,f))return null;
   const d={...old,...u.$set,revision:old.revision+1};docs.set(f._id,d);return d;})
};
const dept={_id:'db-dept',customId:'dp3',head:'d1'}, other={_id:'db-other',customId:'dp4'};
const batch={_id:'db-batch',customId:'b1',coordinator:'db-coord',status:'Active'};
const scope=(entries)=>({findOne:f=>query(()=>entries.find(x=>matches(x,f))),find:()=>query(()=>entries)});
const ok=(role)=>({role,approvalStatus:'approved'});
const users={
 leader:[ok('area_leader')], head:[ok('dept_head'),{_id:'db-head',customId:'d1',dept:dept._id}], coord:[ok('preaching_coord'),{_id:'db-coord',customId:'d2'}],
 unrelated:[ok('devotee'),{_id:'db-user'}], pending:[{role:'admin',approvalStatus:'pending_approval'}]
};
Module._load=function(id,parent,...rest){
 if(parent?.filename?.endsWith('preachingAccess.js') && id==='./auth')return {getAdminEmails:()=>[],isBaceAdminEmail:()=>false,isSuryaEmail:()=>false};
 if(parent?.filename?.endsWith('reportRoutes.js')){
  if(id==='mongoose')return{Schema,models:{SharedReport:Model}};
  if(id==='../models')return{Department:scope([dept,other]),Batch:scope([batch])};
  if(id==='../middleware/auth')return{protect:(req,res,next)=>{
   const u=users[req.headers.authorization?.split(' ')[1]];if(!u)return res.sendStatus(401);
   [req.user,req.devotee]=u;next();
  }};
 }
 return base.call(this,id,parent,...rest);
};
const app=express();app.use(express.json());app.use('/api/reports',require('../routes/reportRoutes'));Module._load=base;
const server=app.listen(0,'127.0.0.1',async()=>{
 const root='http://127.0.0.1:'+server.address().port+'/api/reports';
 const req=async(method,path,who,body)=>{
  const r=await fetch(root+path,{method,headers:{...(who?{Authorization:'Bearer '+who}:{}),'Content-Type':'application/json'},body:body&&JSON.stringify(body)});
  return {status:r.status,data:r.headers.get('Content-Type')?.includes('application/json')?await r.json():null,cache:r.headers.get('Cache-Control')};
 };
 const record={activities:'Service rota updated',attendance:83,volunteers:4,pending:0};
 try {
  delete process.env.JWT_SECRET;
  assert.equal((await req('GET','','leader')).status,503);
  process.env.JWT_SECRET='isolated-fixture';
  assert.equal((await req('GET','')).status,401);
  assert.equal((await req('GET','','pending')).status,403);
  const p='/department/dp3/2026-12-20';
  assert.equal((await req('PUT',p,'unrelated',{record,revision:0})).status,403);
  assert.equal((await req('PUT','/department/dp4/2026-12-20','head',{record,revision:0})).status,403);
  assert.equal((await req('PUT','/department/dp3/2026-12-21','head',{record,revision:0})).status,400);
  assert.equal((await req('PUT',p,'head',{record:{...record,attendance:110},revision:0})).status,400);
  const first=await req('PUT',p,'head',{record,revision:0});
  assert.equal(first.status,201);
  assert.equal(first.data.report.by,'d1');
  const phone=await req('GET','','head');
  assert.match(phone.cache,/no-store/);
  assert.deepEqual(phone.data.reports,[first.data.report]);
  assert.equal((await req('GET','','unrelated')).data.reports.length,0);
  assert.equal((await req('PUT',p,'head',{record,revision:0})).status,409);
  assert.equal((await req('PUT','/department/dp3/2026-12-27','head',{record,revision:0})).status,201);
  const updated=await req('PUT',p,'head',{record:{...record,activities:'New edit'},revision:1});
  assert.equal(updated.data.report.revision,2);
  assert.equal((await req('PUT',p,'head',{record,revision:1})).status,409);
  const approve='/'+first.data.report.id+'/approve';
  assert.equal((await req('POST',approve,'head',{revision:2})).status,403);
  assert.equal((await req('POST',approve,'leader',{revision:1})).status,409);
  assert.equal((await req('POST',approve,'leader',{revision:2})).data.report.status,'Approved');
  assert.equal((await req('PUT',p,'head',{record,revision:3})).status,409);
  assert.equal((await req('PUT','/narrative/b1/2026-12','coord',{record:{story:'Wins'},revision:0})).status,201);
  assert.equal((await req('GET','','coord')).data.reports[0].story,'Wins');
  assert.equal((await req('GET','','head')).data.reports.length,2);
  console.log('PASS: shared reports, permissions, distinct periods, stale-edit protection and approval lock.');
 }catch(e){console.error(e.stack);process.exitCode=1;}finally{server.close();server.closeAllConnections();}
});
