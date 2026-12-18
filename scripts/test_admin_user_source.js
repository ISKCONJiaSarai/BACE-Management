const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),{test}=require('node:test');
const source=fs.readFileSync('public/index.html','utf8');
const loader=source.slice(source.indexOf('    async function loadUsersFromServer()'),source.indexOf('    const baceRoute='));
test('live Admin Users does not append a local starter row for Surya',async()=>{
 const DB={users:[{id:'u1',devotee:'d1',name:'Surya Narayana Das'},{id:'u_c1',devotee:'d_c1'}]};
 const data=[{id:'live-surya',devotee:'live-profile',devoteeName:'Surya Narayana Das',role:'area_leader'},{id:'live-director',devotee:'live-director-profile',role:'co_director'}];
 const context={DB,console,localStorage:{getItem:()=> 'sample'},isBaceAdminEmail:()=>false,fetch:async()=>({ok:true,json:async()=>({success:true,data})}),baceRoute:()=> '#/admin',queueBaceDataRender(){}};
 await vm.runInNewContext(loader+'\nloadUsersFromServer()',context);
 assert.equal(DB.users.length,2);
 assert.equal(DB.users[0].id,'live-surya');
 assert.equal(DB.users[0].devoteeName,'Surya Narayana Das');
 assert.equal(DB.users[1].id,'live-director');
});
