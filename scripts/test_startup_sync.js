const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{test}=require('node:test');
const h=fs.readFileSync('public/index.html','utf8');
test('Morning attendance accepts only current server data, not a device backup', async()=>{
  const start=h.indexOf('    let lastMorningFetch'),end=h.indexOf('\n    }',h.indexOf('    function loadMorningAttendanceFromBackend',start))+6;
  assert(start>=0&&end>start);
  let status=200,token='one',renders=0,parsedRaw=[];
  let payload={success:true,hasData:true,rawBiometricText:'server log',devotees:[],hiddenDevotees:[]};
  const storage=new Map([['bace_morning_text','stale device log']]);
  const c={APP:{route:'#/morning'},DB:{attendance:[{category:'Morning programme'},{category:'other'}]},AbortSignal,
    localStorage:{getItem:k=>k==='bace_token'?token:(storage.get(k)??null),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    fetch:async()=>({ok:status===200,json:async()=>payload}),parseMorningCSV:raw=>{parsedRaw.push(raw);return {rows:[{}]};},
    dv(){},saveMorningAttendanceToDB(){},queueBaceDataRender(){renders++;}};
  vm.createContext(c);vm.runInContext(h.slice(start,end)+'\nthis.load=loadMorningAttendanceFromBackend;',c);
  assert(await c.load(true));assert.deepEqual(parsedRaw,['server log']);assert.equal(c.DB.attendance.length,1);assert.equal(renders,1);
  assert(await c.load(true));assert.equal(renders,1);
  status=503;assert.equal(await c.load(true),false);assert(c.APP.morningData);assert.equal(renders,1);
  status=200;payload={success:true,hasData:false,hiddenDevotees:[],devotees:[]};assert(await c.load(true));
  assert.equal(c.APP.morningData,null);assert.equal(storage.get('bace_morning_text'),'stale device log');
});
