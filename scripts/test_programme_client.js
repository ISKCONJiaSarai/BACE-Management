const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const h=fs.readFileSync('public/index.html','utf8');
const actions=h.slice(h.indexOf('    // Programmes, recurring templates'),h.indexOf('    let batchSession='));
let token='leader', pending, answer, messages=[],calls=[];
const s={ APP:{user:{id:'me'},route:'#/assign',filters:{},modal:{kind:'form'},draft:{}},
 DB:{activities:[],assignments:[],templates:[],notifications:[],audit:[]},localStorage:{getItem:()=>token},
 AbortSignal,structuredClone,render(){},queueBaceDataRender(){},toast:(m)=>messages.push(m),
 fetch:async(url,opts)=>{calls.push([url,opts]);if(opts.method==='POST')return new Promise(done=>{pending=done;});return {ok:true,json:async()=>({success:true,entries:answer})};}};
vm.createContext(s);
vm.runInContext(actions+'\nthis.load=loadSharedProgrammes;this.save=withProgrammeChange;this.prepare=prepareProgrammeSession;',s);
const tick=()=>new Promise(done=>setImmediate(done));
const event={preventDefault(){},stopPropagation(){}};
const row={id:'ac1',revision:1,record:{id:'ac1',kind:'activity',name:'Shared programme',date:'2026-12-14'},assignments:[]};
(async()=>{
 answer=[row];assert.equal(await s.load(),true);
 assert.equal(s.DB.activities[0].name,'Shared programme');
 s.save(event,()=>{s.DB.activities[0].name='New shared name';s.APP.modal=null;});
 assert.equal(s.DB.activities[0].name,'Shared programme');
 assert.equal(s.APP.modal.kind,'form');
 assert.equal(JSON.parse(calls.at(-1)[1].body).changes[0].revision,1);
 pending({ok:false,status:409,json:async()=>({message:'Someone changed this'})});await tick();
 assert.equal(s.DB.activities[0].name,'Shared programme');
 assert.equal(s.APP.modal.kind,'form');
 assert.equal(messages.at(-1),'Someone changed this');
 s.save(event,()=>{s.DB.activities[0].name='New shared name';s.APP.modal=null;});
 pending({ok:true,status:200,json:async()=>({success:true,entries:[{...row,revision:2,record:{...row.record,name:'New shared name'}}]})});await tick();
 assert.equal(s.DB.activities[0].name,'New shared name');
 assert.equal(s.APP.modal,null);
 token='other';s.APP.user={id:'other'};s.prepare();assert.equal(s.DB.activities.length,0);
 console.log('PASS: browser waits for shared save, preserves forms on a conflict and clears records on account change.');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
