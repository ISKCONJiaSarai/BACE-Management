const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(new URL('../public/index.html','file:///'+__filename.replace(/\\/g,'/')),'utf8');
const forms=html.slice(html.indexOf('    function openDeptForm'),html.indexOf('    function openGroupForm'));
const widget=html.slice(html.indexOf('    // Role assignments accept'),html.indexOf('    function fieldHTML'));
const collect=html.slice(html.indexOf('    function collect()'),html.indexOf('    /* picker (single or multi'));
const a={_id:'abc',id:'d7',name:'Anjali',status:'Active'}, b={_id:'def',id:'d8',name:'Anjali',status:'Active'}, c={_id:'old',id:'old-ui',name:'Removed'}, h={id:'hidden',name:'Anjali',status:'Active'};
const APP={}, events={};
const ctx=vm.createContext({APP, can:()=>true,dept:()=>({name:'Deity',head:'d7',incharge:'d8',budget:{allocated:0}}),
 batchToken:()=>1,directorySource:{token:1}, batch:()=>({name:'B',coordinator:'abc',facilitators:['old'],access:{manage:true,manageTeam:true}}),
 iso:()=>'',TODAY:null,FLD:(n,l,t,o)=>({n,l,t,...o}),currentDirectoryRows:()=>[a,b,h],isHiddenFromDirectory:d=>d===h,
 dv:id=>[a,b,c].find(v=>v._id===id||v.id===id),esc:str=>String(str),openForm:(title,fields)=>{APP.modal={kind:'form',fields:fields.filter(Boolean)}},
 document:{querySelectorAll:()=>[],addEventListener:(k,f)=>{events[k]=f}}});
vm.runInContext(widget+forms+collect,ctx);
vm.runInContext("openDeptForm('d')",ctx);
let f=APP.modal.fields.find(x=>x.n==='head');assert.equal(f.t,'rolesearch');
assert.match(vm.runInContext("roleField(APP.modal.fields.find(x=>x.n==='head'))",ctx),/Anjali/);
assert.equal(vm.runInContext("collect().head",ctx),'d7');
vm.runInContext("openBatchForm('b')",ctx);f=APP.modal.fields.find(x=>x.n==='facilitators');assert.equal(f.t,'rolesearch');
for(const key of ['coordinator','incharge','facilitators','volunteers'])vm.runInContext("roleField(APP.modal.fields.find(x=>x.n==='"+key+"'))",ctx);
let box;const nodes={
 '[data-role-query]':{value:'',matches:()=>true,closest:()=>box,focus(){},setAttribute(){}},
 '[data-role-options]':{}, '[data-role-feedback]':{}, '[data-role-chips]':{}
};
box={dataset:{roleField:'facilitators'},querySelector:s=>nodes[s]};
const input=nodes['[data-role-query]'], opt=nodes['[data-role-options]'];
events.input({target:input});assert.equal(opt.hidden,true);
input.value='nonsense';events.input({target:input});assert.equal(opt.hidden,true);
input.value='anj';events.input({target:input});assert.equal(opt.hidden,false);
assert.match(opt.innerHTML,/abc/);assert.match(opt.innerHTML,/def/);assert.doesNotMatch(opt.innerHTML,/hidden/);
assert.equal(JSON.stringify(vm.runInContext('collect().facilitators',ctx)),'["old"]');
const click=(key,value,pick)=>{const button={dataset:{[key]:value},closest:()=>box,hasAttribute:()=>pick};events.click({target:{closest:()=>button}})};
click('rolePick','def',true);assert.equal(JSON.stringify(vm.runInContext('collect().facilitators',ctx)),'["old","def"]');
click('roleRemove','old',false);assert.equal(JSON.stringify(vm.runInContext('collect().facilitators',ctx)),'["def"]');
assert.equal(vm.runInContext('collect().coordinator',ctx),'abc');
console.log('PASS: Edit department and Edit batch render verified role search, preserve assignments, and submit selected IDs only.');
