const {test}=require('node:test'), assert=require('node:assert/strict');
const vm=require('node:vm'), fs=require('node:fs');
const html=fs.readFileSync('public/index.html','utf8').replace(/\r\n/g,'\n');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)+a.length));
function fixture(){
  const dates=['2026-11-01','2026-11-20','2026-12-13','2026-12-14','2026-12-18','2026-12-21'];
  const byDateRows=Object.fromEntries(dates.map((d,i)=>[d,[{name:'Test Devotee',devoteeId:'test',status:i%2?'Absent':'On Time',timeIn:'04:30'}]]));
  const c=vm.createContext({APP:{qrScope:'morning',morningData:{rows:[],availableDates:dates,byDateRows}},DB:{devotees:[{id:'test',name:'Test Devotee'}],batches:[]},window:{},isHiddenFromDirectory:()=>false,TODAY:'2026-12-22',iso:x=>x,fmtD:x=>x,fmtExactDate:x=>x,esc:x=>String(x),render(){},getMorningHiddenDevotees:()=>[],isDevoteeHidden:()=>false,canonicalDevoteeKey:x=>x.toLowerCase(),matchDevoteeFirstName:(a,b)=>a===b,getDevoteeMorningStandard:()=>({stdTime:'04:30'}),parseTimeMinutes:()=>270,formatMinutesTime:()=>'',canDepartmentReport:()=>true,head:()=>'',av:()=>'',pdfIconSvg:()=>'',baceTeamPanel:()=>'',baceReportDepartment:()=>'',baceReportIcon:()=>'',getStandardReportHTMLFooter:()=>'',_morningDevKey:()=> 'test',getMorningRemark:()=>'',renderDevoteeWarningCell:()=>'',toast:()=>{}});
  c.getStandardReportHTMLHeader=m=>{c.meta=m;return '<header>'+m.durationStr+'</header>';}; c.openReportPreview=p=>{c.print=p;};
  vm.runInContext(section('    function morningProfileMatchesId(','    function findDbDevoteeByAliasOrExact(')+section('    function getRosterPeriodDates(','    function sevaSlotOutcomes(')+section('    function validRosterDate(','    async function saveDailySeva(')+section('    function computePeriodMorningMetrics(','    /* =========================================================================\n       📄 MORNING')+section('    function exportMorningPeriodReportPDF(','    function exportMorningGrowthReportPDF(')+section('    function viewQuickReports(','    /* =========================================================================\n       DEPARTMENT REPORTS'),c);
  return c;
}
test('Morning report and PDF use the selected calendar week; only recorded sessions count',()=>{
 const c=fixture(); c.window.setSevaReportDate('morning','weekly','2026-12-18');
 const r=c.getMorningDepartmentReport('weekly');
 assert.deepEqual(Array.from(r.periodDates),['2026-12-14','2026-12-18']);
 assert.equal(r.totalSessions,2); assert.equal(r.devStats[0].presentCount,1);
 assert.match(c.viewQuickReports(),/Choose week[\s\S]*2026-12-14 – 2026-12-20/);
 c.exportMorningPeriodReportPDF('weekly',r);
 assert.equal(c.meta.durationStr,'2026-12-14 — 2026-12-20');
 assert.match(c.print,/1<\/b> \/ 2/);
});
test('past month, independent week selection and empty period never use other sessions',()=>{
 const c=fixture(); c.window.setSevaReportDate('morning','weekly','2026-12-18');
 c.window.setSevaReportDate('morning','monthly','2026-11');
 c.APP.sevaReportPeriods={morning:'monthly'};
 const r=c.getMorningDepartmentReport('monthly');
 assert.deepEqual(Array.from(r.periodDates),['2026-11-01','2026-11-20']);
 assert.match(c.viewQuickReports(),/Choose month[\s\S]*2026-11/);
 c.exportMorningPeriodReportPDF('monthly',r); assert.equal(c.meta.durationStr,'2026-11-01 — 2026-11-30');
 c.window.setSevaReportDate('morning','monthly','2026-10');
 assert.equal(c.getMorningDepartmentReport('monthly').totalSessions,0);
 assert.match(c.viewQuickReports(),/No attendance records for the selected period/);
 assert.equal(c.getMorningDepartmentReport('weekly').startDate,'2026-12-14');
 c.window.setSevaReportDate('morning','monthly','2027-01');assert.equal(c.getMorningDepartmentReport('monthly').startDate,'2026-10-01');
});
test('PDF permission gate remains and report dates never change legacy or other departments',()=>{
 const c=fixture(); c.window.setSevaReportDate('deity','weekly','2026-11-20');
 c.window.setSevaReportDate('morning','weekly','2026-12-18'); c.canDepartmentReport=()=>false;
 assert.doesNotMatch(c.viewQuickReports(),/data-act="export-morning-period-pdf"/);
 c.exportMorningPeriodReportPDF('weekly',c.getMorningDepartmentReport('weekly'));assert.equal(c.print,undefined);
 assert.equal(c.getRosterPeriodDates('weekly','deity')[0],'2026-11-16');
 assert.equal(c.APP.morningSelectedWeek,undefined);
});
