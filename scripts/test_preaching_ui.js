
const fs=require('fs'),path=require('path'),http=require('http'),os=require('os'),cp=require('child_process');
const {test}=require('node:test'),a=require('node:assert/strict');
const root=path.resolve('.');
const day=new Date().toISOString().slice(0,10);
const sessions=[{sessionId:'ms_demo',revision:1,date:day,marks:[{devotee:'person1',status:'Present'}]}];
const b=(id,name,level,allowed,status='Active')=>({_id:'mongo_'+id,customId:id,name,level,status,day:'Thursday',access:{view:allowed,edit:allowed,report:allowed,configure:allowed,manage:allowed},revision:0});
const members=[{id:'person1',name:'Example Student',membershipPeriods:[{from:day.slice(0,7)+'-01'}]}];
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname.startsWith('/api/')){
   res.setHeader('Content-Type','application/json');
   const role=req.headers.authorization?.split(' ').at(-1), boss=role==='admin';
   const paths={
    '/api/auth/me':{user:{id:role,email:role+'@example.invalid',name:'Preview',role:boss?'admin':'devotee',approvalStatus:'approved',profileCompleted:true}},
    '/api/batches':{batches:[b('b1','Gita for Life',1,boss),b('b5','Arjun Sabha',2,false),b('b7','Narad Sabha',3,false),b('b8','Gaurvani Sabha',4,false),...(boss?[b('b2','Sreshtha',1,true,'Inactive')]:[])],inactiveLevels:[1]},
    '/api/programmes':{entries:boss?[{id:'ms_demo',revision:1,assignments:[],record:{kind:'activity',id:'ms_demo',batch:'b1',date:day,name:'Gita session',type:'Class',status:'Completed'}},{id:'ms_saved_existing',revision:1,assignments:[],record:{kind:'activity',id:'ms_saved_existing',batch:'mongo_b1',date:day.slice(0,7)+'-01',name:'Existing scheduled class',type:'Class',status:'Scheduled'}}]:[]},
    '/api/attendance/preaching/b1':{members,sessions}
   };
   return res.end(JSON.stringify({success:true,...paths[url.pathname]}));
 }
 if(url.pathname==='/test'){res.setHeader('content-type','text/html');return res.end('<iframe id="v" src="/"></iframe><pre id="result"></pre><script>'+run.toString()+';run();</script>');}
 const f=url.pathname==='/'?'index.html':url.pathname.slice(1); const file=path.join(root,'public',f);
 if(!file.startsWith(path.join(root,'public')+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.html')?'text/html':'application/octet-stream');
 let data=fs.readFileSync(file);
 if(f==='index.html'){
  const init='<script>window.AbortSignal.timeout=()=>new AbortController().signal;document.startViewTransition=undefined;localStorage.setItem("bace_token",new URLSearchParams(location.search).get("staff")||"guest");localStorage.setItem("bace_user",JSON.stringify({id:"test",email:"test@example.invalid",name:"Preview",role:"devotee",approvalStatus:"approved",profileCompleted:true}));</script>';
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
   open('/?staff=guest#/preaching');
   await wait(()=>body().innerText.includes('Gita for Life'));
   if(body().querySelector('a[href="#/batch/b1"]'))throw Error('Guest batch links');
   if(body().innerText.includes('Reports Hub'))throw Error('Guest report entry');
   open('/?staff=guest#/batch/b1');
   await wait(()=>body().innerText.includes('Batch unavailable'));
   open('/?staff=admin#/preaching');
   await wait(()=>body().querySelector('a[href="#/preaching-reports"].preach-hub-link'));
   body().querySelector('a[href="#/preaching-reports"].preach-hub-link').click();
   await wait(()=>body().querySelector('[data-act="new-preach-open"]'));
   body().querySelector('[data-act="new-preach-open"]').click();
   await wait(()=>body().innerText.includes('Example Student'));
   body().querySelector('[data-act="new-preach-pdf"]').click();
   await wait(()=>body().querySelector('#bace-report-preview [data-report-print]:not([disabled])'));
   body().querySelector('#bace-report-preview [data-report-close]').click();
   if(body().querySelector('#bace-report-preview'))throw Error('Close preview');
   iframe.contentWindow.go('#/batch-attendance');
   await wait(()=>body().querySelector('.preach-att-controls button'));
   if(!Array.from(body().querySelector('select[data-act="att-class"]').options).some(o=>o.text.includes('Existing scheduled class')))throw Error('Saved class missing when stored by database ID');
   const r=body().querySelector('.preach-att-controls button').getBoundingClientRect();
   if(r.width<44||r.height<44)throw Error('Attendance target smaller than 44: '+r.width+' × '+r.height+' / '+iframe.contentWindow.getComputedStyle(body().querySelector('.preach-att-controls button')).cssText);
   if(body().scrollWidth>body().clientWidth+2)throw Error('Attendance overflow');
   if(!body().querySelector('.preach-att-controls button').getAttribute('aria-label'))throw Error('Attendance button needs a label');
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
