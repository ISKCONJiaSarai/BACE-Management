const crypto=require('node:crypto');
const webPush=require('web-push');
const {Device,Receipt}=require('../models/ReminderDevice');
const {User}=require('../models');
const {requireApproved}=require('../middleware/preachingAccess');
const hash = str => crypto.createHash('sha256').update(str).digest('hex');
const id = x => String(x?._id || x || '');
function config(env=process.env) {
  const publicKey=env.BACE_PUSH_PUBLIC_KEY, privateKey=env.BACE_PUSH_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  try {
    const curve=crypto.createECDH('prime256v1');
    curve.setPrivateKey(Buffer.from(privateKey,'base64url'));
    if(curve.getPublicKey().toString('base64url')!==publicKey) return null;
    return {publicKey, privateKey, subject:'https://bace.iskconjiasarai.com'};
  } catch { return null; }
}
function validSubscription(input) {
  if (typeof input?.endpoint !== 'string' || input.endpoint.length>2048) return false;
  let url;
  try { url=new URL(input.endpoint); } catch {return false;}
  if(url.protocol!=='https:' || url.port || url.username || url.password || url.hash ||
      !/^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/.test(url.hostname)) return false;
  const key=(s,n) => typeof s==='string'&&/^[\w-]+$/.test(s)&&Buffer.from(s,'base64url').length===n;
  return key(input.keys?.p256dh,65) && key(input.keys?.auth,16);
}
function permitted(n,prefs) {
  return n.sourceType==='announcement' || (!(n.category==='Management'&&prefs?.seva===false) &&
    !(n.sourceType==='fu'&&prefs?.followups===false));
}
function cronAuthorized(header,secret=process.env.CRON_SECRET) {
  return !!secret && typeof header==='string' && crypto.timingSafeEqual(
    Buffer.from(hash(header),'hex'),Buffer.from(hash('Bearer '+secret),'hex'));
}
async function deliver(candidates, deps={}) {
  const cfg=deps.config||config();
  if(!cfg||!candidates.length) return {delivered:0};
  const devices=deps.Device||Device, receipts=deps.Receipt||Receipt, users=deps.User||User;
  const send=deps.send||webPush.sendNotification;
  const byDevotee=new Map();
  for(const n of candidates) {
    if(!n.devoteeId || (n.devoteeId==='all' && n.sourceType!=='announcement') || n.read || n.dismissed) continue;
    if(!byDevotee.has(n.devoteeId)) byDevotee.set(n.devoteeId,new Map());
    byDevotee.get(n.devoteeId).set(n.customId,n);
  }
  if(!byDevotee.size) return {delivered:0};
  const list=await devices.find({},'_id owner subscription prefs').lean();
  const active=await users.find({_id:{$in:list.map(d=>d.owner)},approvalStatus:'approved',active:{$ne:false}},'devotee')
    .populate('devotee','customId status').lean();
  const owners=new Map(active.map(u=>[id(u._id),u.devotee]));
  const pending=[];
  for(const device of list) {
    const dev=owners.get(id(device.owner));
    if(!owners.has(id(device.owner)) || String(dev?.status).toLowerCase()==='inactive' || !validSubscription(device.subscription)) continue;
    const matches=[...byDevotee.get('all')?.values()||[],...byDevotee.get(dev?.customId)?.values()||byDevotee.get(id(dev))?.values()||[]];
    for(const n of matches) if(permitted(n,device.prefs))pending.push([device,n]);
  }
  let delivered=0;
  const sendOne=async ([device,n])=>{
    const key=hash(device._id+'|'+id(device.owner)+'|'+n.customId);
    try {await receipts.create({_id:key,expiresAt:new Date(Date.now()+7*864e5)});}
    catch(e){if(e.code===11000)return;throw e;}
    try {
      await send(device.subscription,JSON.stringify({title:n.sourceType==='announcement'?'BACE update':'BACE reminder',body:'Open BACE to see the details.',id:n.customId,tag:'bace_'+key.slice(0,24),link:'#/notifications'}),{vapidDetails:cfg,TTL:3600,topic:key.slice(0,30),timeout:5000});
      delivered++;
    } catch(e) {
      if(e.statusCode===404||e.statusCode===410) await devices.deleteOne({_id:device._id,owner:device.owner});
      else if(!e.statusCode||e.statusCode>=500||e.statusCode===429) await receipts.deleteOne({_id:key});
    }
  };
  for(let i=0;i<pending.length;i+=15) await Promise.all(pending.slice(i,i+15).map(sendOne));
  return {delivered};
}
function register(router, sync) {
  router.get('/device/config',...requireApproved,(req,res)=>{
    res.json({publicKey:config()?.publicKey||''});
  });
  router.put('/device',...requireApproved,async(req,res,next)=>{
    try {
      if(!config()) return res.sendStatus(503);
      if(!validSubscription(req.body?.subscription)) return res.sendStatus(400);
      const {endpoint,keys}=req.body.subscription;
      const _id=hash(endpoint), existing=await Device.findById(_id,'owner').lean();
      if(existing && id(existing.owner)!==id(req.user))return res.sendStatus(409);
      const prefs={seva:req.body?.prefs?.seva!==false,followups:req.body?.prefs?.followups!==false};
      try {
        await Device.updateOne({_id,owner:req.user._id},{$set:{subscription:{endpoint,keys:{p256dh:keys.p256dh,auth:keys.auth}},prefs}},{upsert:true});
      } catch(e){ if(e.code===11000)return res.sendStatus(409); throw e; }
      res.sendStatus(204);
    }catch(e){next(e);}
  });
  router.delete('/device',...requireApproved,async(req,res,next)=>{
    try {
      const endpoint=req.body?.endpoint;
      if(typeof endpoint!=='string'||endpoint.length>2048)return res.sendStatus(400);
      await Device.deleteOne({_id:hash(endpoint),owner:req.user._id});
      res.sendStatus(204);
    }catch(e){next(e);}
  });
  router.get('/reminder-cron',async(req,res,next)=>{
    if(!cronAuthorized(req.headers.authorization))return res.sendStatus(401);
    if(!config())return res.sendStatus(503);
    try{res.json(await deliver(await sync()));}catch(e){next(e);}
  });
}
module.exports={config,validSubscription,permitted,cronAuthorized,deliver,register};
