const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const h=fs.readFileSync('public/index.html','utf8');
function block(a,b){const i=h.indexOf(a),j=h.indexOf(b,i+1);assert(i>=0&&j>i);return h.slice(i,j);}
test('Student Progress renders with current, fallback and missing Sadhana',()=>{
 const members=[{id:'three',name:'zebra Three'},{id:'two',name:'B Example Two',sadhana:{}},{id:'one',name:'  alpha One',sadhana:{rounds:0,readingBook:' Current book '}}];
 const context={APP:{},preachAttendance:new Map([['batch',{ready:true,members}]]),
 dv:id=>id==='two'?{sadhana:{rounds:16,readingBook:'Profile book'}}:{},batchAccess:()=>true,istTodayIso:()=> '2026-12-18',
 computePreachReportRange:()=>({students:[{id:'one',rate:75}]}),esc:String,ic:()=>'',render(){}};
 vm.createContext(context);
 vm.runInContext(block('    let preachSadhanaModal=null;','    function preachFollowupPanel')+block('    function openStudentSadhanaEdit','    async function saveStudentSadhana'),context);
 const page=context.preachStudentProgressPanel('batch');
 assert.match(page,/Japa Rounds/); assert.match(page,/0 rounds\/day/);assert.match(page,/16 rounds\/day/);
 assert.match(page,/Current book/);assert.match(page,/Profile book/);assert.match(page,/Not recorded/);assert.match(page,/75%/); assert.ok(page.indexOf('alpha One')<page.indexOf('B Example Two')); assert.ok(page.indexOf('B Example Two')<page.indexOf('zebra Three')); assert.deepEqual(members.map(m=>m.id),['three','two','one']);
 context.openStudentSadhanaEdit('batch','two'); assert.match(context.APP.customModalHtml,/Profile book/);
});

