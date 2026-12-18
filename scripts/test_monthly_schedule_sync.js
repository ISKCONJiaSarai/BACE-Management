const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const h=fs.readFileSync('public/index.html','utf8');
const methods=h.slice(h.indexOf('    function getScheduleRecords'),h.indexOf('    function openMonthlyScheduleModal'));
const programmes=h.slice(h.indexOf('    // Programmes, recurring templates'),h.indexOf('    let batchSession='));
const ym='2026-12', week={idx:1,start:'2026-12-01',end:'2026-12-06'};
const batchMap={b1:{id:'b1',_id:'mongo-one',name:'Test Sabha'}, b2:{id:'b2',_id:'mongo-two',name:'Second Sabha'}};
const rows=[{id:'ms_2026-12_1_legacy',revision:2,canEdit:true,record:{id:'ms_2026-12_1_legacy',kind:'activity',
 type:'Class',batch:'mongo-one',date:'2026-12-01',start:'7 pm',name:'Test Sabha Class',responsible:'Test Speaker'},assignments:[]}];
const cached={id:'s_1_b2',batchIds:['b2'],saved:true,date:'2026-12-01',time:'8 pm',speaker:'Local-only speaker'};
let token='leader',pending,msgs=[],sent;
function make(legacy){
  const s={APP:{user:{},modal:'custom',route:'#/preaching',monthlyScheduleMonth:ym,_renderMonthlyScheduleModal(){},scheduleModalActive:()=>true},
    DB:{activities:[],assignments:[],templates:[]},AbortSignal,TODAY:'2026-12-14',iso:x=>x,
    localStorage:{getItem:()=>token},structuredClone,crypto:require('node:crypto'),getMonthWeeks:()=>[week],
    getMonthlyScheduleStore:()=>legacy?{[ym]:{1:[cached,{...cached,batchIds:['b1']}]}}:{},
    batch:id=>Object.values(batchMap).find(b=>id===b.id||id===b._id),
    canManageMonthlySchedule:()=>true,toast:m=>msgs.push(m),render(){},queueBaceDataRender(){},
    fetch:async(url,opts)=>{if(opts.method==='POST'){sent=JSON.parse(opts.body);return new Promise(resolve=>pending=resolve);}
      return {ok:true,json:async()=>({success:true,entries:rows})};}};
  vm.createContext(s);
  vm.runInContext(methods+programmes+'\nObject.assign(this,{loadSharedProgrammes,captureSchedule,scheduleRecovery,scheduleChanges,saveSharedMonthlySchedule,installProgrammeEntries,prepareProgrammeSession});',s);
  return s;
}
(async()=>{
 const desktop=make(true), phone=make(false);
 for(const s of [desktop,phone]){assert.equal(await s.loadSharedProgrammes(),true);s.captureSchedule(ym);s.APP.scheduleReady=true;}
 assert.deepEqual(JSON.parse(JSON.stringify(phone.APP.monthlyScheduleDraft)),JSON.parse(JSON.stringify(desktop.APP.monthlyScheduleDraft)));
 assert.equal(phone.APP.monthlyScheduleDraft[1][0].speaker,'Test Speaker');
 assert.equal(desktop.scheduleRecovery(ym).length,1); assert.equal(phone.scheduleRecovery(ym).length,0);
 desktop.APP.monthlyScheduleDraft[1].push(desktop.scheduleRecovery(ym)[0][1]);
 const editClass=desktop.APP.monthlyScheduleDraft[1].find(x=>x.batchIds.includes('b2'));
 editClass.venue='Study Room';editClass.announcements='Bring notes';
 let save=desktop.saveSharedMonthlySchedule();assert.equal(sent.changes.length,1);
 assert.equal(desktop.DB.activities.length,1);assert.equal(msgs.length,0);
 pending({ok:false,status:500,json:async()=>null});await save;
 assert.match(msgs.at(-1),/not confirmed/i); assert.equal(desktop.APP.monthlyScheduleDraft[1].length,2);
 save=desktop.saveSharedMonthlySchedule();
 const change=sent.changes[0];assert.equal(change.record.location,'Study Room');assert.equal(change.record.schedule.announcements,'Bring notes');
 const row={id:change.id,revision:1,canEdit:true,record:{...change.record,id:change.id,kind:'activity'},assignments:[]};
 pending({ok:true,json:async()=>({success:true,entries:[row]})});await save;
 rows.push(row);await phone.loadSharedProgrammes(true);phone.captureSchedule(ym);
 assert.equal(phone.APP.monthlyScheduleDraft[1].length,2);
 assert.equal(phone.APP.monthlyScheduleDraft[1].find(x=>x.batchIds.includes('b2')).speaker,'Local-only speaker');
 assert.equal(phone.APP.monthlyScheduleDraft[1].find(x=>x.batchIds.includes('b2')).venue,'Study Room');
 assert.equal(phone.APP.monthlyScheduleDraft[1].find(x=>x.batchIds.includes('b2')).announcements,'Bring notes');
 assert.equal(desktop.scheduleRecovery(ym).length,0);
 const cancelled={...row,revision:2,record:{...row.record,schedule:{...row.record.schedule,noClass:true,reason:'Festival'}}};
 phone.installProgrammeEntries([cancelled],false);phone.captureSchedule(ym);
 assert.equal(phone.DB.activities.length,1);assert.equal(phone.APP.monthlyScheduleDraft[1].find(x=>x.batchIds.includes('b2')).noClass,true);
 token='different';phone.prepareProgrammeSession();phone.captureSchedule(ym);
 assert.equal(phone.APP.monthlyScheduleDraft[1].length,0);
 console.log('PASS: Schedule uses shared data on both devices; local recovery is explicit, failures keep edits, and cancellations stay off Calendar.');
})().catch(e=>{console.error(e);process.exitCode=1});