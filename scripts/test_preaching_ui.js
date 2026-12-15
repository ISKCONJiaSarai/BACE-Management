
const fs=require('fs'),path=require('path'),http=require('http'),os=require('os'),cp=require('child_process');
const {test}=require('node:test'),a=require('node:assert/strict');
const root=path.resolve('.');
const day=new Date(Date.now()+19800000).toISOString().slice(0,10);
const sessions=[{sessionId:'ms_demo',revision:1,date:day,marks:[{devotee:'person1',status:'Present'}]}];
const b=(id,name,level,allowed,status='Active')=>({_id:'mongo_'+id,customId:id,name,level,status,...(allowed?{memberCount:1}:{}),day:'Thursday',access:{view:allowed,edit:allowed,report:allowed,configure:allowed,manage:allowed},revision:0});
const members=[{id:'person1',name:'Example Student',membershipPeriods:[{from:day.slice(0,7)+'-01'}]},{id:'person2',name:'Untouched Student',membershipPeriods:[{from:day.slice(0,7)+'-01'}]}];
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname.startsWith('/api/')){
   res.setHeader('Content-Type','application/json');
   const role=req.headers.authorization?.split(' ').at(-1), boss=role==='admin';
   const paths={
    '/api/devotees':{data:[]},
    '/api/auth/me':{user:{id:role,email:role+'@example.invalid',name:'Preview',role:boss?'admin':'devotee',approvalStatus:'approved',profileCompleted:true}},
    '/api/batches':{batches:[b('b1','Gita for Life',1,boss),b('b5','Arjun Sabha',2,boss),b('b7','Narad Sabha',3,false),b('b8','Gaurvani Sabha',4,false),...(boss?[b('b2','Sreshtha',1,true,'Inactive')]:[])],inactiveLevels:[1]},
    '/api/programmes':{entries:boss?[{id:'ms_demo',revision:1,assignments:[],record:{kind:'activity',id:'ms_demo',batch:'b1',date:day,name:'Gita session',type:'Class',status:'Completed'}},{id:'ms_saved_existing',revision:1,assignments:[],record:{kind:'activity',id:'ms_saved_existing',batch:'mongo_b1',date:day.slice(0,7)+'-01',name:'Existing scheduled class',type:'Class',status:'Scheduled'}}]:[]},
    '/api/attendance/preaching/b1':{members,sessions},'/api/attendance/preaching/b5':{members:[],sessions:[]}
   };
   return res.end(JSON.stringify({success:true,...paths[url.pathname]}));
 }
 if(url.pathname==='/test'){res.setHeader('content-type','text/html');return res.end('<iframe id="v" src="/"></iframe><pre id="result"></pre><script>'+run.toString()+';run();</script>');}
 const f=url.pathname==='/'?'index.html':url.pathname.slice(1); const file=path.join(root,'public',f);
 if(!file.startsWith(path.join(root,'public')+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',f.endsWith('.css')?'text/css':f.endsWith('.js')?'text/javascript':f.endsWith('.html')?'text/html':'application/octet-stream');
 let data=fs.readFileSync(file);
 if(f==='index.html'){
  const init='<script>window.AbortSignal.timeout=()=>new AbortController().signal;document.startViewTransition=undefined;localStorage.setItem("bace_token",new URLSearchParams(location.search).get("staff")||"guest");localStorage.setItem("bace_user",JSON.stringify({id:"test",email:"test@example.invalid",name:"Preview",role:"devotee",approvalStatus:"approved",profileCompleted:true}));</script>';
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; frame-src 'self' blob:");
  data=data.toString().replace(/\r\n/g,'\n').replace('</head>',init+'</head>').replace("&& location.port !== '5000'","&& false").replace("}catch{\n          if(token!==batchToken())return;\n          DB.batches=[];","}catch(err){window.localBatchError=String(err)+' '+err.stack;\n          if(token!==batchToken())return;\n          DB.batches=[];");
 }
 res.end(data);
});
async function run(){
 const iframe=document.querySelector('#v'), out=document.querySelector('#result');
 iframe.style.cssText='width:375px;height:740px';
 async function wait(f){for(let i=0;i<45;i++){try{if(f())return;}catch{}await new Promise(r=>setTimeout(r,140));}throw Error('Expected UI missing: '+String(f));}
 function open(path){iframe.src=path;}
 const body=()=>iframe.contentDocument.body;
 try{
   iframe.contentWindow.localStorage.setItem('bace_theme','dark');
   open('/?staff=guest#/preaching');
   await wait(()=>body().innerText.includes('Gita for Life'));
   if(body().querySelector('a[href="#/batch/b1"]'))throw Error('Guest batch links');
   if(body().innerText.includes('Reports Hub'))throw Error('Guest report entry');
   open('/?staff=guest#/batch/b1');
   await wait(()=>body().innerText.includes('Batch unavailable'));
   open('/?staff=admin#/preaching');
   await wait(()=>body().querySelector('a[href="#/preaching-reports"].preach-hub-link'));
   await wait(()=>!body().querySelector('#appSplashScreen'));
   if(body().querySelector('.bace-hub-level.is-open'))throw Error('Levels should start closed');
   const clickLevel=i=>body().querySelector('.bace-hub-toggle[data-level="'+i+'"]').click();
   clickLevel(1);if(body().querySelectorAll('.bace-hub-level.is-open').length!==1)throw Error('Tap did not expand level');
   if(!body().querySelector('.bace-hub-batch[href="#/batch/b1"] [title="1 member"]'))throw Error('Canonical member count absent');
   clickLevel(2);if(body().querySelector('.bace-hub-level.is-open')?.dataset.level!=='2'||body().querySelectorAll('.bace-hub-level.is-open').length!==1)throw Error('Only one level should remain open');
   body().querySelector('.bace-hub-title').click();if(body().querySelector('.bace-hub-level.is-open'))throw Error('Outside tap should close level');
   const title=body().querySelector('.bace-hub-title').getBoundingClientRect(),tools=body().querySelector('.bace-hub-tools').getBoundingClientRect();
   if(title.right>tools.left||title.top>=tools.bottom||tools.right>body().clientWidth+1)throw Error('Header overflow or overlap');
   const header=body().querySelector('.bace-hub-head');
   const pseudo=iframe.contentWindow.getComputedStyle(header,'::before');
   const mid=r=>r.top+r.height/2;
   if(pseudo.height!=='34px'||Math.abs(mid(title)-mid(header.getBoundingClientRect()))>1||Math.abs(mid(title)-mid(tools))>1)throw Error('Batch Hub title, accent, and actions are not vertically centered');
   body().querySelector('a[href="#/preaching-reports"].preach-hub-link').click();
   await wait(()=>body().querySelector('[data-act="new-preach-open"]'));
   const hub = () => body().querySelector('.p-report-hub');
   if(!hub().querySelector('.p-report-level h2')||hub().querySelector('.p-report-level svg'))throw Error('Report batch picker should group by level without icons');
   const rect = s => hub().querySelector(s).getBoundingClientRect();
   const inspect = () => {
     const back = rect('.p-report-back'), title = rect('h1');
     if (back.left < title.right - 2 || back.height < 43) throw Error('Back alignment/size '+JSON.stringify([back,title]));
     if (hub().scrollWidth > hub().clientWidth + 2) throw Error('Reports Hub overflows');
   };
   inspect();
   hub().querySelector('[data-act="new-preach-open"]').click();
   await wait(() => body().innerText.includes('Example Student'));
   inspect();
   if(hub().querySelector('.p-report-content details'))throw Error('Student report contains expandable rows');
   const choiceA = rect('[data-v=students]'), choiceB = rect('[data-v=batch]');
   if (Math.abs(choiceA.width-choiceB.width)>1 || Math.abs(choiceA.height-choiceB.height)>1 || Math.abs(choiceA.top-choiceB.top)>1) throw Error('Unequal report choice tiles');
   body().querySelector('.p-report-choices [data-v=batch]').click();
   await wait(()=>body().innerText.includes('Classes & programs organized'));
   if(!hub().innerText.includes('Attendance breakdown')||!hub().querySelector('.p-report-activities table')||!hub().querySelector('.p-report-content svg'))throw Error('Batch report missing the table or charts');
   body().querySelector('[data-act="new-preach-pdf"]').click();
   await wait(()=>body().querySelector('#bace-report-preview iframe')?.contentDocument?.querySelector('.p-report-activities table'));
   const pdfDoc=body().querySelector('#bace-report-preview iframe').contentDocument;
   if(!pdfDoc.querySelector('.p-report-card svg')||!pdfDoc.querySelector('.p-report-page-break'))throw Error('Unified PDF is missing chart or Student Report page break');
   body().querySelector('#bace-report-preview [data-report-close]').click();
   body().querySelector('.p-report-back').click();
   await wait(()=>body().querySelector('[data-act="new-preach-open"]'));
   iframe.style.width='1040px';
   await new Promise(r=>requestAnimationFrame(r));
   inspect();
   body().querySelector('[data-act="new-preach-open"]').click();
   await wait(()=>body().innerText.includes('Example Student'));
   inspect();
   iframe.style.width='375px';

   body().querySelector('[data-act="new-preach-pdf"]').click();
   await wait(()=>body().querySelector('#bace-report-preview [data-report-print]:not([disabled])'));
   body().querySelector('#bace-report-preview [data-report-close]').click();
   if(body().querySelector('#bace-report-preview'))throw Error('Close preview');
   const tabs=[...body().querySelectorAll('.p-report-choices button')];
   if(tabs.length!==2||Math.abs(tabs[0].getBoundingClientRect().width-tabs[1].getBoundingClientRect().width)>2)throw Error('Report choices should align');
   tabs[1].click();await wait(()=>body().querySelector('[data-v="batch"][aria-pressed="true"]'));
   body().querySelector('.p-report-back').click();
   await wait(()=>body().querySelector('[data-act="new-preach-combined"]'));
   body().querySelector('[data-act="new-preach-combined"]').click();
   await wait(()=>body().innerText.includes('Results by batch'));
   const to=body().querySelector('[data-k="toMonth"]');
   const from=body().querySelector('[data-k="fromMonth"]');
   const d=new Date(to.value+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-1);
   from.value=d.toISOString().slice(0,7);from.dispatchEvent(new iframe.contentWindow.Event('change',{bubbles:true}));
   await wait(()=>body().querySelector('[data-act="new-preach-pdf"]'));
   body().querySelector('[data-act="new-preach-pdf"]').click();
   await wait(()=>body().querySelector('#bace-report-preview iframe')?.contentDocument?.body?.innerText.includes('Results by batch'));
   body().querySelector('#bace-report-preview [data-report-close]').click();
   iframe.contentWindow.go('#/batch/b1');
   await wait(()=>body().querySelector('[data-k="batchView"][data-v="attendance"]'));
   if(!body().querySelector(".bace-batch-agenda li")||body().querySelector(".bace-batch-agenda [data-act]"))throw Error("Monthly class list missing or interactive");
   body().querySelector('[data-k="batchView"][data-v="attendance"]').click();
   await wait(()=>body().querySelector('[data-preach-swipe]'));
   if(body().querySelector('.preach-att-controls select')||body().innerText.includes('Batch settings'))throw Error('Unwanted dropdown or settings');
   if(body().querySelector('[data-act="att-batch"]'))throw Error('Batch selector duplicated inside batch');
   if(!Array.from(body().querySelector('select[data-act="preach-class-inline"]').options).some(o=>o.text.includes('Existing scheduled class')))throw Error('Saved class missing when stored by database ID');
   const row=()=>body().querySelector('[data-preach-swipe][data-d=person1]');
   const status=()=>row().dataset.preachStatus;
   const ptr=(name,x)=>row().dispatchEvent(new iframe.contentWindow.PointerEvent(name,{bubbles:true,pointerId:9,pointerType:'touch',clientX:x,clientY:150}));
   ptr('pointerdown',140);ptr('pointerup',65);if(status()!=='Present')throw Error('Swipe left did not draft Present');
   ptr('pointerdown',65);ptr('pointerup',140);if(status()!=='Absent')throw Error('Swipe right did not draft Absent');
   await new Promise(r=>setTimeout(r,430));
   body().querySelector('[data-act="preach-member-open"]').click();
   if(body().querySelector("[data-preach-member-panel]"))throw Error("Excused tap opened a popup");
   if(status()!=='Excused')throw Error('Could not choose Excused');
   const controls=[...body().querySelector('.bace-roster-tools').children].map(n=>n.getBoundingClientRect());
   if(controls.length!==3||controls.some(r=>Math.abs(r.top-controls[0].top)>2))throw Error('Roster controls not on one row '+JSON.stringify(controls));
   const nameButton=row().querySelector('.preach-member-name'), labelSpan=row().querySelector('.preach-member-label'), statusPill=row().querySelector('.bace-roster-status'), dotsBtn=row().querySelector('[data-member-pop-trigger]');
   const nameCs=iframe.contentWindow.getComputedStyle(nameButton), dotsCs=iframe.contentWindow.getComputedStyle(dotsBtn);
   if(nameCs.textAlign!=='left'||iframe.contentWindow.getComputedStyle(nameButton,'::before').content!=='none')throw Error('Roster name is not left-aligned or has a decorative dot');
   if(statusPill.getBoundingClientRect().left<labelSpan.getBoundingClientRect().right-2)throw Error('Status tag is not to the right of the name');
   if(dotsCs.borderTopWidth!=='0px'||dotsCs.backgroundColor!=='rgba(0, 0, 0, 0)')throw Error('Three dots button still has a square border or background');
   row().querySelector("[data-member-pop-trigger]").click();
   if(!row().querySelector(".bace-member-pop").matches(":popover-open"))throw Error("Member actions did not open");
   if(row().querySelector(".bace-member-pop").children.length!==3||row().querySelector("a[href^='sms:']"))throw Error("Unexpected member actions");
   body().querySelector('[data-act="preach-member-note-open"]').click();
   await wait(()=>body().querySelector('#preach-call-note'));
   if(body().querySelector('[data-act="preach-member-mark"]'))throw Error('Comment sheet shows attendance controls');
   body().querySelector('[data-preach-member-panel] [data-act="close-scrim"]').click();
   const choose=v=>{const f=body().querySelector('[data-preach-filter]');f.value=v;f.dispatchEvent(new iframe.contentWindow.Event('change',{bubbles:true}));};
   choose('Present');
   if(!row().hidden)throw Error('Attendance filter did not hide nonmatching member');
   choose('all');
   const search=body().querySelector('[data-preach-search]');
   search.value='no match';search.dispatchEvent(new iframe.contentWindow.Event('input',{bubbles:true}));
   if(!row().hidden)throw Error('Member search did not filter');
   if(body().scrollWidth>body().clientWidth+2)throw Error('Attendance overflow');
   search.value='';search.dispatchEvent(new iframe.contentWindow.Event('input',{bubbles:true}));
   const w=iframe.contentWindow, original=w.fetch;let saved;
   w.fetch=(url,opt)=>{if(opt?.method==='PUT'&&String(url).includes('/api/attendance/preaching/')){saved=JSON.parse(opt.body);return Promise.resolve(new w.Response(JSON.stringify({success:true,session:{sessionId:'ms_demo',revision:2,marks:saved.marks}})));}return original(url,opt);};
   const save=body().querySelector('.bace-roster-save [data-act=preach-att-save]');if(!save||save.disabled)throw Error('Save attendance unavailable');save.click();
   await wait(()=>saved&&body().querySelector('[data-preach-swipe][data-d=person2]').dataset.preachStatus==='Absent');
   if(saved.marks.find(m=>m.devotee==='person1')?.status!=='Excused'||saved.marks.find(m=>m.devotee==='person2')?.status!=='Absent')throw Error('Save did not preserve Excused and fill untouched member');
   if(iframe.contentWindow.location.hash!=='#/batch/b1')throw Error('Attendance sent staff to a separate page');
   // No page-tree replacement, focus loss, or false errors during unchanged/failed refreshes.
   w.fetch=original;
   await w.loadPreachAttendance('b1',true);
   await new Promise(r=>setTimeout(r,80));
   const shell=body().querySelector('.bace-batch-shell');
   await w.loadPreachAttendance('b1',true);
   await new Promise(r=>setTimeout(r,80));
   if(shell!==body().querySelector('.bace-batch-shell'))throw Error('Unchanged polling replaced the batch UI');
   w.fetch=(url,opt)=>String(url).includes('/api/attendance/preaching/')?Promise.resolve(new w.Response('{}',{status:503})):original(url,opt);
   await w.loadPreachAttendance('b1',true);
   await new Promise(r=>setTimeout(r,80));
   if(shell!==body().querySelector('.bace-batch-shell'))throw Error('Temporary HTTP failure replaced last-good attendance');
   w.fetch=original;
   iframe.style.width='1100px';
   open('/?staff=admin#/devotees');
   await wait(()=>!body().querySelector('#appSplashScreen')&&body().innerText.includes('Devotee directory'));
   const directory=body().querySelector('.view');
   await iframe.contentWindow.syncDevoteesFromServer(true);
   await new Promise(r=>setTimeout(r,80));
   if(directory!==body().querySelector('.view')||body().innerText.includes('Updating directory'))throw Error('Unchanged directory flashed on desktop');
   out.textContent='BACE_PREACH_UI_PASS';
 }catch(e){out.textContent='BACE_PREACH_UI_FAIL '+String(e)+' '+iframe.contentWindow.localBatchError+' '+body().innerText.slice(0,350);}
}
test('phone width: permissions, Reports Hub, PDF and attendance',async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bace-ui-'));
 const exe=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
 try{
  const html=await new Promise((resolve,reject)=>cp.execFile(exe,['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--disable-extensions','--user-data-dir='+tmp,'--virtual-time-budget=25000','--dump-dom','http://127.0.0.1:'+server.address().port+'/test'],{windowsHide:true,timeout:44000},(e,stdout)=>e?reject(e):resolve(stdout)));
  const result=html.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||'No result';
  a.match(result,/^BACE_PREACH_UI_PASS$/,result);
 }finally{server.close();}
});
