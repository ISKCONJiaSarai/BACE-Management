const fs=require('node:fs'),vm=require('node:vm'),a=require('node:assert/strict');
const h=fs.readFileSync('public/index.html','utf8');
const part=(start,end)=>{const i=h.indexOf(start),j=h.indexOf(end,i);a(i>=0&&j>i);return h.slice(i,j);};
const outputs=[];let canRead=true,reads=0,chart;
const c=vm.createContext({BaceCleaningRoster:require('../public/cleaning-roster'),
 APP:{route:'#/calendar',user:{},deityRoster:{services:[{id:'custom',name:'Tulasi water service'}]},morningData:{availableDates:['2026-12-04','2026-12-11','2026-11-30'],byDateRows:{}}},
 DB:{followups:[]},can:()=>canRead,batchToken:()=>'account',epoch:0,busy:false,chooser:{},
 setStatus(){},tell:msg=>outputs.push(msg),showAnswer:(...x)=>{outputs.push(x.join(' '));return {append(){}};},answerButton(){},
 fmtD:s=>s,istTodayIso:()=>'2026-12-17',loadMorningAttendanceFromBackend:async()=>{reads++;return true;},
 computePeriodMorningMetrics:(_rows,_all,_start,_count,days)=>({totalPossible:10,avgAttendancePct:days.length===1?(days[0].endsWith('04')?70:90):80})
});
vm.runInContext(part('    const DEFAULT_DEITY_SERVICES','    function getStoredRoster')+part('      // One IST parser','      function parseCommand')+part('      function dutyQuestion','      const dutyDepartment')+part('    const CALENDAR_NAV_ICON','    function fab()')+part('      function baceOutputFormat','      async function answerNamedRecord')+'\nObject.assign(this,{dutyQuestion,dutyRows,botnav,baceDateRange,continueBaceQuestion,askBaceClarification,dutyDate,namedLookupTerm,matchNamedRecords,answerMorningProgress,DEFAULT_DEITY_SERVICES,DEFAULT_CLEANING_SERVICES});',c);
c.mountBaceChart=(card,options)=>{chart=options;};
(async()=>{
 const nav=c.botnav().match(/<button[^>]*data-r="#\/calendar"[\s\S]*?<\/button>/)[0];a.match(nav,/<svg/);a.doesNotMatch(nav,/📅|July/);
 for(const [q,key,label] of [['Morning bhoga offering','deity','Morning Bhoga offering'],['Today morning bhoga offering','deity','Morning Bhoga offering'],['Evening bhog tomorrow','deity','Evening Bhoga offering'],['mangal arati','deity','Mangal Aarti singing'],['Basin + Kitchen Front','cleaning','Basin + Kitchen Front'],['Tulasi water service tomorrow','deity','Tulasi water service']]){
  const query=c.dutyQuestion(q); a.equal(query.keys[0],key,q);
  const roster={services:key==='deity'?[...c.DEFAULT_DEITY_SERVICES,{id:'custom',name:'Tulasi water service'}]:c.DEFAULT_CLEANING_SERVICES};
  a.deepEqual(Array.from(c.dutyRows(key,roster,'2026-12-17',query),x=>x.service),[label],q);
 }
 a.equal(c.dutyQuestion('How do I edit the cleaning roster?'),null);
 const first='who is ring is tomorrow both evening and morning';
 a.equal(c.askBaceClarification(first,null),'Which service should I check for tomorrow?');
 const effective=c.continueBaceQuestion('I mean Bhoga offering',{kind:'clarify',question:first});
 const corrected=c.continueBaceQuestion('tomorrow not today very keep on making mistake',{kind:'duty',question:effective});
 const monday=c.continueBaceQuestion('sorry Monday not tomorrow',{kind:'duty',question:effective});
 const ref=new Date('2026-12-17T08:00:00Z');
 for(const phrase of [effective,corrected]){
   const lookup=c.dutyQuestion(phrase);
   a.equal(c.dutyDate(lookup,ref),'2026-12-18',phrase);
   const rows=c.dutyRows('deity',{services:c.DEFAULT_DEITY_SERVICES},'2026-12-18',lookup);
   a.deepEqual(Array.from(rows,x=>x.service),['Morning Bhoga offering','Evening Bhoga offering']);
 }
 a.equal(c.dutyDate(c.dutyQuestion(monday),ref),'2026-12-21');
 for(const [query,from,to] of [
  ['DT department services list after 2 days','2026-12-19'],['in two days','2026-12-19'],['2 days from now','2026-12-19'],['two days ago','2026-12-15'],['tomorrow, not today','2026-12-18'],['19 December 2026','2026-12-19'],['December 19','2026-12-19'],['next week','2026-12-21','2026-12-27'],['last month','2026-11-01','2026-11-30'],['next seven days','2026-12-17','2026-12-23']
 ]){const r=c.baceDateRange(query); a.equal(r.from,from,query); a.equal(r.to,to||from,query);}
 a.equal(c.dutyDate(c.dutyQuestion('DT department services list after 2 days'),ref),'2026-12-19');
 a.equal(c.dutyDate(c.dutyQuestion('DT department services list after 2 days'),new Date('2026-12-17T20:00:00Z')),'2026-12-20');
 a.equal(c.baceDateRange('31 February'),null);
 a.equal(c.dutyDate(c.dutyQuestion('DT duties next week'),ref),null);
 a.equal(c.namedLookupTerm('Show Gita Jayanti after 2 days'),'gita jayanti');
 a.match(c.continueBaceQuestion('And in two days?',{kind:'calendar',question:'Which classes tomorrow?'}),/^Which classes +in two days/i);
 a.match(c.continueBaceQuestion('I mean Gita Jayanti',{kind:'clarify',question:'What is scheduled after two days?'}),/Gita Jayanti after two days/);

 const q='show me the progress of devotees for this month morning program in small image graph';
 await c.answerMorningProgress(q);
 a.equal(reads,1);a.equal(chart.points.length,2);a.equal(chart.points[0].rate,70);a.match(outputs[0],/80% attendance/);
 canRead=false;await c.answerMorningProgress(q);a.equal(reads,1);a.match(outputs.at(-1),/aren.t available to this account/);
 a.equal(c.namedLookupTerm('Show Gita Jayanti tomorrow'),'gita jayanti');
 a.equal(c.matchNamedRecords('gita jayanti',[{labels:['Gita Jayanti Programme']},{labels:['Gita Jayanti meeting']}]).length,2);
 console.log('PASS: calendar icon, exact bhoga prompts, name ambiguity, chart data and access check.');
})().catch(e=>{console.error(e);process.exit(1)});
