const assert=require('node:assert/strict'),Module=require('node:module'),express=require('express'),original=Module._load;
const docs=new Map(),progress=new Map();
const query=(fn)=>({sort(){return this},select(){return this},lean:async()=>fn()});
class Schema { index(){} };Schema.Types={Mixed:Object,ObjectId:String};
const SOP={
  find:f=>query(()=>[...docs.values()].filter(d=>!f['record.status']||d.record.status===f['record.status'])),
  findOne:f=>query(()=>{const d=docs.get(f.recordId);return d&&d.revision===f.revision&&d.record.status===f['record.status']?d:null;}),
  create:async d=>{if(docs.has(d.recordId))throw Object.assign(Error('duplicate'),{code:11000});docs.set(d.recordId,d);return d},
  findOneAndUpdate:(f,u)=>query(()=>{let d=docs.get(f.recordId);if(!d||d.revision!==f.revision)return null; d={...d,record:u.$set.record,revision:d.revision+u.$inc.revision};docs.set(f.recordId,d);return d;})
};
const Progress={find:f=>query(()=>[...progress.values()].filter(x=>x.owner===f.owner&&x.done===f.done)),updateOne:async(f,u)=>{progress.set([f.owner,f.sop,f.revision,f.index].join(':'),{...f,...u.$set})}};
const users={alice:{_id:'alice',role:'area_leader',approvalStatus:'approved'},bob:{_id:'bob',role:'devotee',approvalStatus:'approved'},waiting:{_id:'wait',role:'admin',approvalStatus:'pending_approval'}};
Module._load=function(id, parent,...rest){if(parent?.filename?.endsWith('sopRoutes.js')){if(id==='mongoose')return{Schema,models:{SharedSop:SOP,SharedSopProgress:Progress}};if(id==='../middleware/auth')return{protect:(req,res,next)=>{req.user=users[req.headers.authorization?.split(' ')[1]];return req.user?next():res.status(401).json({success:false})},isBaceAdminEmail:()=>false,isSuryaEmail:()=>false,isCounsellorEmail:()=>false};}return original.call(this,id,parent,...rest)};
const app=express();app.use(express.json());app.use('/api/sops',require('../routes/sopRoutes'));Module._load=original;
const record={name:'Shared morning checklist',dept:'Morning Program',status:'Active',checklist:[{t:'Review schedule',done:true}]};
const server=app.listen(0,'127.0.0.1',async()=>{
  try{
    const origin='http://127.0.0.1:'+server.address().port;
    async function req(path,who,body){const r=await fetch(origin+'/api/sops'+path,{method:body?'PUT':'GET',headers:{...(who?{Authorization:'Bearer '+who}:{}),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return {s:r.status,d:await r.json()}}
    process.env.JWT_SECRET='unit-test-configured';
    assert.equal((await req('',null)).s,401);
    assert.equal((await req('','waiting')).s,403);
    assert.equal((await req('/abc','bob',{revision:0,record})).s,403);
    assert.equal((await req('/abc','alice',{revision:0,record})).s,201);
    assert.equal((await req('/abc','alice',{revision:0,record})).s,409);
    assert.equal((await req('','bob')).d.sops[0].checklist[0].done,false);
    assert.equal((await req('/abc/checklist/0','bob',{revision:1,done:true})).s,200);
    assert.equal((await req('','bob')).d.sops[0].checklist[0].done,true);
    assert.equal((await req('','alice')).d.sops[0].checklist[0].done,false);
    assert.equal((await req('/abc','alice',{revision:1,record:{...record,name:'Revised SOP'}})).s,200);
    assert.equal((await req('/abc','alice',{revision:1,record})).s,409);
    assert.equal((await req('/abc','alice',{revision:2,record:{...record,status:'Archived'}})).s,200);
    assert.equal((await req('','bob')).d.sops.length,0);
    assert.equal((await req('','alice')).d.sops.length,1);
    console.log('PASS: authentication, role checks, shared SOP read and write, stale edit rejection, per-user checklist and archival visibility.');
  }catch(e){console.error(e.stack);process.exitCode=1;}finally{server.close();server.closeAllConnections();}
});