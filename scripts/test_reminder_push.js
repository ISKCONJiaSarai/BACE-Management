const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),crypto=require('crypto');
const {config,validSubscription,cronAuthorized,deliver}=require('../routes/reminderPush');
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
  assert.equal(sent[0].body,'Open BACE to see your upcoming item.');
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
