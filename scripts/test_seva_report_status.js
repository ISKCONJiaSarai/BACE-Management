const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const h=fs.readFileSync('public/index.html','utf8');
const a=h.indexOf('    function drawCanvasRoundRect'), b=h.indexOf('    function generateWeeklyChartCanvas',a);
const f=h.slice(h.indexOf('    function isDeitySingingService'),h.indexOf('    function isTwoDevoteeService'))+h.slice(a,b);
for (const dept of ['deity','cleaning']) {
 const names=[], strokes=[], fetched=[];let path=[];
 const ctx={
   scale(){},fillRect(){},save(){},restore(){},beginPath(){path=[];},moveTo(x,y){path.push([x,y]);},lineTo(x,y){path.push([x,y]);},arcTo(){},quadraticCurveTo(){},closePath(){},fill(){},stroke(){strokes.push([this.strokeStyle,path.slice()]);},
   createLinearGradient(){return {addColorStop(){}};},fillText(s,x,y){names.push([s,x,y]);},measureText(s){return {width:String(s).length*9};}
 };
 const canvas={getContext:()=>ctx,toDataURL:()=> 'data:image/png;base64,fixture'};
 const services=[{id:'regular',name:'Regular'},{id:'missed',name:'Missed duty'},{id:'pending',name:'Pending duty'},{id:'extra',name:dept==='deity'?'Deity Dressing':'Western Toilet'},{id:'skip',name:'Tomorrow only'}];
 const today={regular:{devotees:'First Person & Second Person',status:'done'},missed:{devotees:'Another Person',status:'missed'},pending:{devotees:'Pending Person',status:'pending'},extra:{devotees:'First & Second',status:'partial',devOutcomes:[{orig:'Assigned Person',status:'missed',sub:'Cover Person'},{orig:'Other Person',status:'done'}]},skip:{devotees:'',status:'not-scheduled'}};
 if (dept==='deity') {
   services.push({id:'d4',name:'Mangal Aarti singing'},{id:'d5',name:'Narasimha Aarti singing'});
   services.push({id:'d1',name:'Temple Hall Cleaning'},{id:'d2',name:'Deity Wake-up'},{id:'d3',name:'Deity Worship'},{id:'d6',name:'Morning Bhoga offering'},{id:'d7',name:'Evening Bhoga offering'},{id:'d8',name:'Deity Rest'});
   for (const id of ['d1','d2','d3','d6','d7','d8']) today[id]={devotees:'Pending Person',status:'pending'};
   today.d4={devotees:'Morning Singer \u2705',status:'done'};
   today.d5={devotees:'Evening Singer \u274c Cover Singer \u2705',status:'missed',devOutcomes:[{orig:'Evening Singer',status:'missed',sub:'Cover Singer'}]};
 }
 const roster={services};
 const c={APP:{deityRoster:roster,cleaningRoster:roster},window:{_baceLogoImg:{},_bacePrabhupadaImg:{}},document:{createElement:()=>canvas},initDepartmentRosters(){},canEditRoster:()=>true,TODAY:'today',iso:d=>d,dayOff:n=>n===2?'third date':'tomorrow',fullDayName:d=>d,fmtD:d=>d,allottedDailyServices:r=>r.services,isDatedExtra:id=>['extra','skip'].includes(id),hasAllottedSeva:s=>!!s.devotees,getRosterSlot:(r,d,id)=>{fetched.push([d,id]);return d==='today'?today[id]:d==='third date'?{devotees:'Third '+id,status:'pending'}:{devotees:'Tomorrow Person',status:'pending'}}};
 vm.createContext(c);
 const previewStart=h.indexOf('    function openShareRosterModal(');
 const previewCode=h.slice(previewStart,h.indexOf('\n      const modalHtml',previewStart))+'\n    }';
 vm.runInContext(f+'\n'+previewCode+'\nopenShareRosterModal('+JSON.stringify(dept)+');',c);
 assert.equal(c.APP.modalData.dataUrl,'data:image/png;base64,fixture');
 assert(!names.some(([t])=>/\b(?:Done|Missed|Pending)$/.test(t)&& t!==''));
 for (const name of ['Pending Person','Another Person','Assigned Person','Cover Person','Other Person','Tomorrow Person']) assert(names.some(([t])=>t===name),name);
 if(dept==='deity') {
   assert.equal(canvas.width,2390);
   assert.deepEqual(fetched.filter(([d])=>d==='third date').map(([,id])=>id),['d4','d5','d1','d2','d3','d6']);
   assert(names.some(([t,x])=>t==='Third d6' && x>880));
   assert(!names.some(([t])=>['Third d7','Third d8','Third extra'].includes(t)));
   assert(names.some(([t,x])=>t==='third date, third date' && x>880));
   assert(names.some(([t])=>t==='Morning Singer'));
   assert.match(names.map(([t])=>t).join(' '), /Evening Singer & Cover Singer/);
 }
 if(dept==='cleaning') {
   assert.equal(canvas.width,1800);
   assert(!fetched.some(([d])=>d==='third date'));
 }
 const icons=strokes.filter(([color,path])=>['#047857','#DC2626'].includes(color)&&path.length>=3);
 assert.deepEqual(icons.map(([color,p])=>[color,p.length]),[['#047857',3],['#DC2626',4],['#DC2626',4],['#047857',3],['#047857',3]]);
 assert(icons.every(([,p])=>p.every(([x])=>x>302&&x<573)));
 console.log(dept+' preview: green ticks, red crosses, substitutes, no pending/tomorrow marks');
}
