const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
const mongoose = require('mongoose');
const { getDirector } = require('../config/directorRoles');
const normalizeEmail = v => typeof v === 'string' ? v.trim().toLowerCase() : '';
const validEmail = v => v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const validPassword = v => typeof v === 'string' && v.length >= 10 && Buffer.byteLength(v) <= 256;
const reservedEmail = email => {
  const v = normalizeEmail(email);
  const [local, domain] = v.split('@');
  return !!getDirector(v) || (['gmail.com','googlemail.com'].includes(domain) && ['terkadambajs','suryakiranjune2','anurag0krishna','shubhamshukla6606'].includes(local.replace(/\./g,'').split('+')[0])) ||
    (process.env.ADMIN_EMAILS || '').split(',').map(normalizeEmail).includes(v);
};
const protectedRole = role => ['admin','area_leader','counsellor','co_director','assistant_director'].includes(role);
const passwordOptions = { N:32768,r:8,p:1,maxmem:64*1024*1024 };
async function hashPassword(password){
  const salt=crypto.randomBytes(16).toString('hex');
  const key=await scrypt(password,salt,64,passwordOptions);
  return 'scrypt-v1:'+salt+':'+key.toString('hex');
}
async function verifyPassword(password,hash){
  const match=/^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(hash||'');
  const salt=match?match[1]:'00000000000000000000000000000000';
  const expected=Buffer.from(match?match[2]:'0'.repeat(128),'hex');
  const key=await scrypt(password,salt,64,passwordOptions);
  return !!match && crypto.timingSafeEqual(key,expected);
}
const schema=new mongoose.Schema({_id:String,count:Number,expiresAt:{type:Date,expires:0}},{versionKey:false});
const Attempt=mongoose.models.EmailAuthAttempt||mongoose.model('EmailAuthAttempt',schema);
async function consume(key,max){
  const bucket=Math.floor(Date.now()/900000);
  const id=crypto.createHash('sha256').update(key+':'+bucket).digest('hex');
  const update={$inc:{count:1},$setOnInsert:{expiresAt:new Date((bucket+2)*900000)}};
  let entry;
  try{entry=await Attempt.findOneAndUpdate({_id:id},update,{upsert:true,new:true});}
  catch(e){if(e.code!==11000)throw e;entry=await Attempt.findOneAndUpdate({_id:id},{$inc:{count:1}},{new:true});}
  return !!entry&&entry.count<=max;
}
async function rateAllowed(req,email){
  // Vercel supplies the client address; the per-email limit is independent of IP.
  const ip=String(req.headers['x-vercel-forwarded-for']||req.ip||'unknown').slice(0,128);
  if(!await consume('ip:'+ip,40))return false;
  return consume('email:'+email,10);
}
function approvedEmailUser(user){
  const d=user?.devotee;
  return !!(user?.emailRegistration && user.emailApprovedAt && user.active!==false &&
    user.approvalStatus==='approved' && user.profileCompleted===true && d?._id &&
    !['Inactive','Pending Approval'].includes(d.status) &&
    normalizeEmail(d.email)===normalizeEmail(user.email) && !reservedEmail(user.email) &&
    !protectedRole(user.role) && !protectedRole(d.role) && !/surya narayana das|ashray krishna|sarojmukha madhav/i.test(d.name||'') &&
    !/area leader|co[- ]director|assistant director|counsellor|administrator/i.test(String(d.appointment||'')) &&
    !(user.roles||[]).some(protectedRole) && !(d.roles||[]).some(protectedRole));
}
module.exports={normalizeEmail,validEmail,validPassword,reservedEmail,protectedRole,hashPassword,verifyPassword,rateAllowed,approvedEmailUser};
