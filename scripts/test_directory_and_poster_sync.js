const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const h=fs.readFileSync('public/index.html','utf8');
function part(a,b){const i=h.indexOf(a),j=h.indexOf(b,i+1);assert(i>=0&&j>i);return h.slice(i,j);}
const share=part('    function withPosterCaption', '    function openShareRosterModal');
const sync=part('    let lastDevoteesSync', '    async function ') + part('    async function syncDevoteesFromServer', '    function ');
const dir=part('    let lastDevoteesSync', '    function') + part('    function currentDirectoryRows', '    function devoteeSyncNotice');
const syncStart=h.indexOf('    async function syncDevoteesFromServer');
const syncEnd=h.indexOf('\n    }',syncStart)+6;
let token='a',sent,seenCaption=[],photo;
const context={APP:{user:{},route:'#/devotees'},DB:{devotees:[{id:'local-only',name:'Stale profile'}],batches:[]},
 localStorage:{getItem:k=>k==='bace_token'?token:null},Date,AbortController,setTimeout,clearTimeout,
 normalizeDevotee:d=>d,isBaceAdminEmail:()=>false,isSuryaEmail:()=>false,isCounsellorEmail:()=>false,batch:()=>null,dept:()=>null,group:()=>null,
 fetch:async()=>({ok:true,json:async()=>({success:true,count:2,data:[{_id:'server_1',name:'Shared Name'},{_id:'server_2',name:'Shared Name'}]})}),
 render(){},toast(){},navigator:{canShare:()=>true,share:async p=>{sent=p;}},
 document:{createElement:()=>photo={getContext:()=>({fillRect(){},fillText:s=>seenCaption.push(s),drawImage(){}}),toBlob:cb=>cb(new Blob(['fixture']))}},
 File,Blob};
vm.createContext(context);
vm.runInContext(dir+h.slice(syncStart,syncEnd)+share+'\nObject.assign(this,{currentDirectoryRows,syncDevoteesFromServer,shareCanvasPhotoToWhatsApp});',context);
(async()=>{
 assert.equal(context.currentDirectoryRows().length,0);
 await context.syncDevoteesFromServer(true);
 assert.equal(context.currentDirectoryRows().length,2);
 assert(!context.currentDirectoryRows().some(d=>d.id==='local-only'));
 token='b';assert.equal(context.currentDirectoryRows().length,0);
 await context.shareCanvasPhotoToWhatsApp({width:800,height:1000,toBlob:cb=>cb(new Blob(['original PNG']))},'chart.png','*Deity Schedule*\nTomorrow');
 assert.deepEqual(seenCaption,[]);
 assert.equal(photo,undefined);
 assert.equal(Object.keys(sent).join(','),'files');
 assert.equal(sent.files[0].name,'chart.png');
 assert.equal(await sent.files[0].text(),'original PNG');
 const importCode=part("case 'confirm-morning-import'","case 'open-batch-facilitators'");
 assert(!importCode.includes("fetch('/api/devotees'"));
 assert(!importCode.includes('DB.devotees.push'));
 assert(h.includes('.sd-cr-name, .sd-cr-dev'));
 console.log('PASS: directory excludes cache and separates distinct server IDs; share sends one unchanged PNG, and log import adds no profiles.');
})().catch(e=>{console.error(e);process.exitCode=1;});