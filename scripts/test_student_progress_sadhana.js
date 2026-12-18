const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const h=fs.readFileSync('public/index.html','utf8');
function block(a,b){const i=h.indexOf(a),j=h.indexOf(b,i+1);assert(i>=0&&j>i);return h.slice(i,j);}
test('Student Progress renders with current, fallback and missing Sadhana',()=>{
 const members=[{id:'one',name:'Example One',sadhana:{rounds:0,readingBook:' Current book '}},{id:'two',name:'Example Two',sadhana:{}},{id:'three',name:'Example Three'}];
 const context={APP:{},preachAttendance:new Map([['batch',{ready:true,members}]]),
 dv:id=>id==='two'?{sadhana:{rounds:16,readingBook:'Profile book'}}:{},batchAccess:()=>true,istTodayIso:()=> '2026-12-18',
 computePreachReportRange:()=>({students:[{id:'one',rate:75}]}),esc:String,ic:()=>'',render(){}};
 vm.createContext(context);
 vm.runInContext(block('    let preachSadhanaModal=null;','    function preachFollowupPanel')+block('    function openStudentSadhanaEdit','    async function saveStudentSadhana'),context);
 const page=context.preachStudentProgressPanel('batch');
 assert.match(page,/Japa Rounds/); assert.match(page,/0 rounds\/day/);assert.match(page,/16 rounds\/day/);
 assert.match(page,/Current book/);assert.match(page,/Profile book/);assert.match(page,/Not recorded/);assert.match(page,/75%/);
 context.openStudentSadhanaEdit('batch','two'); assert.match(context.APP.customModalHtml,/Profile book/);
});

