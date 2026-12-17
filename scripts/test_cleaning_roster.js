const test=require('node:test');
const a=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const BaceCleaningRoster=require('../public/cleaning-roster');
const C=BaceCleaningRoster;
const date='2026-12-20', other='2026-12-19', first=C.services[0].id;
test('canonical database and browser roster hides retired services and contains exactly three 9 pm services',()=>{
  const r=C.normalize({services:[{id:'retired',name:'Old'}],weeklySlots:{Sun:{[C.sundayId]:{western:' One ',indian:'Two'},retired:{devotees:'Old'}}},slots:{[date]:{retired:{status:'done'}}}});
  a.deepEqual(r.services.map(s=>[s.name,s.time]),[['Gallery + Kitchen Front','09:00 PM'],['Basin + Kitchen Front','09:00 PM'],['Prasadam Area + Toilet Gallery','09:00 PM']]);
  a.deepEqual(r.slots,{});
  a.deepEqual(C.sundayAssignments(r),{western:'One',indian:'Two'});
});
test('Sunday inherits two independent weekly assignments and records completion by date',()=>{
  const western=C.sundayDaily[0].id, indian=C.sundayDaily[1].id;
  const r=C.normalize({weeklySlots:{Sun:{[C.sundayId]:{western:'One',indian:'Two'}}}});
  a.equal(C.dailySlot(r,other,western,other),null);
  a.equal(C.dailySlot(r,date,western,other).devotees,'One');
  a.equal(C.dailySlot(r,date,indian,other).devotees,'Two');
  r.slots[date]={[western]:{devotees:'One',status:'done',markedExplicitly:true}};
  r.weeklySlots.Sun[C.sundayId].western='Three';
  a.equal(C.dailySlot(r,date,western,other).devotees,'One');
  a.equal(C.dailySlot(r,date,western,other).status,'done');
  a.equal(C.dailySlot(r,'2026-12-27',western,other).devotees,'Three');
});
test('weekly updates flow to unrecorded daily assignments, not backwards or over completion',()=>{
  const r=C.normalize({weeklySlots:{Sun:{[first]:{devotees:'Original'}}},slots:{[date]:{[first]:{devotees:'Daily',isDailyOverride:true,status:'pending'}},'2026-12-27':{[first]:{devotees:'Completed',status:'done'}}}});
  a.equal(r.weeklySlots.Sun[first].devotees,'Original');
  r.weeklySlots.Sun[first].devotees='Weekly';
  C.syncDaily(r,'Sun',first,other);
  a.equal(C.dailySlot(r,date,first,other).devotees,'Weekly');
  a.equal(C.dailySlot(r,'2026-12-27',first,other).devotees,'Completed');
  a.equal(C.dailySlot(r,'2026-12-13',first,other).devotees,'');
});
test('daily roster only includes Sunday extras on Sunday and dressing on its saved date',()=>{
  const h=fs.readFileSync('public/index.html','utf8');
  const source=h.slice(h.indexOf('    function datedRosterServices('),h.indexOf('    function getRosterSlot('));
  const APP={cleaningRoster:C.normalize({}),deityRoster:{services:[],slots:{[date]:{'dress:test':{devotees:'One & Two',status:'done'}}},dressingSchedule:[{id:'test',date,devotees:'One & Two'}]}};
  const c=vm.createContext({APP,BaceCleaningRoster:C,TODAY:date,iso:d=>d});
  vm.runInContext(source,c);
  a.equal(c.datedRosterServices(APP.cleaningRoster,[other]).length,3);
  a.equal(c.datedRosterServices(APP.cleaningRoster,[date]).length,5);
  a.equal(c.datedRosterServices(APP.deityRoster,[other]).length,0);
  a.equal(c.datedRosterServices(APP.deityRoster,[date])[0].name,'Deity Dressing');
  a.equal(c.getDailyExtraSlot(APP.deityRoster,date,'dress:test').status,'done');
  a.equal(c.getDailyExtraSlot(APP.deityRoster,other,'dress:test'),null);
});
