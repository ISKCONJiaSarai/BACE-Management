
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
   open('/?staff=admin#/batch/b1');
   await wait(()=>body().querySelector('[data-k="batchView"][data-v="attendance"]')&&!body().querySelector('#appSplashScreen'));
   body().querySelector('[data-k="batchView"][data-v="attendance"]').click();
   await wait(()=>body().querySelector('[data-preach-swipe]'));
   const row=()=>body().querySelector('[data-preach-swipe][data-d=person1]');
   const status=()=>row().dataset.preachStatus;
   const ptr=(name,x)=>row().dispatchEvent(new iframe.contentWindow.PointerEvent(name,{bubbles:true,pointerId:9,isPrimary:true,pointerType:'touch',clientX:x,clientY:150}));
   body().querySelector('[aria-label="App permissions"] [data-act="dismiss-perm-prompt"]')?.click();
   await wait(()=>!body().querySelector('.scrim'));
   row().scrollIntoView({block:'center'});
   const unchanged=status();
   const swipe=(from,to)=>{ptr('pointerdown',from);ptr('pointermove',to);ptr('pointerup',to);};
   swipe(65,140);
   if(row().dataset.swipeOpen!=='contact'||status()!==unchanged)throw Error('Right swipe changed attendance or failed to reveal contacts');
   const contact=row().querySelector('.is-contact');
   if(contact.inert||contact.children.length!==3)throw Error('Three contact actions not exposed');
   const note=contact.querySelector('[data-act="preach-member-note-open"]');
   await wait(()=>{note.scrollIntoView({block:'center'});const r=note.getBoundingClientRect();return iframe.contentDocument.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===note;});
   note.click();
   await wait(()=>body().querySelector('#preach-call-note'));
   body().querySelector('[data-preach-member-panel] [data-act="close-scrim"]').click();
   body().querySelector('.bace-roster-strip').dispatchEvent(new iframe.contentWindow.PointerEvent('pointerdown',{bubbles:true,pointerId:9,isPrimary:true,pointerType:'touch'}));
   swipe(140,65);
   if(row().dataset.swipeOpen!=='attendance'||status()!==unchanged)throw Error('Left swipe marked without a tap');
   const present=row().querySelector('.is-attendance [data-status=Present]');
   await wait(()=>{present.scrollIntoView({block:'center'});const r=present.getBoundingClientRect();return iframe.contentDocument.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===present;});
   present.click();
   if(status()!=='Present')throw Error('Present button required more than one click');
   swipe(140,65);row().querySelector('.is-attendance [data-status=Absent]').click();
   if(status()!=='Absent')throw Error('Absent button required more than one click');
   swipe(140,65);row().querySelector('.is-attendance [data-status=Excused]').click();
   if(status()!=='Excused')throw Error('Excused button required more than one click');
   const w=iframe.contentWindow, original=w.fetch;let saved;
   w.fetch=(url,opt)=>{if(opt?.method==='PUT'&&String(url).includes('/api/attendance/preaching/')){saved=JSON.parse(opt.body);return Promise.resolve(new w.Response(JSON.stringify({success:true,session:{sessionId:'ms_demo',revision:2,marks:saved.marks}})));}return original(url,opt);};
   const save=body().querySelector('.bace-roster-save [data-act=preach-att-save]');if(!save||save.disabled)throw Error('Save attendance unavailable');save.click();
   await wait(()=>saved&&body().querySelector('[data-preach-swipe][data-d=person2]').dataset.preachStatus==='Absent');
   if(saved.marks.find(m=>m.devotee==='person1')?.status!=='Excused'||saved.marks.find(m=>m.devotee==='person2')?.status!=='Absent')throw Error('Save did not preserve Excused and fill untouched member');
   if(iframe.contentWindow.location.hash!=='#/batch/b1')throw Error('Attendance sent staff to a separate page');
   out.textContent='BACE_PREACH_UI_PASS';
 }catch(e){out.textContent='BACE_PREACH_UI_FAIL '+String(e)+' '+iframe.contentWindow.localBatchError+' '+body().innerText.slice(0,350);}
}
test('phone width: swipe reveals actions, one tap marks, and Save sends canonical statuses',async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bace-ui-'));
 const exe=process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
 try{
  const html=await new Promise((resolve,reject)=>cp.execFile(exe,['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--disable-extensions','--user-data-dir='+tmp,'--virtual-time-budget=25000','--dump-dom','http://127.0.0.1:'+server.address().port+'/test'],{windowsHide:true,timeout:44000},(e,stdout)=>e?reject(e):resolve(stdout)));
  const result=html.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||'No result';
  a.match(result,/^BACE_PREACH_UI_PASS$/,result);
 }finally{server.close();}
});
