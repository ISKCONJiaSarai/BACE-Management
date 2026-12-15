const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const h=fs.readFileSync('public/index.html','utf8');
const slice=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i);assert(i>=0&&j>i);return h.slice(i,j)};
let token='alice', server=[{id:'r1',revision:1,periodKey:'2026-12-20',dept:'dp3',reportType:'department'}],result=200,write=false,timers=0;
const state={APP:{user:{role:'area_leader'},route:'#/dept-reports'},DB:{reports:[{id:'stale-device-export'}]},AbortSignal,
  localStorage:{getItem:()=>token},document:{querySelector:()=>null},render(){timers++},queueBaceDataRender(){timers++},toast(){},
  fetch:async(_url,opts)=>{
    assert.equal(opts.cache,'no-store');
    assert.equal(opts.headers.Authorization,'Bearer '+token);
    const status=opts.method?result:200;
    return {ok:status<400,status,json:async()=>opts.method?{success:true,report:server[0]}:{success:true,reports:server}};
  }
};
vm.createContext(state);
vm.runInContext(slice('    /* Reports have one authoritative','    function saveDevoteesToStorage()')+
  '\nthis.load=loadSharedReports;this.prepare=prepareReportSession;this.save=writeSharedReport;this.notice=reportNotice;',state);
const compare=vm.runInNewContext(slice('    function compareRecoveryRows(','    async function compareContinuityFile(')+'; compareRecoveryRows');
(async()=>{
 assert.equal(await state.load(),true);
 assert.equal(state.DB.reports[0].id,'r1');
 assert.equal(state.notice(),'');
 server=[{...server[0],revision:2}]; result=409;
 assert.equal(await state.save('department/dp3/2026-12-20','PUT',{revision:1}),null);
 assert.equal(state.DB.reports[0].revision,1);
 result=200;
 assert.equal((await state.save('department/dp3/2026-12-20','PUT',{revision:1})).revision,2);
 token='bob';state.prepare();assert.equal(state.DB.reports.length,0);
 server=[];assert.equal(await state.load(),true);assert.equal(state.DB.reports.length,0);assert(timers>=2);
 assert.equal(compare('bace_activities_store',[{id:'a',n:1},{id:'b'}],[{id:'a',n:2},{id:'c'}]),'1 only here · 1 only in file · 0 match · 1 conflict');
 console.log('PASS: no browser-only reports shown as shared, no stale updates, account switch isolates reports, comparison is read-only.');
})().catch(e=>{console.error(e);process.exitCode=1;});
