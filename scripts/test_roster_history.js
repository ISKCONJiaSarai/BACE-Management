const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const express=require('express');
const C=require('../public/cleaning-roster');
const today=new Date(Date.now()+19800000).toISOString().slice(0,10);
const prior=(n)=>new Date(Date.parse(today+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const sunday=prior(-((new Date(today+'T12:00:00Z').getUTCDay()||7)));
const w=C.sundayDaily[0].id,i=C.sundayDaily[1].id,clean=C.services[0].id,dt='dress:d43';
const mk=(devotees,status='pending')=>({devotees,status,time:'',isDailyOverride:true});
const copy=x=>JSON.parse(JSON.stringify(x));
test('past scheduled toilets retain their actual known assignees even when unmarked',()=>{
 const r={slots:{[sunday]:{[w]:mk('Western pending')}},weeklySlots:{Sun:{[C.sundayId]:{western:'New assignee',indian:'Not on record'}}}};
 assert.equal(C.dailySlot(r,sunday,w,today).devotees,'Western pending');
 assert.equal(C.dailySlot(r,sunday,i,today).devotees,'');
 assert.equal(C.dailySlot(r,prior(-((new Date(today+'T12:00:00Z').getUTCDay()||7))+1),w,today),null);
});
test('department daily popup supports saved past toilet and devotional assignments',()=>{
 const h=fs.readFileSync('public/index.html','utf8');
 const APP={cleaningRoster:{services:C.services,slots:{[sunday]:{[w]:mk('West'),[i]:mk('East')}}},deityRoster:{services:[{id:'d1',name:'Temple Hall Cleaning'}],dressingSchedule:[{id:'d43',date:sunday,devotees:'A & B'}],slots:{[sunday]:{d1:mk('Hall A & Hall B'),[dt]:mk('A & B')}}}};
 const iso=x=>x,esc=x=>String(x??''); const ctx=vm.createContext({APP,window:{},BaceCleaningRoster:C,TODAY:today,iso,esc,
   dayOff:prior, getDayKey:C.dayKey, canEditRoster:k=>k!=='denied', initDepartmentRosters(){}, hasAllottedSeva:s=>!!s?.devotees,
   isDatedExtra:id=>id.startsWith('dress:')||C.sundayById.has(id),
   datedRosterServices:(roster,date)=>roster===APP.cleaningRoster?C.sundayDaily:(date[0]===sunday?[{id:dt,name:'Deity Dressing'}]:[]),
   getRosterSlot:(r,d,id)=>r.slots[d]?.[id]||mk(''), isTwoDevoteeService:(dept,s)=>s.id==='d1',
   splitTwoDevotees:x=>x.split(' & '),isDeitySingingService:()=>false,fmtD:iso,render(){},toast(){},ic:()=>''});
 vm.runInContext(h.slice(h.indexOf('    function validRosterDate('),h.indexOf('    function getCurrentDressingMonth(')),ctx);
 for (const [dept,id,title] of [['cleaning',w,'Western Toilet Cleaning'],['cleaning',i,'Indian Toilet Cleaning'],['cleaning',clean,'Gallery + Kitchen Front'],['deity','d1','Temple Hall Cleaning'],['deity',dt,'Deity Dressing']]) {
   APP.customModalHtml='';
   ctx.openEditRosterSlotModal(dept,sunday,id,'single-day');
   assert.match(APP.customModalHtml,new RegExp(title.replace('+','\\+')));
   assert.match(APP.customModalHtml,new RegExp(sunday));
   assert.match(APP.customModalHtml,/today-slot-tick/);
   if(dept==='deity')assert.match(APP.customModalHtml,/id="two-dev-status-1" value="pending"/);
   else assert.match(APP.customModalHtml,/today-slot-no-one/);
 }
 APP.customModalHtml='';
 ctx.openEditRosterSlotModal('cleaning',prior(2),clean,'single-day');
 ctx.openEditRosterSlotModal('denied',sunday,w,'single-day');
 assert.equal(APP.customModalHtml,'');
 APP.deityRoster.slots[prior(2)]={d1:mk('Tomorrow A & Tomorrow B')};
 ctx.openEditRosterSlotModal('deity',prior(2),'d1','single-day');
 assert.match(APP.customModalHtml,/tomorrow-slot-save/);
 assert.match(APP.customModalHtml,/Tomorrow A/);
 assert.match(APP.customModalHtml,new RegExp(prior(2)));
 assert.doesNotMatch(APP.customModalHtml,/today-slot-tick/);
 APP.customModalHtml='';
 ctx.openEditRosterSlotModal('deity',prior(3),'d1','single-day');
 assert.equal(APP.customModalHtml,'');
});
test('server scopes writes to the correct department and only changes one saved date and service',async()=>{
 const source=fs.readFileSync('routes/rosterRoutes.js','utf8');
 const approved=role=>({role,approvalStatus:'approved',profileCompleted:true});
 const users={
   cleaning:{user:approved('dept_head'),devotee:{_id:'clean-lead',dept:'clean-db'}},
   deity:{user:approved('devotee'),devotee:{_id:'dt-lead'}},
   leader:{user:approved('area_leader')}, viewer:{user:approved('devotee')},
   pending:{user:{...approved('coordinator'),approvalStatus:'pending_approval'}}
 };
 const records={
   cleaning:{deptKey:'cleaning',services:C.services,weeklySlots:{Sun:{[C.sundayId]:{western:'Weekly West',indian:'Weekly East'}}},slots:{[sunday]:{[w]:mk('Recorded West'),[i]:mk('Recorded East')}}},
   deity:{deptKey:'deity',services:[{id:'d1'}],weeklySlots:{Sun:{d1:{devotees:'Weekly Hall'}}},dressingSchedule:[{id:'d43',date:sunday,devotees:'A & B'}],slots:{[sunday]:{d1:mk('Original Hall')}}}
 };
 const mod={exports:{}};
 const setPath=(obj,path,val)=>{const keys=path.split('.');const k=keys.pop();for(const x of keys)obj=obj[x]||=(Object.create(null));obj[k]=copy(val);};
 vm.runInNewContext(source,{module:mod,process:{env:{JWT_SECRET:'test-configured'}},console,
  require(name){
   if(name==='express')return express;
   if(name.endsWith('cleaning-roster'))return C;
   if(name==='../middleware/auth')return {getAdminEmails:()=>[],isBaceAdminEmail:()=>false,isSuryaEmail:()=>false,protect(req,res,next){
      const auth=users[req.headers.authorization?.split(' ')[1]];
      if(!auth)return res.status(401).json({success:false});
      Object.assign(req,auth);next();
   }};
   if(name==='../models')return {
     Department:{findOne(q){const k=q.$or[1].module;return {lean:async()=>k==='cleaning'?{_id:'clean-db',customId:'dp8',head:'clean-lead'}:{_id:'dt-db',customId:'dp3',incharge:'dt-lead'} };}},
     DepartmentRoster:{findOne(q){return {lean:async()=>copy(records[q.deptKey])};},async findOneAndUpdate(q,u){for(const [p,v] of Object.entries(u.$set))setPath(records[q.deptKey],p,v);return copy(records[q.deptKey]);}}
   };
   throw Error(name);
  }
 });
 const app=express();app.use(express.json());app.use('/api/rosters', mod.exports);
 const svr=await new Promise(ok=>{const x=app.listen(0,'127.0.0.1',()=>ok(x));});
 const send=(dept,who,v,route='/daily',method='PATCH')=>fetch('http://127.0.0.1:'+svr.address().port+'/api/rosters/'+dept+route,{method,headers:{'Content-Type':'application/json',...(who?{Authorization:'Bearer '+who}:{})},body:JSON.stringify(v)});
 try {
   const b={dateStr:sunday,serviceId:w,devotees:'Recorded West ❌ Substitute',status:'done',devOutcomes:[]};
   const untouched=copy(records.cleaning.weeklySlots);
   for(const [who,status] of [[null,401],['viewer',403],['deity',403],['pending',403]])assert.equal((await send('cleaning',who,b)).status,status);
   assert.equal((await send('cleaning','cleaning',{...b,dateStr:prior(1)})).status,400);
   assert.equal((await send('cleaning','cleaning',{...b,dateStr:'2026-02-30'})).status,400);
   assert.equal((await send('cleaning','cleaning',{...b,dateStr:new Date(Date.parse(sunday+'T12:00:00Z')-86400000).toISOString().slice(0,10)})).status,400);
   const result=await send('cleaning','cleaning',b);
   assert.equal(result.status,200);assert.equal((await result.json()).slot.devotees,b.devotees);
   assert.equal(records.cleaning.slots[sunday][i].status,'pending');assert.deepEqual(records.cleaning.weeklySlots,untouched);
   assert.equal((await send('cleaning','leader',{...b,serviceId:i,devotees:'Recorded East',status:'missed'})).status,200);
   assert.equal((await send('cleaning','leader',{...b,devotees:'Recorded West'},'', 'PUT')).status,200);
   assert.equal(records.cleaning.slots[sunday][w].devotees,b.devotees);
   assert.equal((await send('deity','cleaning',{...b,serviceId:'d1'})).status,403);
   const d=await send('deity','deity',{...b,serviceId:dt,devotees:'A & B',status:'partial',devOutcomes:[{orig:'A',status:'done',sub:''},{orig:'B',status:'missed',sub:'C'}]});
   assert.equal(d.status,200); assert.equal((await d.json()).slot.devOutcomes[1].sub,'C');
   assert.equal(records.deity.dressingSchedule[0].devotees,'A & B');
   const weekly=copy(records.deity.weeklySlots);
   const future={dateStr:prior(2),serviceId:'d1',devotees:'Date A & Date B',time:'04:30 AM',status:'pending',devOutcomes:[]};
   for (const [who,status] of [[null,401],['viewer',403],['cleaning',403],['pending',403]])assert.equal((await send('deity',who,future)).status,status);
   assert.equal((await send('deity','deity',{...future,dateStr:prior(3)})).status,400);
   assert.equal((await send('deity','deity',{...future,status:'done'})).status,400);
   assert.equal((await send('deity','deity',{...future,devOutcomes:[{orig:'A',status:'done',sub:''}]})).status,400);
   const savedFuture=await send('deity','deity',future);
   assert.equal(savedFuture.status,200);
   const savedSlot=(await savedFuture.json()).slot;
   assert.equal(savedSlot.devotees,future.devotees);
   assert.equal(savedSlot.status,'pending');
   assert.equal(savedSlot.isDailyOverride,true);
   assert.equal(savedSlot.markedExplicitly,false);
   assert.deepEqual(records.deity.weeklySlots,weekly);
   assert.equal(records.deity.slots[sunday].d1.devotees,'Original Hall');
   assert.equal((await send('deity','leader',{...future,dateStr:prior(1)})).status,200);
   assert.deepEqual(records.deity.weeklySlots,weekly);
 } finally {await new Promise(ok=>svr.close(ok));}
});

test('a date-specific Deity assignment survives the weekly template and is attributed to the correct devotee when marked',()=>{
 const html=fs.readFileSync('public/index.html','utf8');
 const future=prior(2), weekly={ [C.dayKey(future)]:{d1:{devotees:'Weekly Person',time:'04:30 AM'}} };
 const roster={services:[{id:'d1',name:'Temple Hall Cleaning',time:'04:30 AM'}],weeklySlots:copy(weekly),slots:{[future]:{d1:{...mk('Date Person'),markedExplicitly:false}}}};
 const APP={deityRoster:roster};
 const ctx=vm.createContext({APP,DB:{devotees:[]},TODAY:today,iso:x=>x,BaceCleaningRoster:C,canEditRoster:()=>true,initDepartmentRosters(){},isDeitySingingService:()=>false,canonicalDevoteeKey:x=>x.toLowerCase()});
 const select=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
 vm.runInContext(select('    function getDayKey(','    function saveStoredRoster(')+select('    function datedRosterServices(','    /* =========================================================================',)+select('    function sevaSlotOutcomes(','    function openMissedSubstituteModal('),ctx);
 assert.equal(ctx.getRosterSlot(roster,future,'d1').devotees,'Date Person');
 assert.deepEqual(roster.weeklySlots,weekly);
 assert.equal(ctx.getDepartmentDevoteeStats('deity','weekly',[future]).length,0);
 ctx.TODAY=future;
 roster.slots[future].d1.status='done';
 const stats=ctx.getDepartmentDevoteeStats('deity','weekly',[future]);
 assert.equal(stats.length,1);
 assert.equal(stats[0].name,'Date Person');
 assert.equal(stats[0].assigned,1);
 assert.equal(stats[0].completed,1);
 assert.equal(stats[0].rate,100);
 assert.deepEqual(roster.weeklySlots,weekly);
});
