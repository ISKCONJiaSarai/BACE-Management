const {test}=require('node:test'), assert=require('node:assert/strict');
const vm=require('node:vm'), fs=require('node:fs');
const html=fs.readFileSync('public/index.html','utf8').replace(/\r\n/g,'\n');
const section=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)+start.length));
function fixture() {
 const ctx=vm.createContext({APP:{},window:{},TODAY:'2026-12-21',iso:x=>x,fmtD:x=>x,esc:x=>String(x),render(){},
  canDepartmentReport:()=>true,initDepartmentRosters(){},baceTeamPanel:()=>'',baceReportDepartment:()=>'',baceReportIcon:()=>'',getStandardReportHTMLFooter:()=>''});
 ctx.getStandardReportHTMLHeader=meta=>{ctx.meta=meta;return '<header>'+meta.durationStr+'</header>';};
 ctx.openReportPreview=html=>{ctx.print=html;};
 ctx.getDepartmentDevoteeStats=(_d,_p,days)=>{ctx.used=days;return [];};
 const defs=section('    function exportDevoteeReportPDF(','    function sevaSlotOutcomes(')+section('    function validRosterDate(','    async function saveDailySeva(');
 vm.runInContext(defs,ctx);
 return ctx;
}
test('select a past week by any day; both departments preserve their own choice',()=>{
 const c=fixture(), get=(p,k)=>Array.from(c.getRosterPeriodDates(p,k));
 c.window.setSevaReportDate('cleaning','weekly','2026-12-18');
 c.window.setSevaReportDate('deity','weekly','2026-01-01');
 assert.deepEqual(get('weekly','cleaning'),['2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18','2026-12-19','2026-12-20']);
 assert.equal(get('weekly','deity')[0],'2025-12-29');
 assert.equal(get('weekly','deity').at(-1),'2026-01-04');
 assert.deepEqual(get('weekly'),['2026-12-21']);
 c.window.setSevaReportDate('cleaning','weekly','2027-01-01');
 assert.equal(get('weekly','cleaning')[0],'2026-12-14');
});
test('calendar month lengths, December to date, and stored selections by period',()=>{
 const c=fixture(), get=(p,k)=>Array.from(c.getRosterPeriodDates(p,k));
 c.window.setSevaReportDate('cleaning','monthly','2024-02');
 c.window.setSevaReportDate('cleaning','weekly','2026-12-18');
 c.window.setSevaReportDate('deity','monthly','2026-11');
 assert.equal(get('monthly','cleaning').length,29);
 assert.equal(get('monthly','deity').length,30);
 assert.equal(get('monthly').at(-1),'2026-12-21');
 assert.equal(get('weekly','cleaning').at(-1),'2026-12-20');
 assert.match(c.renderSevaReportPicker('cleaning','weekly'),/2026-12-14 – 2026-12-20/);
 assert.match(c.renderSevaReportPicker('deity','monthly'),/type="month"[\s\S]*value="2026-11"/);
});
test('real PDF builder uses exactly the window shown in each report',()=>{
 const c=fixture();
 for(const [d,p,value,start,end] of [['cleaning','weekly','2026-12-18','2026-12-14','2026-12-20'],['deity','monthly','2026-11','2026-11-01','2026-11-30']]){
   c.window.setSevaReportDate(d,p,value);
   c.exportDevoteeReportPDF(d,p);
   assert.equal(c.used[0],start);assert.equal(c.used.at(-1),end);
   assert.equal(c.meta.durationStr,start+' — '+end);
   assert.ok(c.meta.pageTitle.endsWith(start+'_to_'+end));
   assert.ok(c.print.includes(c.meta.durationStr));
 }
});
