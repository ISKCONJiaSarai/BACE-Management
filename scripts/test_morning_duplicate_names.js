const {test}=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const html=fs.readFileSync('public/index.html','utf8').replace(/\r\n/g,'\n');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)+a.length));
const real={id:'real',_id:'mongo-real',name:'Govinda Pr',morningStandardTime:'04:30'};
const copies=[{id:'copy-a',_id:'mongo-copy-a',name:'Govinda Pr',directoryDuplicateOf:'mongo-real'},{id:'copy-b',name:'Govinda Pr',directoryDuplicateOf:'mongo-real'}];
const other={id:'other',name:'Govinda Kumar',morningStandardTime:'04:30'};
function fixture(devotees=[real,...copies,other]){
 const c=vm.createContext({DB:{devotees,attendance:[]},APP:{},TODAY:'2026-12-22',iso:x=>x,fmtD:x=>x,uid:()=>Math.random().toString(),pct:(a,b)=>b?Math.round(a/b*100):0,isHiddenFromDirectory:()=>false,isDevoteeHidden:()=>false,getMorningHiddenDevotees:()=>[],localStorage:{getItem:()=>null}});
 vm.runInContext(section('    function parseTimeMinutes(','    function getMorningAvailableWeeks(')+section('    function computePeriodMorningMetrics(','    /* =========================================================================\n       📄 MORNING')+section('    function parseMorningCSV(','    function getSampleMorningData(')+section('    function _morningDevKey(','    let morningRemarks='),c);return c;
}
const raw=(...lines)=>['EnNo\tName\tIn/Out\tDateTime',...lines].join('\n');
test('legacy duplicate profiles resolve to one person; same first name does not copy punches',()=>{
 const c=fixture(); const text=raw('1\tGovinda Pr\tDutyOn\t2026-12-20 04:15:00','1\tGovinda Pr\tDutyOn\t2026-12-20 04:25:00','other\tGovinda Kumar\tDutyOn\t2026-12-21 04:30:00','copy-a\tGovinda Pr\tDutyOn\t2026-12-21 04:20:00');
 const d=c.parseMorningCSV(text,'2026-12-20');
 assert.equal(d.rows.length,2);assert.equal(d.rows.find(r=>r.devoteeId==='real').timeInMin,255);
 assert.equal(d.rows.find(r=>r.devoteeId==='other').status,'Absent');
 d.weekly=c.computePeriodMorningMetrics(d.byDateRows,d.availableDates,'2026-12-22',7);assert.equal(d.weekly.devStats.length,2);
 assert.equal(d.weekly.devStats.find(x=>x.devotee.id==='other').presentCount,1);
 assert.equal(d.weekly.devStats.find(x=>x.devotee.id==='real').presentCount,2);
 assert.equal(c._morningDevKey(d.rows[0]),d.rows[0].devoteeId);
});
test('two verified people with identical names and different IDs stay distinct',()=>{
 const c=fixture([{id:'a',name:'Same Name'},{id:'b',name:'Same Name'}]);
 const d=c.parseMorningCSV(raw('a\tSame Name\tDutyOn\t2026-12-20 04:15:00','b\tSame Name\tDutyOn\t2026-12-21 04:20:00'),'2026-12-20');
 assert.equal(d.rows.length,2);assert.equal(d.rows.find(x=>x.devoteeId==='b').status,'Absent');
 assert.deepEqual(Array.from(c.computePeriodMorningMetrics(d.byDateRows,d.availableDates,'2026-12-22',7).devStats.map(x=>x.presentCount)),[1,1]);
});
test('unmapped enrollments with the same display name remain separate',()=>{
 const c=fixture([]); const d=c.parseMorningCSV(raw('101\tSame Name\tDutyOn\t2026-12-20 04:15:00','102\tSame Name\tDutyOn\t2026-12-21 04:20:00'),'2026-12-20');
 assert.equal(d.rows.length,2);d.weekly=c.computePeriodMorningMetrics(d.byDateRows,d.availableDates,'2026-12-22',7);assert.equal(d.weekly.devStats.length,2);assert.deepEqual(Array.from(c.computePeriodMorningMetrics(d.byDateRows,d.availableDates,'2026-12-22',7).devStats.map(x=>x.presentCount)),[1,1]);
});
