const a=require('node:assert/strict'), {test}=require('node:test'), express=require('express');
const Module=require('node:module'), original=Module._load;
const rows=new Map(), users=new Map();
function q(value){return {select(){return this},populate(){return Promise.resolve(value)},lean(){return Promise.resolve(value)}};}
const identity={sub:'fixture-google',email:'test@example.invalid',email_verified:true};
users.set('fixture-id',{_id:'fixture-id',googleId:identity.sub,email:identity.email,active:true,approvalStatus:'approved',profileCompleted:true,role:'devotee',devotee:{_id:'fixture-person',customId:'p1',name:'Fixture',status:'Active'}});
function match(f,d){return d&&Object.entries(f).every(([k,v])=>v&&v.$gt?d[k]>v.$gt:d[k]===v);}
const model={
 async create(d){if(rows.has(d._id))throw Object.assign(Error(),{code:11000});rows.set(d._id,{consumed:false,...d});},
 findOne(f){const d=rows.get(f._id);return q(match(f,d)?d:null);},
 findOneAndUpdate(f,op){const d=rows.get(f._id);if(!match(f,d))return q(null);Object.assign(d,op.$set);return q(d);},
 async deleteOne(f){if(match(f,rows.get(f._id)))rows.delete(f._id);}
};
class Schema {}
Schema.Types={ObjectId:Symbol()};
Module._load=function(name,owner,...rest){
 if(owner?.filename?.endsWith('androidRoutes.js')){
   if(name==='mongoose')return {models:{AndroidCompanionAuth:model},Schema};
   if(name==='../models/User')return {findOne:f=>q([...users.values()].find(u=>u.googleId===f.googleId)),findById:k=>q(users.get(k))};
   if(name==='google-auth-library')return {OAuth2Client:class{async verifyIdToken({idToken,audience}){
     if(audience!=='fixture-id.apps.googleusercontent.com')throw Error();
     return {getPayload:()=>({...identity,nonce:idToken})};
   }}};
 }
 return original.call(this,name,owner,...rest);
};
const helper=require('../routes/androidRoutes');
Module._load=original;
const {randomBytes}=require('node:crypto');
const random=()=>randomBytes(32).toString('base64url');
const origin='https://bace.iskconjiasarai.com';
process.env.JWT_SECRET='fixture-secret';
process.env.GOOGLE_CLIENT_ID='fixture-id.apps.googleusercontent.com';
const app=express();
app.use(express.json(),express.urlencoded({extended:false}));
app.use('/api/android',helper.router);
app.use('/api',(req,res,next)=>helper.requested(req)?helper.gate(req,res,next):res.sendStatus(401));
app.get('/api/programmes',(req,res)=>res.json({id:req.user._id}));
test('Android approved account linking, redirect, single use, origin, revocation, scoped reads and logout',async()=>{
 const server=app.listen(0,'127.0.0.1');
 try{
 await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:'+server.address().port;
 const request=(path,init={})=>fetch(base+'/api'+path,{redirect:'manual',...init});
 const post=(path,data,headers={})=>request(path,{method:'POST',body:JSON.stringify(data),headers:{Origin:origin,'Content-Type':'application/json',...headers}});
 const verifier=random(),state=random();
 const begin=await (await request('/android/begin?'+new URLSearchParams({challenge:helper.hash(verifier),state}))).json();
 a.equal((await post('/android/authorize',{ticket:begin.ticket,credential:random()})).status,401);
 a.equal((await post('/android/authorize',{ticket:begin.ticket,credential:begin.nonce},{Origin:'https://not-bace.example'})).status,400);
 const u=users.get('fixture-id');u.approvalStatus='pending_approval';
 a.equal((await post('/android/authorize',{ticket:begin.ticket,credential:begin.nonce})).status,403);
 u.approvalStatus='approved';
 const link=await (await post('/android/authorize',{ticket:begin.ticket,credential:begin.nonce})).json();
 a.equal(link.state,state);
 a.equal((await post('/android/authorize',{ticket:begin.ticket,credential:begin.nonce})).status,409);
 a.equal((await post('/android/redeem',{code:link.code,verifier:random()})).status,401);
 const good=await request('/android/redeem',{method:'POST',body:new URLSearchParams({code:link.code,verifier})});
 a.equal(good.status,303);a.equal(good.headers.get('location'),'/?baceCompanion=1&native=1');
 const cookie=good.headers.get('set-cookie');
 a.match(cookie,/__Host-bace-companion=/);a.match(cookie,/HttpOnly/);a.match(cookie,/Secure/);a.match(cookie,/SameSite=Strict/i);a.match(cookie,/Path=\//);
 const headers={Cookie:cookie.split(';')[0]};
 a.equal((await post('/android/redeem',{code:link.code,verifier})).status,401);
 a.equal((await request('/android/session')).status,401);
 a.equal((await request('/android/session',{headers:{...headers,'Sec-Fetch-Site':'cross-site'}})).status,403);
 const me=await (await request('/android/session',{headers})).json();
 a.equal(me.user.name,'Fixture');a.equal(me.user.role,'devotee');a.equal(me.user.devotee,'p1');
 a.equal((await request('/programmes',{headers})).status,200);
 a.equal((await request('/programmes',{headers:{Authorization:'Bearer native-bace-companion'}})).status,401);
 for(const path of ['/auth/users','/auth/me','/devotees/any','/attendance/morning','/programmes?admin=1','/programmes/changes']){
  a.equal((await request(path,{headers})).status,403,path);
 }
 a.equal((await post('/programmes/changes',{changes:[]},headers)).status,403);
 u.active=false;
 a.equal((await request('/programmes',{headers})).status,401);
 u.active=true;
 a.equal((await post('/android/logout',{},headers)).status,204);
 a.equal((await request('/android/session',{headers})).status,401);
 }finally{server.close();}
});
