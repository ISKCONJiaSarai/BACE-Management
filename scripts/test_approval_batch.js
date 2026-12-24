const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync('routes/authRoutes.js','utf8');
const start=source.indexOf("router.post('/approve-devotee"), end=source.indexOf('/**',start);
const bid='a'.repeat(24),oid='b'.repeat(24),pendingId='c'.repeat(24),existingId='d'.repeat(24);
function fixture(emailMode=false){
 const writes=[];let handler;
 const batches=[{_id:bid,customId:'b5',name:'Arjun Sabha',level:2,status:'Active'},{_id:oid,customId:'b1',name:'Gita for Life',level:1,status:'Active'}];
 const department={_id:'e'.repeat(24),customId:'dp8',status:'Active'};
 const updateOne=record=>async(q,changes)=>{assert.equal(q._id,record._id); Object.assign(record,changes.$set);writes.push('scope');return {matchedCount:1};};
 const pending={_id:pendingId,customId:'pending',name:'Applicant',email:'fixture@example.invalid',status:'Pending Approval',save:async()=>writes.push('profile')};
 const existing={_id:existingId,customId:'existing',name:'Existing',batch:oid,level:1,status:'Active',history:[{type:'Status'}],save:async()=>writes.push('profile')};
 const user={_id:'f'.repeat(24),username:'Old',role:'devotee',devotee:pendingId,approvalStatus:'pending_approval',save:async()=>writes.push('user')};
 if(emailMode){user.emailRegistration=true;user.profileCompleted=true;user.email='fixture@example.invalid';pending.customId='d_email_'+user._id;existing.email=user.email;existing.sadhana={rounds:16};pending.sadhana={rounds:2};existing.phone='old-number';pending.phone='new-number';}
 const cmp=(row,q)=>q.$or.some(filter=>Object.entries(filter).every(([k,v])=>row[k]===v));
 const sb={normalizeEmail:v=>String(v||'').trim().toLowerCase(),reservedEmail:()=>false,protectedRole:()=>false,escapeRegex:v=>v,require:()=>({findOne:async()=>department,updateOne:updateOne(department)}),router:{post(...args){handler=args.at(-1)}},protect(){},requireAdminOrAreaLeader(){},mongoose:{Types:{ObjectId:{isValid:x=>/^[a-f0-9]{24}$/i.test(x)}}},
   Batch:{findOne:async q=>batches.find(x=>cmp(x,q)),findById:async id=>batches.find(x=>x._id===id),updateOne:async(q,u)=>updateOne(batches.find(x=>x._id===q._id))(q,u)},
   Devotee:{find:async()=>emailMode?[existing]:[],findOne:q=>({select:async()=>[pending,existing].find(x=>cmp(x,q)),then:resolve=>resolve([pending,existing].find(x=>cmp(x,q)))}),deleteOne:async()=>writes.push('pending removed')},User:{findOne:async q=>q.approvalStatus || q._id?.$ne ? (existing.account || null) : user}};
 vm.runInNewContext(source.slice(start,end),sb);
 return {pending,existing,user,writes,batches,department,run:async body=>{const out={};await handler({params:{id:pending.customId},user:{_id:'admin',approvalStatus:'approved',profileCompleted:true},body},{status(s){out.code=s;return this},sendStatus(s){out.code=s;return this},json(o){out.body=o;return this}});return out}};
}
test('approval persists chosen canonical batch, level and membership history',async()=>{const f=fixture(),r=await f.run({batch:bid});assert.equal(r.body.success,true);assert.equal(f.pending.batch,bid);assert.equal(f.pending.level,2);assert.equal(f.pending.history[0].to,'Arjun Sabha');assert.equal(f.user.devotee,pendingId);assert.deepEqual(f.writes,['profile','user']);});
test('linked approval keeps older history and assigns selected batch before removing pending profile',async()=>{const f=fixture(),r=await f.run({batch:'b5',linkToDevoteeId:'existing'});assert.equal(r.body.success,true);assert.equal(f.existing.batch,bid);assert.equal(f.existing.history[1].from,'Gita for Life');assert.equal(f.user.devotee,existingId);assert.deepEqual(f.writes,['profile','user','pending removed']);});
test('invalid batch leaves account, pending profile and existing profile untouched',async()=>{const f=fixture(),r=await f.run({batch:'missing',linkToDevoteeId:'existing'});assert.equal(r.code,400);assert.equal(f.existing.batch,oid);assert.equal(f.user.approvalStatus,'pending_approval');assert.deepEqual(f.writes,[]);});
test('omitting batch preserves linked membership',async()=>{const f=fixture(),r=await f.run({linkToDevoteeId:'existing'});assert.equal(r.body.success,true);assert.equal(f.existing.batch,oid);assert.equal(f.existing.history.length,1);});
test('approval action posts selected batch and refreshes the confirmed roster',async()=>{
 const full=fs.readFileSync('public/index.html','utf8');
 assert.match(full,/data-approve-batch=/);
 const begin=full.indexOf('    async function approveDevoteeAction'),finish=full.indexOf('    async function rejectDevoteeAction',begin);
 const d={id:'pending',name:'Applicant'}, ref={id:'b5',name:'Arjun Sabha'};let req,roster;
 const sb={DB:{devotees:[d],users:[]},dv:()=>d,localStorage:{getItem:()=> 'test-token'},document:{querySelector:q=>({value:q.includes('approve-batch')?bid:q.includes('data-link-select')?'new':''})},normalizeDevotee:x=>x,
   fetch:async (url,o)=>{req=JSON.parse(o.body);return {ok:true,json:async()=>({success:true,devotee:{_id:pendingId,customId:'pending',name:'Applicant Pr',batch:bid,status:'Active'}})}}, batch:x=>x===bid||x==='b5'?ref:null,
   loadPreachAttendance:(...v)=>roster=v,saveDevoteesToStorage(){},logAudit(){},toast(){},render(){},console};
 const c=vm.createContext(sb);vm.runInContext(full.slice(begin,finish),c);await sb.approveDevoteeAction('pending');
 assert.equal(req.batch,bid);assert.equal(d.batch,'b5');assert.equal(d.status,'Active');assert.deepEqual(roster,['b5',true]);
});

test('department role records the exact appointment and assigned department',async()=>{
 const f=fixture(),r=await f.run({role:'dept_head',dept:'dp8',deptDuty:'coordinator'});
 assert.equal(r.body.success,true);
 assert.equal(f.pending.dept,f.department._id);
 assert.equal(f.pending.appointment,'Department Coordinator');
 assert.equal(f.department.head,pendingId);
 assert.equal(f.user.role,'dept_head');
});
test('preaching coordinator persists the exact leadership batch separately from membership',async()=>{
 const f=fixture(),r=await f.run({role:'preaching_coord',batch:oid,leadBatch:bid,batchDuty:'incharge'});
 assert.equal(r.body.success,true);
 assert.equal(f.pending.batch,oid);
 assert.equal(f.batches[0].incharge,pendingId);
 assert.equal(f.batches[1].incharge,undefined);
 assert.equal(f.user.role,'preaching_coord');
});
test('missing scope and occupied posts never approve or replace anyone',async()=>{
 const f=fixture();
 assert.equal((await f.run({role:'dept_head'})).code,400);
 f.batches[0].coordinator=existingId;
 assert.equal((await f.run({role:'preaching_coord',leadBatch:bid,batchDuty:'coordinator'})).code,409);
 assert.equal(f.batches[0].coordinator,existingId);
 assert.equal(f.user.approvalStatus,'pending_approval');
 assert.deepEqual(f.writes,[]);
});

test('explicit linking preserves full and initiated names even when the applicant used their initiated name to register',async()=>{
 const f=fixture(); f.existing.initiatedName='Madhava Das'; f.pending.name='Madhava Das';
 assert.equal((await f.run({linkToDevoteeId:'existing',exactName:f.pending.name})).body.success,true);
 assert.equal(f.existing.name,'Existing'); assert.equal(f.existing.initiatedName,'Madhava Das');
});
test('link adds a missing initiated name but does not replace an already linked account',async()=>{
 const f=fixture(); f.pending.initiatedName='Madhava Das'; f.existing.account={_id:'other'};
 assert.equal((await f.run({linkToDevoteeId:'existing'})).code,409); assert.deepEqual(f.writes,[]);
 delete f.existing.account;
 assert.equal((await f.run({linkToDevoteeId:'existing'})).body.success,true);
 assert.equal(f.existing.initiatedName,'Madhava Das');
});
test('approval matching checks both names on both sides',()=>{
 const from=source.indexOf('function scoreProfileNames');
 const to=source.indexOf("router.get('/users",from);
 const ctx=vm.createContext({});
 vm.runInContext(source.slice(from,to),ctx);
 assert.equal(ctx.scoreProfileNames({name:'Mādhava Das'},{name:'Arun Sharma',initiatedName:'Mādhava Das'}),1);
 assert.equal(ctx.scoreProfileNames({name:'Different',initiatedName:'Arun Sharma'},{name:'Arun Sharma'}),1);
 assert.equal(ctx.scoreProfileNames({name:'',initiatedName:''},{name:'Arun Sharma'}),0);
});

test('a suggested match requires an explicit approval choice before any request',async()=>{
 const full=fs.readFileSync('public/index.html','utf8');
 const begin=full.indexOf('    async function approveDevoteeAction'),finish=full.indexOf('    async function rejectDevoteeAction',begin);
 const d={id:'pending',name:'Applicant'}; let alert, calls=0;
 const sb={DB:{devotees:[d]},dv:()=>d,localStorage:{getItem:()=> 'test'},document:{querySelector:()=>({value:''})},fetch:()=>{calls++;},toast:m=>alert=m};
 vm.runInNewContext(full.slice(begin,finish),sb);
 await sb.approveDevoteeAction('pending');
 assert.equal(calls,0); assert.match(alert,/Choose whether to link/);
});

test('email approval requires identity verification and explicit link to canonical account, preserving existing records',async()=>{
 const f=fixture(true);
 assert.equal((await f.run({linkToDevoteeId:'existing'})).code,400);
 assert.equal((await f.run({identityVerified:true})).code,409);
 assert.equal(f.user.approvalStatus,'pending_approval');
 assert.deepEqual(f.writes,[]);
 const r=await f.run({identityVerified:true,linkToDevoteeId:'existing'});
 assert.equal(r.body.success,true);
 assert.equal(f.user.devotee,existingId);
 assert.equal(f.user.approvalStatus,'approved');
 assert(f.user.emailApprovedAt);
 assert.equal(f.existing.phone,'old-number');
 assert.equal(f.existing.sadhana.rounds,16);
 assert.deepEqual(f.writes,['profile','user','pending removed']);
});
