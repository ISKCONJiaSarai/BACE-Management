const { DIRECTOR_ROLES, getDirector } = require('../config/directorRoles');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { approvedEmailUser,reservedEmail }=require('./emailLogin');

function getAdminEmails() {
  return (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map(email => email.toLowerCase().trim())
    .filter(Boolean);
}

const protect = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized to access this route, token missing'
    });
  }

  try {
    const jwtSecret = process.env.JWT_SECRET || 'bace_jwt_secret_dev_2026';
    const decoded = jwt.verify(token, jwtSecret);

    const user = req.baceVerified?.token===token?req.baceVerified.user:await User.findById(decoded.id).populate('devotee');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User belonging to this token no longer exists'
      });
    }

    if(decoded.signInMethod==='email'){
      if(!process.env.JWT_SECRET||!user.emailRegistration||user.active===false||reservedEmail(user.email))return res.sendStatus(401);
      const pendingEndpoint=req.baseUrl==='/api/auth'&&((req.method==='GET'&&req.path==='/me')||(req.method==='POST'&&req.path==='/complete-profile'));
      if(!approvedEmailUser(user)){
        if(user.emailApprovedAt||!pendingEndpoint)return res.sendStatus(403);
        user.role='devotee';user.roles=[];
        if(user.devotee?.customId!=='d_email_'+String(user._id)){user.devotee=null;user.profileCompleted=false;}
        if(!user.profileCompleted)user.approvalStatus='pending_profile';
        else if(user.approvalStatus!=='rejected')user.approvalStatus='pending_approval';
      }
      req.authMethod='email';
    }
    const director = getDirector(user.email);
    if (director && user.googleId && user.active !== false && user.approvalStatus === 'approved') user.role = director.role;
    else if (DIRECTOR_ROLES.includes(user.role)) user.role = 'devotee';
    req.baceVerified={token,user};
    req.user = user;
    req.devotee = user.devotee;
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired token',
      error: err.message
    });
  }
};

const isBaceAdminEmail = (email) => {
  if (!email) return false;
  const clean = String(email).toLowerCase().trim();
  const [local, domain] = clean.split('@');
  if (domain === 'gmail.com') return local.replace(/\./g, '') === 'terkadambajs';
  return clean === 'terkadambajs@gmail.com' || clean === 'terkadamba.js@gmail.com';
};

const isSuryaEmail = (email) => {
  if (!email) return false;
  const clean = String(email).toLowerCase().trim();
  const [local, domain] = clean.split('@');
  if (domain === 'gmail.com') return local.replace(/\./g, '') === 'suryakiranjune2';
  return clean === 'suryakiranjune2@gmail.com';
};

const isCounsellorEmail = email => !!getDirector(email);

const requireAdminOrAreaLeader = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }

  const adminEmails = getAdminEmails();
  const userEmail = req.user.email?.toLowerCase?.() || '';
  const isAdmin = adminEmails.includes(userEmail) || ['admin', ...DIRECTOR_ROLES].includes(req.user.role) || isBaceAdminEmail(userEmail);
  const isAreaLeader = req.user.role === 'area_leader' || isSuryaEmail(userEmail);
  const isCounsellor = req.user.role === 'counsellor';

  if (isAdmin || isAreaLeader || isCounsellor) {
    return next();
  }

  return res.status(403).json({
    success: false,
    message: 'Access denied: Requires Admin, Counsellor, or Area Leader privileges'
  });
};

const requireDevoteeImportPermission = async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }

  const adminEmails = getAdminEmails();
  const userEmail = req.user.email?.toLowerCase?.() || '';
  const isAdmin = adminEmails.includes(userEmail) || ['admin', ...DIRECTOR_ROLES].includes(req.user.role) || isBaceAdminEmail(userEmail);
  const isAreaLeader = req.user.role === 'area_leader' || isSuryaEmail(userEmail);
  const isCounsellor = req.user.role === 'counsellor';

  if (isAdmin || isAreaLeader || isCounsellor) {
    req.importScope = { all: true, coordinatedBatchIds: [] };
    return next();
  }

  if (req.user.role === 'preaching_manager') {
    req.importScope = { all: false, isPreachingManager: true };
    return next();
  }

  // Check Batch Coordinator permissions
  const Batch = require('../models/Batch');
  const coordinatedBatchIds = new Set();

  const dev = req.devotee;
  if (dev && dev.batch && (req.user.role !== 'preaching_coord' && (dev.batchRole === 'Coordinator' || dev.appointment === 'Coordinator'))) {
    coordinatedBatchIds.add(String(dev.batch));
  }

  if (dev && dev._id) {
    const batches = await Batch.find({ $or: [{coordinator:dev._id},{incharge:dev._id}] });
    batches.forEach(b => {
      coordinatedBatchIds.add(String(b._id));
      if (b.customId) coordinatedBatchIds.add(String(b.customId));
    });
  }

  if (req.user.role === 'preaching_coord' || req.user.role === 'coordinator' || coordinatedBatchIds.size > 0) {
    req.importScope = {
      all: false,
      isBatchCoordinator: true,
      coordinatedBatchIds: Array.from(coordinatedBatchIds)
    };
    return next();
  }

  return res.status(403).json({
    success: false,
    message: 'Access denied: CSV import is only permitted for Batch Coordinators, Area Leaders, and Administrators'
  });
};

module.exports = {
  protect,
  requireAdminOrAreaLeader,
  requireDevoteeImportPermission,
  getAdminEmails,
  isBaceAdminEmail,
  isSuryaEmail,
  isCounsellorEmail
};

