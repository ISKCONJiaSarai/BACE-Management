const fs=require('node:fs'),vm=require('node:vm'),a=require('node:assert/strict');
const h=fs.readFileSync('public/index.html','utf8');
const src=h.slice(h.indexOf('    let departmentSyncState'),h.indexOf('    function devoteeDisplayName'));
let payload,online=true,lastWrite,writeFail=false;
const base={APP:{route:'#/mgmt',user:{},modal:null},DB:{departments:[{id:'old-local',status:'Active'}]},AbortController,clearTimeout,setTimeout,Date,DEPT_SEED:[],render(){},queueBaceDataRender(){},toast(){},localStorage:{getItem:()=>null},fetch:async(url,o)=>{
 if(o.method){lastWrite={url,method:o.method,fields:JSON.parse(o.body||'null')};return{ok:!writeFail,json:async()=>({success:true,deleted:true})}}
 a.equal(o.cache,'no-store');return{ok:online,json:async()=>payload};
}};
vm.createContext(base);
vm.runInContext(src+'\nthis.get=loadDepartmentsFromBackend;this.visible=managementDepartments;this.notice=departmentSyncNotice;this.put=saveDepartments;',base);
(async()=>{
 a.equal(base.visible().length,0);
 payload={success:true,count:2,departments:[{customId:'a',name:'A',status:'Inactive'},{customId:'b',name:'B',status:'Active'}]};
 a.equal(await base.get(true),true);a.equal(base.DB.departments.map(d=>d.id).join(','),'a,b');a.equal(base.visible().find(d=>d.id==='a').status,'Inactive');
 payload={success:true,count:4,departments:[
  {customId:'dp4',name:'Kitchen Department',status:'Inactive',category:'Prasadam'},
  {customId:'dp6',name:'Kitchen Department',status:'Active',category:'Prasadam'},
  {customId:'dp9',name:'Birthday & Festival',status:'Inactive',category:'Community'},
  {customId:'dp11',name:'Birthday & Festival',status:'Active',category:'Community'}
 ]};
 a.equal(await base.get(true),true);
 a.equal(base.DB.departments.length,4);
 a.equal(base.visible().map(d=>d.id + ':' + d.status).join(','),'dp4:Inactive,dp9:Inactive');
 payload.departments[1].name='Independent Kitchen Team';
 a.equal(await base.get(true),true);
 a.equal(base.visible().length,3);
 online=false;a.equal(await base.get(true),false);a.equal(base.visible().length,3);a.equal(base.notice(),"");
 online=true;payload={success:true,count:1,departments:[]};a.equal(await base.get(true),false);
 payload={success:true,count:0,departments:[]};a.equal(await base.get(true),true);a.equal(base.DB.departments.length,0);
 payload={success:true,count:1,departments:[{customId:'a',name:'A',status:'Archived'}]};
 a.equal(await base.put({id:'a'},{fields:{status:'Archived'}}),true);a.deepEqual(lastWrite,{url:'/api/departments/a',method:'PUT',fields:{status:'Archived'}});
 writeFail=true;a.equal(await base.put({id:'a'},{fields:{status:'Active'}}),false);a.equal(base.DB.departments[0].status,'Archived');
 console.log('PASS: canonical departments, stale cache rejected, archive preserved, failed save not shown as successful.');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});