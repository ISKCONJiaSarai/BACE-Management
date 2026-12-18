
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{test}=require('node:test');
const source=fs.readFileSync('public/bace-demo.js','utf8');
const {buildSteps,arrowPath,stepLocation}=require('../public/bace-demo');
test('roles see guidance and actions for their actual permissions',()=>{
 const titles=(role,args={})=>buildSteps({role,...args}).map(x=>x.title);
 assert(!titles('devotee').includes('Administration'));
 assert(buildSteps({role:'preaching_coord',batch:'b1',batchReports:true},false).some(x=>x.title==='Replay the demo'));
 const track=buildSteps({role:'preaching_coord',batch:'b1',batchReports:true});
 assert.match(track.find(x=>x.title==='Your preaching batches').target,/bace-hub-batch/);assert.match(track.find(x=>x.title==='Class & Care').target,/batchView/);
 for(const name of ['Choose a session','Save attendance','Find Student Progress','Calling Report'])assert(track.some(x=>x.title===name));
 assert.match(track.find(x=>x.title==='Mark the class').copy,/Swipe left.*reveal/);
 assert.match(track.find(x=>x.title==='Find student actions').copy,/Swipe right/);
 assert.equal(track.find(x=>x.title==='Mark the class').live,'attendance');
 assert.equal(track.find(x=>x.title==='Find student actions').live,'contact');
 assert.match(fs.readFileSync('public/index.html','utf8'),/data-demo-capability="attendance-swipes"/);
 assert(!titles('devotee').includes('Batch reports'));
 assert(titles('facilitator',{batch:'b1',batchReports:false}).includes('Class & Care'));
 assert(!titles('facilitator',{batch:'b1',batchReports:false}).includes('Batch reports'));
 assert(titles('preaching_coord',{batch:'b1',batchReports:true}).includes('Batch reports'));
 assert(!titles('preaching_manager',{administration:true}).includes('Your department'));
 assert(titles('preaching_manager',{administration:true}).includes('Administration'));
 assert(titles('dept_head').includes('Your department'));
 assert(!titles('dept_head').includes('Class & Care'));
 assert(titles('internal_manager',{administration:true}).includes('Administration'));
 assert(titles('coordinator',{administration:true}).includes('Your department'));
});
function browser(store,server){
 let timer,frame,ctx=null,dialog;
 function node(){
  const n={hidden:false,offsetHeight:144,offsetWidth:290,isConnected:true,style:{},classList:{toggle(){}},
   closest:()=>null,querySelector:sel=>n.kids[sel]||=(node()),kids:{},
   getBoundingClientRect:()=>({width:100,height:40,top:35,right:170,left:70,bottom:75}),
   focus(){},setAttribute(){},addEventListener(k,f){n[k]=f;}};
  return n;
 }
 const document={body:{append(){}},activeElement:node(),createElement(){dialog=node();dialog.showModal=()=>dialog.open=true;dialog.close=()=>dialog.open=false;return dialog;},
  querySelectorAll:()=>[node()],querySelector:()=>node(),addEventListener(){}};
 const api=[];
 const sb={
  document,innerHeight:700,innerWidth:320,getComputedStyle:()=>({visibility:'visible',opacity:'1'}),CSS:{escape:x=>x},
  window:{baceDemoContext:()=>ctx},addEventListener(){},setTimeout(cb){timer=cb;return 1;},requestAnimationFrame(cb){frame=cb;return 1;},
  AbortSignal:{timeout(){}},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
  fetch:async(url,o)=>{
   assert.equal(url,'/api/auth/demo');const token=o.headers.Authorization.slice(7);api.push([o.method,token]);
   if(o.method==='PUT')server.set(token,true);
   return {ok:true,json:async()=>({seen:!!server.get(token)})};
  }
 };
 vm.runInNewContext(source,sb);
 async function flush(){
  const t=timer;timer=undefined;if(t)t();
  for(let i=0;i<8;i++)await Promise.resolve();
  const r=frame;frame=undefined;if(r)r();
 }
 const as=(account,extra={})=>{
  ctx=account?{account,token:account,role:'devotee',route:'#/calendar',navigate:(route)=>{ctx.route=route;sb.window.BaceDemo.update();},...extra}:null;
  sb.window.BaceDemo.update();
 };
 return {as,flush,api,dialog:()=>dialog,route:()=>ctx?.route,replay:page=>sb.window.BaceDemo.replay(page),
  click:key=>dialog.click({target:{closest:()=>({dataset:{tour:key}})}})};
}
test('auto-show runs once per account, shares state across devices, and manual replay still works',async()=>{
 const server=new Map(),store=new Map();
 const b=browser(store,server);await b.flush();assert.equal(b.api.length,0);
 b.as('one',{blocked:true});await b.flush();assert.equal(b.api.length,0);
 b.as('one');await b.flush();
 assert.equal(b.dialog().open,true);assert.equal(b.dialog().querySelector('h2').textContent,'Welcome to BACE');
 assert.deepEqual(b.api,[['GET','one'],['PUT','one']]);
 b.click('next');await b.flush();assert.equal(b.route(),'#/');
 assert.equal(b.dialog().querySelector('h2').textContent,'Your seva today');
 assert.equal(b.dialog().querySelector('.bace-demo-spot').hidden,false);
 b.click('skip');assert.equal(b.dialog().open,false);assert.equal(b.route(),'#/calendar');
 const other=browser(new Map(),server);other.as('one');await other.flush();assert(!other.dialog());
 other.replay();assert.equal(other.dialog().open,true);
 other.as('two');await other.flush();assert.equal(other.dialog().open,true);
 assert.deepEqual(other.api,[['GET','one'],['PUT','one'],['GET','two'],['PUT','two']]);
 other.as(null);assert.equal(other.dialog().open,false);
});
test('completion writes only the authenticated active, approved, complete account',async()=>{
 const full=fs.readFileSync('routes/authRoutes.js','utf8');
 const routes={}; const writes=[];
 const sandbox={User:{updateOne:async(filter,data)=>{writes.push([filter,data]);return{matchedCount:1}}},requireApproved:[()=>{}],
  router:{get:(path,...args)=>routes.GET=args,put:(path,...args)=>routes.PUT=args}};
 vm.runInNewContext(full.slice(full.indexOf('const tourAccount'),full.indexOf('const client = new OAuth2Client')),sandbox);
 let code;
 routes.GET[1]({user:{profileCompleted:false}},{sendStatus:x=>code=x},()=>{throw Error('incomplete profile allowed');});
 assert.equal(code,403);
 const req={user:{_id:'self',profileCompleted:true},body:{account:'someone-else'}};
 await routes.PUT.at(-1)(req,{json:x=>assert.equal(x.seen,true)},e=>{throw e;});
 assert.equal(writes[0][0]._id,'self');assert.equal(writes[0][0].approvalStatus,'approved');
 assert.deepEqual(Object.keys(writes[0][1].$set),['baceTourSeenAt']);
});
test('the real site menu and approved-render path wire in the demo',()=>{
 const full=fs.readFileSync('public/index.html','utf8');
 assert.match(full,/script defer src="\/bace-demo\.js/);
 assert.match(full,/function mobileNavDropdown[\s\S]*?data-act="open-bace-demo"[\s\S]*?menuItems.filter/);
 assert.match(full,/case 'open-bace-demo':[^\n]+BaceDemo\?\.replay/);
 assert.match(full,/function approvedBaceSession\(\)[\s\S]*?profileCompleted === true/);
 let compiled=0;
 for (const m of full.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
  if(m[1].trim()&&m[1].includes('window.baceDemoContext =')){new vm.Script(m[1]);compiled++;}
 }
 assert.equal(compiled,1);
});

test('first-time tour shows the Calendar button before it enters Calendar',async()=>{
 const b=browser(new Map(),new Map());b.as('one',{route:'#/'});await b.flush();
 const title=()=>b.dialog().querySelector('h2').textContent;
 b.click('next');await b.flush();assert.equal(title(),'Your seva today');
 b.click('next');await b.flush();assert.equal(title(),'Find Calendar');assert.equal(b.route(),'#/');
 assert.equal(b.dialog().querySelector('[data-tour="next"]').textContent,'Open Calendar');
 b.click('next');await b.flush();assert.equal(title(),'Choose a calendar view');assert.equal(b.route(),'#/calendar');
 b.click('next');await b.flush();assert.equal(title(),'Choose a date');
 b.click('next');await b.flush();assert.equal(title(),'Read the day’s schedule');
 b.click('back');await b.flush();assert.equal(title(),'Choose a date');
});
test('detailed tour introduces each section before its controls',()=>{
 for(const role of ['devotee','facilitator','preaching_coord','preaching_manager','internal_manager','dept_head','coordinator','admin']){
  const steps=buildSteps({role,batch:'example',administration:['admin','coordinator','preaching_manager','internal_manager'].includes(role)});
  const seq=(...titles)=>titles.map(t=>steps.findIndex(s=>s.title===t)).every((n,i,all)=>n>=0&&(!i||n>all[i-1]));
  assert(seq('Find Calendar','Choose a calendar view','Choose a date','Read the day’s schedule','Find Devotees','Search for a devotee'));
  if(steps.some(s=>s.title==='Class & Care'))assert(seq('Find Preaching','Find the batch level','Your preaching batches','Class & Care','Open Attendance','Choose a session','Mark the class','Save attendance','Find Student Progress','Review Student Progress','Find Follow-up','Review Follow-up'));
  if(steps.some(s=>s.title==='Administration'))assert(seq('Find the menu','Find Administration','Administration'));
 }
});

test('detailed guidance covers exports and keeps report steps permission-scoped',()=>{
 const base={role:'preaching_coord',batch:'batch-example',department:'dept1',departmentRoute:'#/dept/dept1',departmentModule:'cleaning'};
 const full=buildSteps({...base,batchReports:true,schedule:true,combined:true});
 const titles=full.map(s=>s.title);
 for(const t of ['Find student actions','Call or open WhatsApp','Note the response','Save or share the Calling Report','Find Student PDF','Save the Batch PDF','Choose batches and months','Download or share the schedule','Share the roster image','Find the department stats image'])assert(titles.includes(t),t);
 assert(titles.indexOf('Find student actions')<titles.indexOf('Note the response'));
 assert(titles.indexOf('Calling Report')<titles.indexOf('Save or share the Calling Report'));
 const limited=buildSteps(base).map(s=>s.title);
 for(const t of ['Calling Report','Find Student PDF','Batch reports','Find Combined Reports','Find the schedule'])assert(!limited.includes(t),t);
});

test('only the menu has a replay button and additional workflows are covered',()=>{
 const html=fs.readFileSync('public/index.html','utf8');
 assert.doesNotMatch(html,/data-page-demo|showPageDemo/);
 assert.match(html,/class="bace-demo-menu"/);
 const steps=buildSteps({role:'coordinator',profileId:'dev1',department:'d1',departmentRoute:'#/attendance',departmentModule:'morning',morningReports:true,communityReports:true});
 const names=steps.map(s=>s.title);
 for(const t of ['Search across BACE','Use voice in BACE AI','Review your profile','Read a notification','Find the Morning Programme report','Save Morning Programme reports','Filter the reports'])assert(names.includes(t),t);
 assert(!buildSteps({role:'devotee'}).some(s=>s.title==='Filter the reports'));
});

test('connector ends on the exact highlighted control after the card is positioned',()=>{
 const target={left:40,right:110,top:150,bottom:185};
 assert.match(arrowPath({left:12,right:316,top:220,bottom:390},target),/^M 75 220 L 75 185 /);
 assert.match(arrowPath({left:60,right:300,top:12,bottom:120},target),/^M 75 120 L 75 150 /);
 assert.match(arrowPath({left:180,right:320,top:130,bottom:200},target),/^M 180 167.5 L 110 167.5 /);
 const care=buildSteps({role:'preaching_coord',batch:'b1',batchReports:true});
 assert.equal(care.find(x=>x.title==='Open Attendance').target,'[data-k="batchAttView"][data-v="mark"]');
 assert.equal(care.find(x=>x.title==='Calling Report').target,'[data-act="open-calling-report-pdf"]');
});

test('the breadcrumb names the page and tab before each control',()=>{
 const track=buildSteps({role:'preaching_coord',batch:'b1',batchReports:true});
 const where=title=>stepLocation(track.find(x=>x.title===title));
 assert.deepEqual(where('Find Calendar'),['Home']);
 assert.deepEqual(where('Choose a date'),['Calendar','Week view']);
 assert.deepEqual(where('Open Attendance'),['Preaching','Batch','Class & Care','Attendance']);
 assert.deepEqual(where('Review Student Progress'),['Preaching','Batch','Class & Care','Student Progress']);
 assert.deepEqual(where('Batch reports'),['Preaching','Batch','Overview']);
});

test('photo and noticeboard guidance uses actual controls and permissions',()=>{
 const regular=buildSteps({role:'devotee',profileId:'self'});
 const admin=buildSteps({role:'admin',noticeboardAdmin:true});
 const photo=regular.find(s=>s.title==='Upload a profile photo');
 assert.equal(photo.route,'#/devotee/self');
 assert.equal(photo.target,'[data-act="pick-devotee-photo"]');
 assert(regular.some(s=>s.title==='Read the Noticeboard'));
 assert(!regular.some(s=>s.title==='Publish a notice'));
 assert.equal(admin.find(s=>s.title==='Add a notice or poster').adminTab,'Noticeboard');
 assert.deepEqual(stepLocation(admin.find(s=>s.title==='Publish a notice')),['Administration','Noticeboard']);
});

test('appearance is available to everyone and admin steps follow the account tabs',()=>{
 const titles=c=>buildSteps(c).map(x=>x.title);
 assert(titles({role:'devotee'}).includes('Switch Light or Dark mode'));
 const manager=titles({role:'preaching_manager',administration:true,adminTabs:['Batches'],batchTeam:true});
 assert(manager.includes('Assign the batch team'));assert(!manager.includes('Edit a department'));assert(!manager.includes('Create a notification'));
 const admin=titles({role:'admin',administration:true,adminTabs:['Batches','Departments','Notifications'],inventoryAdmin:true});
 assert(admin.includes('Edit a department'));assert(admin.includes('Create a notification'));assert(admin.includes('Add a stock item or book'));
});
