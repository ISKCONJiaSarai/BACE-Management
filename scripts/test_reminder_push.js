const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),crypto=require('crypto');
// Exercise real delivery logic with transport and database mocked, never contacting a phone.
const pushModules={'node:crypto':crypto,'web-push':{},'../models/ReminderDevice':{},'../models':{},'../middleware/preachingAccess':{}};
const pushModule={exports:{}};
vm.runInNewContext(fs.readFileSync('routes/reminderPush.js','utf8'),{require:n=>pushModules[n],module:pushModule,Buffer,URL,process});
const {config,validSubscription,cronAuthorized,deliver}=pushModule.exports;
const valid={endpoint:'https://fcm.googleapis.com/fcm/send/sample',keys:{p256dh:Buffer.alloc(65).toString('base64url'),auth:Buffer.alloc(16).toString('base64url')}};
test('only approved push-provider endpoints and valid key lengths are accepted',()=>{
  assert(validSubscription(valid));
  for(const endpoint of ['http://fcm.googleapis.com/x','https://fcm.googleapis.com.evil.invalid/x','https://fcm.googleapis.com:8443/x','https://fcm.googleapis.com@127.0.0.1/x','https://127.0.0.1/x'])assert(!validSubscription({...valid,endpoint}));
  assert(!validSubscription({...valid,keys:{...valid.keys,auth:'ABC'}}));
  assert(cronAuthorized('Bearer secret','secret'));
  assert(!cronAuthorized('Bearer other','secret'));
  assert(!cronAuthorized('Bearer secret',''));
  const curve=crypto.createECDH('prime256v1');curve.generateKeys();
  assert(config({BACE_PUSH_PUBLIC_KEY:curve.getPublicKey().toString('base64url'),BACE_PUSH_PRIVATE_KEY:curve.getPrivateKey().toString('base64url')}));
  assert.equal(config({BACE_PUSH_PUBLIC_KEY:'x',BACE_PUSH_PRIVATE_KEY:'y'}),null);
});
test('same item reaches each opted-in active account device once; no private text on status bar',async()=>{
  const rows=[{_id:'dev1-phone',owner:'account1',subscription:valid},{_id:'dev2-phone',owner:'account2',subscription:valid,prefs:{seva:false}},{_id:'inactive',owner:'account3',subscription:valid}];
  const receipts=new Map(), sent=[];
  const deps={config:{},Device:{find:()=>({lean:async()=>rows})},
    User:{find:(q)=>{assert.equal(q.approvalStatus,'approved');return {populate:()=>({lean:async()=>[{_id:'account1',devotee:{_id:'a',customId:'profile1'}},{_id:'account2',devotee:{_id:'b',customId:'profile2'}}]})};}},
    Receipt:{create:async r=>{if(receipts.has(r._id))throw Object.assign(Error(),{code:11000});receipts.set(r._id,r);}},
    send:async(sub,data)=>sent.push(JSON.parse(data))};
  const n={customId:'svc_1',devoteeId:'profile1',category:'Management',title:'Special seva',body:'Do not disclose'};
  await Promise.all([deliver([n,n,{customId:'svc_2',devoteeId:'profile2',category:'Management'}],deps),deliver([n],deps)]);
  assert.equal(sent.length,1);
  assert.equal(sent[0].body,'Open BACE to see the details.');
  assert.equal(sent[0].id,'svc_1');
});
test('current reminder rows align with Today’s Updates and subscribed devices never replay in-tab alerts',()=>{
  const h=fs.readFileSync('public/index.html','utf8');
  for(const m of h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
    if(/\bsrc=|type=["']application\//i.test(m[1]))continue;
    if(m[2].trim())new vm.Script(m[2]);
  }
  const a=h.indexOf('    function todayPersonalReminders'),b=h.indexOf('    /* ========== GLOBAL TODAY',a);
  const today='2026-12-19',before='2026-12-18';
  const ctx={DB:{activities:[],notifications:[{id:'svc_d_2026-12-19_dressing_123',serviceDate:today},{id:'svc_d_2026-12-19_other',serviceDate:today,title:'Personal task'},{id:'past',serviceDate:before}]},getDevoteeServicesForDate:()=>[{id:'123',type:'dressing-roster',sourceKey:'dressing_123'}]};
  vm.runInNewContext(h.slice(a,b),ctx);
  assert.deepEqual(Array.from(ctx.todayPersonalReminders(today,{}),o=>o.id),['123','svc_d_2026-12-19_other']);
  assert.match(h,/shown\.has\(n\.id\) \|\| n\.serviceDate/);
  assert.match(h,/headers:notificationHeaders\(false,token\)/);
  const r=fs.readFileSync('routes/notificationRoutes.js','utf8');
  assert.match(r,/router\.get\('\/', \.\.\.requireApproved/);
  assert.match(r,/\.\.\.recipient\(req,true\)/);
  assert.match(r,/await syncOnce\(\)/);
});

test('notification feed builds a single active assignment from stored roster, rejects other account aliases',async()=>{
 const r=fs.readFileSync('routes/notificationRoutes.js','utf8');
 const handlers={}, docs=new Map(), rows=[{_id:'mongo1',customId:'surya',name:'Surya Kiran',initiatedName:'Surya Narayana Das'},{_id:'mongo2',customId:'other',name:'Surya Chandrasekar'}];
 const d=new Date('2026-12-18T12:00:00Z'); const date='2026-12-19';
 class Clock extends Date{constructor(...args){super(...(args.length?args:[d]));}}
 const query=value=>({select(){return this;},sort(){return this;},lean:async()=>value});
 const empty={find:()=>query([])};
 const notif={
   deleteMany:async()=>{},findOne:async()=>null,updateMany:async()=>({modifiedCount:0}),
   bulkWrite:async ops=>ops.forEach(({updateOne:q})=>docs.set(q.filter.customId,{...q.update.$setOnInsert,...q.update.$set,customId:q.filter.customId})),
   find:q=>query([...docs.values()].filter(x=>!q.devoteeId||q.devoteeId.$in.includes(x.devoteeId)))
 };
 const modules={
   express:{Router:()=>Object.fromEntries(['get','post','put','patch','delete'].map(method=>[method,(url,...fns)=>handlers[method+url]=fns.at(-1)]))},
   mongoose:{models:{}},'../models':{Notification:notif,Devotee:{find:()=>query(rows)},DepartmentRoster:{find:()=>query([{deptKey:'deity',services:[],dressingSchedule:[{id:'x',date,devotees:'HG Surya Narayana Das'}]}])},Camp:empty,Outing:empty,Activity:empty,Batch:empty,Followup:empty},
   './reminderPush':{register(){}},'../middleware/preachingAccess':{requireApproved:[]},'../middleware/auth':{requireAdminOrAreaLeader(){}},'../public/cleaning-roster':require('../public/cleaning-roster')
 };
 vm.runInNewContext(r,{require:n=>modules[n],Date:Clock,console,module:{}});
 const resp=()=>({json(v){this.body=v;},status(v){this.code=v;return this;}});
 const mine=resp(),other=resp();
 await handlers['get/']({query:{devoteeId:'other'},user:{_id:'viewer1'},devotee:rows[0]},mine);
 await handlers['get/']({query:{devoteeId:'surya'},user:{_id:'viewer2'},devotee:rows[1]},other);
 assert.equal(mine.body.notifications.length,1);
 assert.match(mine.body.notifications[0].title,/Tomorrow's Deity Dressing/);
 assert.equal(other.body.notifications.length,0);
 assert.equal(docs.size,1);
});

test('an admin announcement targets approved opted-in devices once even if a seva category is disabled',async()=>{
 const handsets=[{_id:'phone-a',owner:'alice',subscription:valid,prefs:{seva:false}},{_id:'phone-b',owner:'bob',subscription:valid},{_id:'phone-x',owner:'pending',subscription:valid}];
 const received=[],receipts=new Set();const deps={config:{},Device:{find:()=>({lean:async()=>handsets})},User:{find:()=>({populate:()=>({lean:async()=>[{_id:'alice',devotee:{status:'Active'}},{_id:'bob',devotee:null}]})})},
 Receipt:{create:async ({_id})=>{if(receipts.has(_id))throw Object.assign(Error(),{code:11000});receipts.add(_id);}},
 send:async(_,data)=>received.push(JSON.parse(data))};
 const notice={customId:'notice1',devoteeId:'all',sourceType:'announcement',category:'Management'};
 await Promise.all([deliver([notice],deps),deliver([notice],deps)]);
 assert.equal(received.length,2);
 assert.ok(received.every(n=>n.title==='BACE update'&&n.id==='notice1'));
 assert.equal(new Set(received.map(n=>n.tag)).size,2);
});
test('the three-dot menus keep one setting and render only one icon per title',()=>{
 const h=fs.readFileSync('public/index.html','utf8');
 const from=h.indexOf('    function notificationMenu()'),to=h.indexOf('    function viewNotifications()',from);
 const ctx={ic:()=>'',deviceAlertButton:()=>'<button>Turn on notifications</button>'};
 vm.runInNewContext(h.slice(from,to),ctx);
 assert.match(ctx.notificationMenu(),/<details.*data-notif-actions/);
 assert.match(ctx.notificationMenu(),/<summary.*Notification actions/);
 assert.equal(ctx.notificationTitle({title:'📖 Today’s class',em:'📖'}),'Today’s class');
 assert.equal(ctx.notificationTitle({title:'📖 Today’s class',em:'🔔'}),'Today’s class');
 assert.doesNotMatch(h,/Disable phone alerts|Enable phone alerts|Weekly Batch Sessions/);
 const r=fs.readFileSync('routes/notificationRoutes.js','utf8');
 assert.doesNotMatch(r,/Weekly Batch Classes/);
 assert.match(r,/dismissedBy:\{\$ne:viewer\}/);
 assert.match(r,/await reminders\.deliver\(\[notification\]\)/);
});
