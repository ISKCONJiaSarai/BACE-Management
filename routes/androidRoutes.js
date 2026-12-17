const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const { createHash, createHmac, randomBytes, timingSafeEqual } = require('node:crypto');
const User = require('../models/User');

const ORIGIN = 'https://bace.iskconjiasarai.com';
const ENTRY = '/?baceCompanion=1&native=1';
const COOKIE = '__Host-bace-companion';
const SENTINEL = 'Bearer native-bace-companion';
const DAY = 24 * 60 * 60;
const valid = x => typeof x === 'string' && /^[A-Za-z0-9_-]{43}$/.test(x);
const random = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('base64url');
const equal = (a, b) => valid(a) && valid(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const findCookie = header => (header || '').split(';').map(v => v.trim()).find(v => v.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
const requested = req => findCookie(req.headers.cookie) !== undefined || req.headers.authorization === SENTINEL;
const isTrusted = req => (!req.headers.origin || req.headers.origin === ORIGIN) &&
  !['cross-site','same-site'].includes(req.headers['sec-fetch-site']);
const approved = u => !!u && u.active !== false && u.profileCompleted === true && u.approvalStatus === 'approved' &&
  (u.role === 'admin' && !u.devotee || !!u.devotee && !['Inactive','Pending Approval'].includes(u.devotee.status));
const safeUser = u => ({
  id: String(u._id), role: u.role, email: u.email, name: u.devotee?.name || 'BACE Administrator',
  devotee: u.devotee ? String(u.devotee.customId || u.devotee._id) : null, roles: u.roles || [],
  approvalStatus: 'approved', profileCompleted: true, active: true
});
const AuthDoc = mongoose.models.AndroidCompanionAuth || mongoose.model('AndroidCompanionAuth', new mongoose.Schema({
  _id: String, kind: { type:String, required:true }, user: mongoose.Schema.Types.ObjectId,
  challenge: String, consumed: { type:Boolean, default:false },
  expiresAt: { type:Date, required:true, expires:0 }
}, { versionKey:false }));
const active = () => process.env.BACE_ANDROID_COMPANION !== '0' && !!(process.env.JWT_SECRET && process.env.GOOGLE_CLIENT_ID);
const authKey = () => createHmac('sha256', process.env.JWT_SECRET).update('bace-android-link-v1').digest();
const cookieOptions = { secure:true, httpOnly:true, sameSite:'strict', path:'/' };
function allowed(method, path) {
  if (method === 'POST') return path === '/ai/chat';
  if (method !== 'GET') return false;
  return [
    '/ai/status','/programmes','/batches','/departments','/rosters','/rosters/deity','/rosters/cleaning',
    '/devotees','/reports','/followups'
  ].includes(path) || /^\/attendance\/preaching\/[\w-]{1,100}(?:\/call-notes|\/sessions\/[\w-]{1,100}\/call-responses)?$/.test(path);
}
async function lookupSession(req) {
  const value = findCookie(req.headers.cookie);
  if (!valid(value)) return null;
  const session = await AuthDoc.findOne({_id:hash(value),kind:'session',expiresAt:{$gt:new Date()}}).lean();
  if (!session) return null;
  const user = await User.findById(session.user).select('_id active approvalStatus profileCompleted role roles email devotee').populate('devotee');
  return approved(user) ? user : null;
}
const router = express.Router();
router.use((req, res, next) => {
  res.set('Cache-Control','private, no-store');
  res.set('Referrer-Policy','no-referrer');
  res.set('X-Content-Type-Options','nosniff');
  return active() ? next() : res.sendStatus(503);
});
router.get('/begin', (req, res) => {
  if (!isTrusted(req) || !valid(req.query.challenge) || !valid(req.query.state)) return res.sendStatus(400);
  const nonce = random();
  const ticket = jwt.sign({nonce, challenge:req.query.challenge, state:req.query.state}, authKey(), {
    issuer:'bace', audience:'bace-android-link', expiresIn:'10m', algorithm:'HS256'
  });
  res.json({success:true,clientId:process.env.GOOGLE_CLIENT_ID,nonce,ticket});
});
router.post('/authorize', async (req,res) => {
  const {ticket,credential} = req.body || {};
  if (req.headers.origin !== ORIGIN || !isTrusted(req) || typeof ticket !== 'string' || ticket.length>1800 ||
      typeof credential !== 'string' || credential.length>12000) return res.sendStatus(400);
  let link, identity;
  try {
    link = jwt.verify(ticket, authKey(), {issuer:'bace',audience:'bace-android-link',algorithms:['HS256']});
    const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
    identity = (await client.verifyIdToken({idToken:credential,audience:process.env.GOOGLE_CLIENT_ID})).getPayload();
    if (!identity?.sub || identity.email_verified !== true || !equal(identity.nonce,link.nonce)) return res.sendStatus(401);
  } catch { return res.sendStatus(401); }
  try {
    const user = await User.findOne({googleId:identity.sub}).select('_id active approvalStatus profileCompleted role roles email devotee').populate('devotee');
    if (!approved(user) || !user.email || String(user.email).toLowerCase() !== String(identity.email || '').toLowerCase()) return res.sendStatus(403);
    await AuthDoc.create({_id:hash(link.nonce),kind:'link',user:user._id,challenge:link.challenge,
      expiresAt:new Date(Math.min(Date.now()+90000,link.exp*1000))});
    res.json({success:true, code:link.nonce, state:link.state});
  } catch(err) { res.sendStatus(err?.code===11000?409:503); }
});
router.post('/redeem', async (req,res) => {
  const {code,verifier} = req.body || {};
  if (!valid(code) || !valid(verifier)) return res.sendStatus(400);
  try {
    const now = new Date();
    // Match the verifier before consumption and keep the consumed row until the link ticket expires.
    const doc = await AuthDoc.findOneAndUpdate({_id:hash(code),kind:'link',challenge:hash(verifier),consumed:false,expiresAt:{$gt:now}},
      {$set:{consumed:true,expiresAt:new Date(Date.now()+10*60*1000)}},{new:true}).lean();
    if (!doc) return res.sendStatus(401);
    const user = await User.findById(doc.user).select('_id active approvalStatus profileCompleted role roles email devotee').populate('devotee');
    if (!approved(user)) return res.sendStatus(403);
    const session = random();
    const old = findCookie(req.headers.cookie);
    if (valid(old)) await AuthDoc.deleteOne({_id:hash(old),kind:'session'});
    await AuthDoc.create({_id:hash(session),kind:'session',user:doc.user,expiresAt:new Date(Date.now()+7*DAY*1000)});
    res.cookie(COOKIE,session,{...cookieOptions,maxAge:7*DAY*1000});
    return res.redirect(303,ENTRY);
  } catch { return res.sendStatus(503); }
});
router.get('/session', async (req,res) => {
  if (!isTrusted(req)) return res.sendStatus(403);
  try {
    const user = await lookupSession(req);
    if (!user) return res.sendStatus(401);
    return res.json({success:true,user:safeUser(user)});
  } catch { return res.sendStatus(503); }
});
router.post('/logout', async (req,res) => {
  if (!isTrusted(req) || req.headers.origin !== ORIGIN) return res.sendStatus(403);
  try {
    const value = findCookie(req.headers.cookie);
    if (valid(value)) await AuthDoc.deleteOne({_id:hash(value),kind:'session'});
    res.clearCookie(COOKIE,cookieOptions);
    return res.sendStatus(204);
  } catch { return res.sendStatus(503); }
});

async function gate(req,res,next) {
  if (!active()) return res.sendStatus(503);
  if (!isTrusted(req) || !allowed(req.method,req.path) || Object.keys(req.query || {}).length !== 0) return res.sendStatus(403);
  try {
    const user = await lookupSession(req);
    if (!user) return res.sendStatus(401);
    req.baceCompanionUser = user;
    req.user = user;
    req.devotee = user.devotee;
    return next();
  } catch { return res.sendStatus(503); }
}
module.exports = {router,gate,requested,allowed,approved,hash,equal};
