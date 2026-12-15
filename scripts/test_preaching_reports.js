const assert = require('node:assert/strict');
const { build } = require('../public/preaching-reports.js');

const sessions = [
 { id:'old', date:'2026-11-30', type:'Class', status:'Completed', name:'Earlier class' },
 { id:'class1', _id:'a1', date:'2026-12-01', type:'Class', status:'Completed', name:'First class', facilitatorName:'Lead' },
 { id:'class2', _id:'a2', date:'2026-12-07', type:'Class', status:'Scheduled', name:'Held with recorded attendance' },
 { id:'skip', date:'2026-12-08', type:'Class', status:'Cancelled' },
 { id:'pending', date:'2026-12-14', type:'Class', status:'Scheduled' },
 { id:'future', date:'2026-12-21', type:'Class', status:'Completed' },
 { id:'event', date:'2026-12-10', type:'Event', status:'Completed', name:'Group activity' }
];
const members = [
 {id:'s1',_id:'mongo1',name:'One', membershipStart:'2026-11-01'},
 {id:'s2',name:'Two', membershipPeriods:[{from:'2026-12-07',to:'2026-12-09'}]},
 {id:'s3',name:'Three', membershipStart:'2026-11-01'},
 {id:'s4',name:'Four'}
];
const attendance = [
 {devotee:'s1',ref:'old',status:'Present'},
 {devotee:'s1',ref:'class1',status:'Absent',updatedAt:'2026-12-01T14:00:00Z'},
 {devotee:'mongo1',activity:'a1',status:'Late',updatedAt:'2026-12-01T15:00:00Z'},
 {devotee:'s2',activity:'a1',status:'Present'}, // before joining
 {devotee:'s1',activity:'a2',status:'Excused'},
 {devotee:'s2',activity:'a2',status:'Present'},
 {devotee:'s3',activity:'a2',status:'Absent'},
 {devotee:'s3',ref:'skip',status:'Present'},
 {devotee:'s3',ref:'future',status:'Present'},
 {devotee:'s3',ref:'event',status:'Present'},
 {devotee:'unknown',activity:'a2',status:'Present'}
];
const options = {sessions, members, attendance, from:'2026-12-01',to:'2026-12-31',today:'2026-12-15'};
const before = JSON.stringify(options);
const {students,batch} = build({...options, followups:[
 {id:'f1',due:'2026-12-07',status:'Open'},{id:'f1',due:'2026-12-07',status:'Open'},
 {id:'f2',due:'2026-12-10',status:'Completed'},{id:'f3',due:'2026-12-29',status:'Open'}
]});
assert.equal(JSON.stringify(options),before);
assert.equal(students.length,4);
assert.deepEqual(students[0].sessions.map(x=>x.status),['Late','Excused']);
assert.equal(students[0].trend.find(x=>x.month==='2026-11').present,1);
assert.deepEqual(students[1].sessions.map(x=>x.id),['class2']);
assert.deepEqual(students[2].sessions.map(x=>x.status),['Not marked','Absent']);
assert.equal(students[3].rate,null);
assert.equal(students[3].unknownEligibility,2);
assert.equal(batch.planned,5);
assert.equal(batch.held,2);
assert.equal(batch.uniqueReached,2);
assert.equal(batch.eligible,4);
assert.equal(batch.present,2);
assert.equal(batch.unmarked,1);
assert.equal(batch.provisional,true);
assert.equal(batch.rate,50);
assert.equal(batch.coverage,75);
assert.equal(batch.followupsDue,1);
assert.deepEqual(batch.weekly.map(x=>x.date),['2026-11-30','2026-12-07']);
assert.deepEqual(batch.activities.map(x=>[x.id,x.turnout]),[['class1',1],['class2',1],['event',1]]);
assert.equal(students[0].late,1);
assert.equal(students[0].present,1); // Late is attended, but not on time.
assert.equal(batch.late,1);
assert.equal(batch.onTime,1);
assert.equal(batch.absent,1);
assert.equal(batch.excused,1);
assert.equal(batch.activities[0].attendance.present,1);
assert.equal(batch.activities[0].attendance.rate,50);
assert.equal(batch.activities[2].attendance,null);
assert.equal(Object.hasOwn(batch,'students'),false);
const conflict = build({...options, attendance:[
 {devotee:'s1',ref:'class1',status:'Present'},
 {devotee:'s1',ref:'class1',status:'Absent'},
 {devotee:'s1',ref:'class1',status:'Present'}
]});
assert.equal(conflict.students[0].sessions[0].status,'Not marked');
assert.throws(()=>build({from:'2026-02-30',to:'2026-03-01',today:'2026-03-02'}),TypeError);
const { membershipPeriods } = require('../public/preaching-reports.js');
const rosterBatch = {id:'b1',_id:'a',name:'Test batch'};
assert.deepEqual(membershipPeriods({batch:'a',joined:'2026-11-01'},rosterBatch), []);
assert.deepEqual(membershipPeriods({batch:'a',history:[
 {type:'Batch',from:'b2',to:'b1',date:'2026-11-03'},
 {type:'Batch',from:'Test batch',to:'b2',date:'2026-11-14'},
 {type:'Batch',from:'b2',to:'a',date:'2026-12-02'}
]},rosterBatch), [{from:'2026-11-03',to:'2026-11-13'},{from:'2026-12-02',to:''}]);
const {combine}=require('../public/preaching-reports.js');
const combined=combine([{id:'a',name:'Alpha',batch},{id:'b',name:'Beta',batch}]);
assert.equal(combined.batch.uniqueReached,2);
assert.equal(combined.batch.held,4);
assert.equal(combined.batch.eligible,8);
assert.equal(combined.batch.rate,50);
assert.equal(combined.batch.perBatch.length,2);
assert.equal(combined.batch.activities[0].batchName,'Alpha');
assert.equal(combine([{id:'a',name:'Alpha',batch},null]),null);
assert.equal(build({...options,from:'2026-11-01'}).batch.held,3);
console.log('Preaching reports calculations pass');
