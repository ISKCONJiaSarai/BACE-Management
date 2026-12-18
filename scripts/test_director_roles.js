const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test');
const {DIRECTORS,getDirector,includesDirectorRole}=require('../config/directorRoles');
const {syncDirectorRoles}=require('./syncDirectorRoles');
test('exact verified Gmail identities and titles; alternate domains and suffixes never match',()=>{
 assert.equal(getDirector(DIRECTORS[0].email).role,'co_director');
 assert.equal(getDirector(DIRECTORS[1].email.replace('.shukla','shukla').toUpperCase()).role,'assistant_director');
 assert.equal(getDirector(DIRECTORS[0].email+'.other'),null);
 assert.equal(getDirector(DIRECTORS[1].email.replace('gmail.com','example.com')),null);
 assert(includesDirectorRole({appointments:['Assistant Director']}));
 assert(includesDirectorRole({role:'co_director'}));
});
test('database migration only updates the two matching records; is repeatable and preserves fields',async()=>{
 const accounts=DIRECTORS.map((d,i)=>({_id:i+1,devotee:i+3,email:d.email,role:'counsellor',roles:['counsellor','facilitator']}));
 const profiles=accounts.map((a,i)=>({_id:a.devotee,email:a.email,appointment:'Counsellor',appointments:['Counsellor','Facilitator'],roles:['counsellor','facilitator'],batch:'b'+i}));
 let writes=0;
 const User={findOne:async q=>accounts.find(a=>q.email.test(a.email)),updateOne:async(q,v)=>{writes++;Object.assign(accounts.find(a=>a._id===q._id),v.$set)}};
 const Devotee={findOne:async q=>profiles.find(d=>q._id===d._id || q.email?.test(d.email)),updateOne:async(q,v)=>{writes++;Object.assign(profiles.find(d=>d._id===q._id),v.$set)}};
 await syncDirectorRoles(User,Devotee);
 assert.deepEqual(accounts.map(a=>a.role),['co_director','assistant_director']);
 assert.deepEqual(profiles.map(d=>d.appointment),['Co-director','Assistant Director']);
 assert.deepEqual(profiles[0].appointments,['Co-director','Facilitator']);
 assert.deepEqual(profiles.map(d=>d.batch),['b0','b1']);
 await syncDirectorRoles(User,Devotee);
 assert.equal(writes,4);
});
test('inline scripts compile, role priority and org order agree, both show admin tour',()=>{
 const html=fs.readFileSync('public/index.html','utf8');
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) if(!/src=|application\/|type=["']module/i.test(m[1]))new vm.Script(m[2]);
 assert.match(html,/const DIRECTOR_ROLES = \['co_director', 'assistant_director'\]/);
 assert.match(html,/node\(c1, ROLES.co_director.name[\s\S]*?node\(c2, ROLES.assistant_director.name/);
 const {buildSteps}=require('../public/bace-demo');
 for(const role of ['co_director','assistant_director']) assert(buildSteps({role,administration:true}).some(x=>x.title==='Administration'));
});

test('both verified director sessions gain admin access and unrelated accounts do not',async()=>{
 const source=fs.readFileSync('middleware/auth.js','utf8');
 let user;
 const m={exports:{}};
 vm.runInNewContext(source,{module:m,process:{env:{}},require:id=>id==='jsonwebtoken'?{verify:()=>({id:'x'})}:id.endsWith('/User')?{findById:()=>({populate:async()=>user})}:require('../config/directorRoles')});
 const {protect,requireAdminOrAreaLeader}=m.exports;
 for(const [email,expected] of [...DIRECTORS.map(d=>[d.email,d.role]),['random@example.com','devotee']]){
   user={email,role:expected==='devotee'?'co_director':'counsellor',googleId:'g',approvalStatus:'approved'};
   const req={headers:{authorization:'Bearer sample'}};
   let status=200;
   const res={status(n){status=n;return this},json(){}};
   let next=false;
   await protect(req,res,()=>requireAdminOrAreaLeader(req,res,()=>{next=true;}));
   assert.equal(req.user.role,expected);
   assert.equal(next,expected!=='devotee');
   assert.equal(status,next?200:403);
 }
});
