
const fs=require('fs'),path=require('path'),http=require('http'),os=require('os'),cp=require('child_process');
const {test}=require('node:test'),a=require('node:assert/strict');
const root=path.resolve('.');
const day=new Date(Date.now()+19800000).toISOString().slice(0,10);
const plus=n=>new Date(Date.parse(day+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const sessions=[{sessionId:'ms_demo',revision:1,date:day,marks:[{devotee:'person1',status:'Present'}]}];
const b=(id,name,level,allowed,status='Active')=>({_id:'mongo_'+id,customId:id,name,level,status,...(allowed?{memberCount:1}:{}),day:'Thursday',access:{view:allowed,edit:allowed,report:allowed,configure:allowed,manage:allowed},revision:0});
const members=[{id:'person1',name:'Example Student',membershipPeriods:[{from:day.slice(0,7)+'-01'}]},{id:'person2',name:'Untouched Student',membershipPeriods:[{from:day.slice(0,7)+'-01'}]}];
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname.startsWith('/api/')){
   res.setHeader('Content-Type','application/json');
   if(req.method==='PATCH'&&/^\/api\/rosters\/(deity|cleaning)\/daily$/.test(url.pathname)){
     let raw='';req.on('data',d=>raw+=d);req.on('end',()=>res.end(JSON.stringify({success:true,slot:JSON.parse(raw)})));return;
   }
   const role=req.headers.authorization?.split(' ').at(-1), boss=role==='admin';
   const paths={
    '/api/departments':{departments:[{_id:'deity_mongo',customId:'dp3',name:'Deity Department',module:'deity',status:'Active'}]},
    '/api/rosters/deity':{roster:{services:[{id:'service',name:'Special Bhoga offering',time:'07:30'}],slots:{[plus(0)]:{service:{isDailyOverride:true,devotees:'Today Fixture'}},[plus(2)]:{service:{isDailyOverride:true,devotees:'Future Fixture'}}}}},
    '/api/devotees':{data:[]}, '/api/followups':{data:boss?[{id:'f1',subjectName:'Fixture follow-up',due:day,status:'Pending'}]:[]},
    '/api/auth/me':{user:{id:role,email:role+'@example.invalid',name:'Preview',role:boss?'admin':'devotee',approvalStatus:role==='pending'?'pending_approval':'approved',profileCompleted:true}},
    '/api/batches':{batches:[b('b1','Gita for Life',1,boss),b('b5','Arjun Sabha',2,boss),b('b7','Narad Sabha',3,false),b('b8','Gaurvani Sabha',4,false),...(boss?[b('b2','Sreshtha',1,true,'Inactive')]:[])],inactiveLevels:[1]},
    '/api/programmes':{entries:boss?[{id:'ms_demo',revision:1,assignments:[],record:{kind:'activity',id:'ms_demo',batch:'b1',date:day,name:'Gita session',type:'Class',status:'Completed'}},{id:'ms_saved_existing',revision:1,assignments:[],record:{kind:'activity',id:'ms_saved_existing',batch:'mongo_b1',date:day.slice(0,7)+'-01',name:'Existing scheduled class',type:'Class',status:'Scheduled'}},{id:'ms_future',revision:1,assignments:[],record:{kind:'activity',id:'ms_future',batch:'b1',date:plus(2),name:'Future Session Fixture',type:'Class',status:'Scheduled'}},{id:'ms_future_meeting',revision:1,assignments:[],record:{kind:'activity',id:'ms_future_meeting',date:plus(2),name:'Future Meeting Fixture',type:'Meeting',status:'Scheduled'}}]:[]},
    '/api/attendance/preaching/b1':{members,sessions},'/api/attendance/preaching/b5':{members:[],sessions:[]}
   };
   return res.end(JSON.stringify({success:true,...paths[url.pathname]}));
 }
 if(url.pathname==='/test'){res.setHeader('content-type','text/html');return res.end('<iframe id="v" src="/"></iframe><pre id="result"></pre><script>'+run.toString()+';run();</script>');}
 const f=url.pathname==='/'?'index.html':url.pathname.slice(1); const file=path.join(root,'public',f);
 if(!file.startsWith(path.join(root,'public')+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',f.endsWith('.css')?'text/css':f.endsWith('.js')?'text/javascript':f.endsWith('.html')?'text/html':'application/octet-stream');
 let data=fs.readFileSync(file), rosterTest;
 if(f==='index.html'){
  const init='<script>window.AbortSignal.timeout=()=>new AbortController().signal;document.startViewTransition=undefined;localStorage.setItem("bace_token",new URLSearchParams(location.search).get("staff")||"guest");localStorage.setItem("bace_user",JSON.stringify({id:"test",email:"test@example.invalid",name:"Preview",role:"devotee",approvalStatus:"approved",profileCompleted:true}));</script>';
  rosterTest='<script>window.rosterFixture={app:APP,renderDepartmentRosterPanel,generateRosterCanvas,generateWeeklyChartCanvas,viewAdmin,openEditRosterSlotModal,openMissedSubstituteModal,exportDevoteeReportPDF,buildDeityChartText,iso,dayOff};</script>';
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; frame-src 'self' blob:");
  data=data.toString().replace(/\r\n/g,'\n').replace('</head>',init+'</head>').replace("&& location.port !== '5000'","&& false").replace("}catch{\n          if(token!==batchToken())return;\n          DB.batches=[];","}catch(err){window.localBatchError=String(err)+' '+err.stack;\n          if(token!==batchToken())return;\n          DB.batches=[];");
 }
 if(f==='index.html'){const at=data.lastIndexOf('</body>');data=data.slice(0,at)+rosterTest+data.slice(at);}
 res.end(data);
});
async function run(){
 const iframe=document.querySelector('#v'),out=document.querySelector('#result');
 const body=()=>iframe.contentDocument.body;
 async function wait(f){for(let i=0;i<60;i++){try{if(f())return;}catch{}await new Promise(r=>setTimeout(r,110));}throw Error('Missing '+String(f));}
 const log=()=>body().querySelector('[data-ai-history]').innerText;
 function ask(text){const form=body().querySelector('.bace-ai-form');form.querySelector('textarea').value=text;form.requestSubmit();}
 async function open(role,width,companion=false){iframe.style.cssText='width:'+width+'px;height:740px';const next=iframe.src.includes('version=1')?'2':'1';iframe.src='/?staff='+role+'&version='+next+(companion?'&baceCompanion=1':'')+'#/calendar';await new Promise(r=>iframe.addEventListener('load',r,{once:true}));await wait(()=>body().querySelector('.bace-ai-fab')?.style.display==='grid'&&!body().querySelector('#appSplashScreen'));if(!companion)body().querySelector('.bace-ai-fab').click();await wait(()=>!body().querySelector('#bace-ai-panel').hidden);}
 try{
   await open('admin',375);
   if (iframe.contentDocument.documentElement.dataset.theme!=='light') throw Error('Default theme is not light');
   const rectFor = sel => body().querySelector(sel).getBoundingClientRect();
   const layout = () => {
     const ai=rectFor('.bace-ai-fab'), updates=rectFor('.mobile-today-btn'), nav=rectFor('.botnav');
     if(Math.abs((ai.top+ai.bottom)-(updates.top+updates.bottom))>2 || ai.bottom>nav.top-4 || updates.right>ai.left-4) throw Error('Mobile buttons overlap or are not aligned');
   };
   layout();
   iframe.style.width='320px'; layout(); iframe.style.width='375px';
   const todayBtn=body().querySelector('.mobile-today-btn');
   todayBtn.click();
   await wait(()=>body().querySelector('.mobile-today-sheet'));
   const sectionTitles=[...body().querySelectorAll('.mobile-today-sheet .tp-section-title')].map(e=>e.innerText);
   if(sectionTitles.filter(x=>x.toLowerCase().includes('seva')).length!==1 || sectionTitles.some(x=>x.toLowerCase().includes('my services today'))) throw Error('Today Updates has duplicate Seva sections');
   body().querySelector('.mobile-today-sheet button[data-act="close-mobile-today"]').click();
   await wait(()=>!body().querySelector('.mobile-today-sheet'));
   if(body().querySelector('#bace-ai-panel').hidden)body().querySelector('.bace-ai-fab').click();

   const w=iframe.contentWindow, f=w.rosterFixture, C=w.BaceCleaningRoster;
   const today=f.iso(f.dayOff(0)), tomorrow=f.iso(f.dayOff(1));
   const sun=f.iso(f.dayOff((7-new Date(today+'T12:00:00Z').getUTCDay())%7));
   const other=f.iso(f.dayOff((8-new Date(today+'T12:00:00Z').getUTCDay())%7));
   const roster=f.app.cleaningRoster=C.normalize({weeklySlots:{Sun:{[C.sundayId]:{western:'Western Fixture',indian:'Indian Fixture'}}}});
   f.app.rosterViewMode={cleaning:'weekly'};
   f.app.tab.admin='Cleaning Roster';
   if(!f.viewAdmin().includes('Gallery + Kitchen Front'))throw Error('Admin Console does not share the cleaning roster');
   let markup=f.renderDepartmentRosterPanel('cleaning');
   if(!markup.includes('Western Fixture')||!markup.includes('Indian Fixture')||!markup.includes('Gallery + Kitchen Front'))throw Error('Weekly cleaning assignments missing');
   f.app.rosterViewMode.cleaning='single-day';
   f.app.singleDayDate={cleaning:sun};
   markup=f.renderDepartmentRosterPanel('cleaning');
   if(!markup.includes('Western Toilet Cleaning')||!markup.includes('Indian Fixture'))throw Error('Sunday cleaning missing from daily view');
   f.app.singleDayDate.cleaning=other;
   if(f.renderDepartmentRosterPanel('cleaning').includes('Western Toilet Cleaning'))throw Error('Toilet cleaning visible on a weekday');
   f.app.deityRoster.dressingSchedule=[{id:'test-dressing',date:today,devotees:'First Devotee & Second Devotee',status:'pending'}];
   (f.app.deityRoster.slots[today] ||= {})['dress:test-dressing']={devotees:'First Devotee & Second Devotee',status:'done'};
   f.app.rosterViewMode.deity='single-day';
   f.app.singleDayDate.deity=today;
   markup=f.renderDepartmentRosterPanel('deity');
   if(!markup.includes('Deity Dressing')||!markup.includes('Second Devotee')||!markup.includes('Open Deity Dressing editor'))throw Error('Daily Deity Dressing row or completion action missing');
   f.app.singleDayDate.deity=tomorrow;
   if(f.renderDepartmentRosterPanel('deity').includes('Open Deity Dressing editor'))throw Error('Dressing leaked into another date');
   const labels=[], ctx=w.CanvasRenderingContext2D.prototype, original=ctx.fillText;
   ctx.fillText=function(label,...args){labels.push(label);return original.call(this,label,...args);};
   try{f.generateRosterCanvas('deity'); f.generateWeeklyChartCanvas('cleaning');}finally{ctx.fillText=original;}
   if(!labels.some(x=>String(x).includes('Deity Dressing'))||!labels.some(x=>String(x).includes('Done'))||!labels.some(x=>String(x).includes('Western')))throw Error('Date-specific names/status missing in screenshot exports');
   f.exportDevoteeReportPDF('deity','weekly');
   await wait(()=>body().querySelector('#bace-report-preview iframe')?.contentDocument?.body?.innerText.includes('Deity Dressing'));
   const pdf=body().querySelector('#bace-report-preview iframe').contentDocument.body.innerText;
   if(!pdf.includes('First Devotee & Second Devotee')||!pdf.includes('Done'))throw Error('Dressing assignments or completion missing from PDF preview');
   body().querySelector('[data-report-close]').click();
   const cleaningId=C.services[0].id;
   (roster.slots[today] ||= {})[cleaningId]={devotees:'Cleaning Fixture',status:'pending',isDailyOverride:true};
   f.openEditRosterSlotModal('cleaning',today,cleaningId,'single-day');
   const replacement=body().querySelector('#today-who-input');
   if(!replacement?.nextElementSibling?.matches('button[data-act="today-slot-no-one"]'))throw Error('Small No one button missing beside the existing Cleaning input');
   body().querySelector('#today-who-wrap').style.display='flex';
   replacement.value='Unsaved replacement';
   replacement.nextElementSibling.click();
   await wait(()=>roster.slots[today][cleaningId].status==='missed'&&roster.slots[today][cleaningId].devotees==='Cleaning Fixture');
   const deity=f.app.deityRoster;
   (deity.slots[today] ||= {}).d3={devotees:'Deity Fixture',status:'done',isDailyOverride:true};
   f.openMissedSubstituteModal('deity',today,'d3');
   const deityInput=body().querySelector('#missed-substitute-name');
   if(!deityInput?.nextElementSibling?.matches('button[data-act="save-missed-nobody"]'))throw Error('Small No one button missing beside the existing Deity input');
   deityInput.nextElementSibling.click();
   if(deity.slots[today].d3.status!=='missed'||deity.slots[today].d3.devotees!=='Deity Fixture')throw Error('Deity No one did not save Missed');
   if(body().querySelector('#bace-ai-panel').hidden)body().querySelector('.bace-ai-fab').click();
   await wait(()=>!body().querySelector('#bace-ai-panel').hidden);
   const entry=body().querySelector('.bace-ai-form textarea');
   const put=t=>{entry.value=t;entry.dispatchEvent(new iframe.contentWindow.Event('input',{bubbles:true}));};
   const css=()=>iframe.contentWindow.getComputedStyle(entry);const size=()=>entry.offsetHeight;
   if(size()!==36)throw Error('Composer height '+JSON.stringify([size(),entry.clientHeight,entry.scrollHeight,entry.value,entry.style.height,css().lineHeight,css().padding,css().minHeight,css().border]));
   put('Hello');if(size()!==36)throw Error('Short text expanded the composer');
   put('A long line for the composer to wrap on a narrow phone, followed by more words to make sure the remainder scrolls inside the box.');
   if(size()!==56||entry.scrollHeight<=entry.clientHeight)throw Error('Long text did not expand and scroll');
   const box=entry.getBoundingClientRect(),clear=body().querySelector('[data-ai-clear]');
   if(box.right>clear.getBoundingClientRect().left)throw Error('Clear overlaps text');
   clear.click();if(size()!==36||entry.value)throw Error('Clear did not restore one line');
   ask('What is on my calendar today?');await wait(()=>log().includes('Today on your calendar'));
   body().querySelector('[data-ai-close]').click();await wait(()=>body().querySelector('.bace-ai-fab').getAttribute('aria-expanded')==='false');
   body().querySelector('.bace-ai-fab').click();await wait(()=>!body().querySelector('#bace-ai-panel').hidden);
   ask('And tomorrow?');await wait(()=>log().includes('Tomorrow on your calendar'));
   ask('Which classes after 2 days?');await wait(()=>log().includes('Scheduled classes')&&log().includes('Future Session Fixture'));
   if(log().includes('Future Meeting Fixture'))throw Error('Class query returned meetings');
   ask('Future Session Fixture in two days');await wait(()=>log().match(/Future Session Fixture/g)?.length>=3);
   ask('DT department services list after 2 days');await wait(()=>log().includes('Future Fixture has Special Bhoga offering'));
   if(log().includes('Today Fixture'))throw Error('Relative duty query returned today');
   ask('Show follow-ups');await wait(()=>log().includes('Fixture follow-up'));
   ask('Only pending ones');await wait(()=>log().includes('1 pending saved follow-ups'));
   await open('guest',1100);
   if(log().trim())throw Error('Chat remained after reload/account change');
   if(!body().querySelector('[data-ai-action="report-picker"]').hidden)throw Error('Devotee can see the report picker');
   if(body().querySelector('[data-ai-action="devotee-stats"]').hidden)throw Error('Devotee stats disappeared');
   ask('Show follow-ups');await wait(()=>log().includes('see any saved follow-ups'));
   if(log().includes('Fixture follow-up'))throw Error('Restricted row leaked');
   ask('What about the thing?');await wait(()=>log().includes('Do you want the count'));
   const rect=body().querySelector('#bace-ai-panel').getBoundingClientRect();
   if(rect.left<0||rect.right>body().clientWidth+2)throw Error('Panel overflows desktop');
   await open('admin',375,true);
   if(!body().querySelector('#bace-companion-shell') || body().querySelector('.botnav'))throw Error('Companion mode shows website navigation');
   ask('What is on my calendar today?');await wait(()=>log().includes('Today on your calendar'));
   iframe.src='/?staff=pending#/';await new Promise(r=>iframe.addEventListener('load',r,{once:true}));
   await wait(()=>body().querySelector('.bace-ai-fab')?.style.display==='none'&&!body().querySelector('#appSplashScreen'));
   if(!body().querySelector('#bace-ai-panel').hidden)throw Error('AI panel leaked during onboarding');
   out.textContent='BACE_PREACH_UI_PASS';
 }catch(e){out.textContent='BACE_PREACH_UI_FAIL '+String(e)+' '+body().innerText.slice(-460);}
}
test('BACE AI at phone/desktop widths: context and role-scoped data',async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bace-ui-'));
 const exe=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
 try{
  const html=await new Promise((resolve,reject)=>cp.execFile(exe,['--headless',...(process.platform==='linux'?['--no-sandbox','--disable-dev-shm-usage']:[]),'--disable-gpu','--disable-background-networking','--no-first-run','--disable-extensions','--user-data-dir='+tmp,'--virtual-time-budget=25000','--dump-dom','http://127.0.0.1:'+server.address().port+'/test'],{windowsHide:true,timeout:44000},(e,stdout)=>e?reject(e):resolve(stdout)));
  const result=html.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||'No result';
  a.match(result,/^BACE_PREACH_UI_PASS$/,result);
 }finally{server.close();}
});
