const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const jwt=require('jsonwebtoken');
const helper=require('../middleware/emailLogin');
const User=require('../models/User');
process.env.JWT_SECRET='fixture-only-email-auth-key';
const source=fs.readFileSync('routes/authRoutes.js','utf8');
const frontend=fs.readFileSync('public/index.html','utf8');
const id='a'.repeat(24),email='fixture@example.invalid',password='Unique-fixture-Password';
const canonical={_id:'b'.repeat(24),customId:'real-profile',email,status:'Active',name:'Devotee'};
function account(overrides={}){
 const u={_id:id,email,username:'fixture',emailRegistration:true,role:'devotee',active:true,profileCompleted:false,approvalStatus:'pending_profile',...overrides};
 u.toObject=()=>({...u});return u;
}
const approved=()=>account({emailApprovedAt:new Date(),approvalStatus:'approved',profileCompleted:true,devotee:canonical});
test('password is salted, hashed, hidden, and never equals the original',async()=>{
 const h=await helper.hashPassword(password),h2=await helper.hashPassword(password);
 assert.notEqual(h,h2);assert(!h.includes(password));assert(await helper.verifyPassword(password,h));assert(!await helper.verifyPassword('wrong-password',h));assert(!await helper.verifyPassword(password,'legacy'));
 const u=new User({email,username:'fixture',emailRegistration:true,bacePasswordHash:h,password:'old'});
 assert(!u.validateSync());assert(!Object.hasOwn(u.toJSON(),'bacePasswordHash'));assert(!Object.hasOwn(u.toJSON(),'password'));
 assert.equal(User.schema.path('bacePasswordHash').options.select,false);
});
test('approved email account must be explicitly approved and linked to its active canonical record',()=>{
 assert(helper.approvedEmailUser(approved()));
 for(const row of [account({approvalStatus:'approved',profileCompleted:true,devotee:canonical}),{...approved(),active:false},{...approved(),devotee:{...canonical,status:'Inactive'}},{...approved(),devotee:{...canonical,email:'other@example.invalid'}},{...approved(),role:'admin'},{...approved(),roles:['area_leader']},{...approved(),devotee:{...canonical,appointment:'Facilitator, Area Leader'}}])assert(!helper.approvedEmailUser(row));
 assert(helper.reservedEmail('surya.kiranjune2+something@gmail.com'));
 assert(helper.reservedEmail('terkadamba.js@googlemail.com'));
});
test('register creates a pending account without linking an existing devotee; bad password and duplicate account fail',async()=>{
 let current=null,handler,writes=0,rate=true;
 const sb={...helper,rateAllowed:async()=>rate,crypto:require('node:crypto'),jwt,process,console,
  router:{post(...a){handler=a.at(-1)}},
  User:{findOne(){return{select(){return this},populate:async()=>current}},create:async d=>{writes++;current=account(d);return current},updateOne:async()=>{}}
 };
 vm.runInNewContext(source.slice(source.indexOf('function emailSession('),source.indexOf('const tourAccount')),sb);
 async function req(body){const o={status:200};await handler({body,headers:{}},{status(n){o.status=n;return this},sendStatus(n){o.status=n;return this},json(data){o.data=data;return this}});return o;}
 const a=await req({email,password,mode:'register'});assert.equal(a.status,200);assert.equal(a.data.user.approvalStatus,'pending_profile');assert.equal(a.data.user.devotee,null);assert.equal(writes,1);assert(!JSON.stringify(a.data).includes(current.bacePasswordHash));
 assert.equal(jwt.verify(a.data.token,process.env.JWT_SECRET).signInMethod,'email');
 assert.equal((await req({email,password,mode:'register'})).status,409);
 assert.equal((await req({email,password:'not-right-password',mode:'login'})).status,401);
 assert.equal((await req({email,password,mode:'login'})).data.user.approvalStatus,'pending_profile');
 current.emailApprovedAt=new Date();current.approvalStatus='approved';current.profileCompleted=true;current.devotee=canonical;
 assert.equal((await req({email,password,mode:'login'})).data.user.devotee,'real-profile');
 rate=false;assert.equal((await req({email,password,mode:'login'})).status,429);
});
test('pending email session cannot pass protected API middleware even with matching email or forged approval status',async()=>{
 const middleware=fs.readFileSync('middleware/auth.js','utf8');let user=account({approvalStatus:'approved',profileCompleted:true,devotee:{...canonical,customId:'d_email_'+id,status:'Pending Approval'}});
 const c={...helper,process,jwt,User:{findById:()=>({populate:async()=>user})},getDirector:()=>null,DIRECTOR_ROLES:[]};
 vm.createContext(c);vm.runInContext(middleware.slice(middleware.indexOf('const protect ='),middleware.indexOf('const isBaceAdminEmail'))+'\nthis.protect=protect;',c);
 const token=jwt.sign({id,signInMethod:'email'},process.env.JWT_SECRET);
 async function call(baseUrl,path,method='GET'){const out={next:false,status:200};const req={baseUrl,path,method,headers:{authorization:'Bearer '+token}};await c.protect(req,{sendStatus(n){out.status=n},status(n){out.status=n;return this},json(){}},()=>{out.next=true});return {out,req};}
 assert.equal((await call('/api/devotees','/')).out.status,403);
 const pending=await call('/api/auth','/me');assert(pending.out.next);assert.equal(pending.req.user.approvalStatus,'pending_approval');
 user=approved();assert((await call('/api/devotees','/')).out.next);
 user={...approved(),devotee:{...canonical,status:'Inactive'}};assert.equal((await call('/api/auth','/me')).out.status,403);
});
test('client preserves Google sign-in, uses two-step email entry and server-only approval',()=>{
 assert.match(frontend,/id="googleBtn"/);assert.match(frontend,/Continue with email/);assert.match(frontend,/data-email-next/);assert.match(frontend,/Create account &amp; request approval/);
 assert.match(frontend,/APP\.user\.signInMethod==='email' && APP\.user\.approvalStatus!=='approved'/);
 assert.match(source,/const applicationId='d_email_'\+String\(user\._id\)/);
 assert.match(source,/if\(user\.emailRegistration\)user\.emailApprovedAt=new Date/);
 assert.match(source,/An existing profile has this email\. Link the correct record before approval/);
 assert.match(source,/if\s*\(pendingDoc && !user\?\.emailRegistration\)/);
});
test('global data gate rejects anonymous and pending requests, allows existing approved accounts and reminder cron',async()=>{
 const server=fs.readFileSync('server.js','utf8');let gate;
 const context={process,require:()=>({protect:(req,res,next)=>req.user?next():res.sendStatus(401)}),app:{use(...a){gate=a.at(-1)}}};
 vm.runInNewContext(server.slice(server.indexOf('// Operational data is only available'),server.indexOf("app.use('/api/auth',")),context);
 const run=(path,user,method='GET')=>{const o={result:200,next:false};gate({path,user,method},{sendStatus(n){o.result=n}},()=>o.next=true);return o;};
 assert.equal(run('/devotees').result,401);
 assert.equal(run('/expenses',account()).result,403);
 assert(run('/departments',approved()).next);
 assert(run('/departments',{approvalStatus:'approved',profileCompleted:true,role:'admin'}).next);
 assert(run('/auth/email',null,'POST').next);
 assert(run('/notifications/reminder-cron').next);
 assert.equal(run('/auth/users',account()).result,403);
});
