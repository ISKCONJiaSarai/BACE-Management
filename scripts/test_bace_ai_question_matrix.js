const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('public/index.html','utf8');
const section=(a,b)=>{const x=html.indexOf(a),y=html.indexOf(b,x);assert(x>=0&&y>x);return html.slice(x,y);};
const context=vm.createContext({
 istTodayIso:()=> '2026-12-17',
 help:new Map([['navigation',1],['attendance',1],['exports',1]]),
 APP:{},DB:{},
});
vm.runInContext(section('      // One IST parser','      function dutyQuestion')
 +section('      function baceOutputFormat','      function mountBaceChart')
 +section('      function namedLookupTerm','      function matchNamedRecords')
 +section('      function sharedRecordQuestion','      async function answerSharedRecords')
 +'\nObject.assign(this,{baceDateRange,continueBaceQuestion,parseCommand,websiteQuestion,baceOutputFormat,namedLookupTerm,sharedRecordQuestion});',context);
const actions={
 'batch-pdf':['Batch PDF','Please show me the batch report'],
 'student-pdf':['Student PDF','Student progress','Follow-up PDF'],
 summary:['Batch summary','Give me a batch summary','Show summary'],
 'open-preaching':['Preaching','Take me to the batch hub'],
 'open-calendar':['Calendar','Open the calendar'],
 'open-departments':['Department Hub','Go to departments'],
 'devotee-stats':['Devotee stats','How many devotees?','Directory statistics'],
 'calling-photo':['Calling report','Show me the call report'],
 'department-photo':['Deity duty chart','Cleaning photo'],
 exports:['Export help','How do I download the PDF?'],
 'combined-pdf':['Compare batches','Combined batch PDF'],
 'report-picker':['Reports and PDFs','Generate a report'],
 attendance:['Attendance','Mark attendance'],
 navigation:['Website help','Navigation help'],
};
for(const [expected,phrases] of Object.entries(actions))for(const phrase of phrases)test('Action: '+phrase,()=>assert.equal(context.parseCommand(phrase),expected));
const topics={
 'calling-report':'What is in the calling report?',
 'student-pdf':'How do I download the student PDF?',
 'batch-pdf':'Where is the batch PDF?',
 'schedule-share':'How do I share my schedule on WhatsApp?',
 'attendance-marks':'What happens if I leave someone unmarked?',
 'attendance-rate':'How is attendance percentage calculated?',
 'student-progress':'Where is student progress?',
 'follow-up':'Where are the follow-ups?',
 'morning-program':'Where can I find the Morning Program?',
 'duty-charts':'Where do I see the Deity chart?',
 schedule:'Where is the calendar?',
 directory:'Where is the directory?',
 updates:'Where are today’s updates?',
};
for(const [expected,phrase] of Object.entries(topics))test('Help: '+phrase,()=>assert.equal(context.websiteQuestion(phrase,'')?.topic,expected));
for(const [phrase,kind] of [['Show saved reports','saved-reports'],['How many pending department reports?','saved-reports'],['List overdue follow-ups','followups'],['Download follow-up PDF',null]])test('Records: '+phrase,()=>assert.equal(context.sharedRecordQuestion(phrase),kind));
for(const [phrase,expected] of [['small image graph','image'],['as a spreadsheet','csv'],['as text','text']])test('Output: '+phrase,()=>assert.equal(context.baceOutputFormat(phrase),expected));
for(const [phrase,day] of [
 ['today','2026-12-17'],['tomorrow','2026-12-18'],['day after tomorrow','2026-12-19'],['after 2 days','2026-12-19'],
 ['in a week','2026-12-24'],['3 days ago','2026-12-14'],['2026-12-20','2026-12-20'],['20th Dec','2026-12-20'],
 ['next Monday','2026-12-21'],['last Thursday','2026-12-10'],['tomorrow not today','2026-12-18'],
 ['not tomorrow but Sunday','2026-12-20'],['2026-02-29',null],['31 April',null]
])test('IST dates: '+phrase,()=>assert.equal(context.baceDateRange(phrase)?.from??null,day));
for(const [phrase,prior,expected] of [
 ['And after 2 days?',{kind:'duty',question:'Evening Bhoga offering tomorrow'},/Evening Bhoga offering.*after 2 days/],
 ['I mean Bhoga offering',{kind:'clarify',question:'Whose service is tomorrow, morning and evening?'},/Bhoga offering morning and evening tomorrow/i],
 ['Tomorrow, not today!',{kind:'named',term:'Gita Jayanti',question:'Gita Jayanti today'},/Gita Jayanti.*tomorrow/],
 ['Only pending ones',{kind:'records',question:'List follow-ups next week',recordKind:'followups'},/pending follow-ups next week/],
 ['As CSV',{kind:'morning-progress',question:'Morning Program attendance last month as image'},/last month as csv/],
 ['Where is Calendar?',{kind:'duty',question:'Who has Deity duty tomorrow?'},/^Where is Calendar\?$/],
])test('Context: '+phrase,()=>assert.match(context.continueBaceQuestion(phrase,prior),expected));
