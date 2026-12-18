const express = require('express');
const router = express.Router();
const { OAuth2Client } = require('google-auth-library');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Batch = require('../models/Batch');
const User = require('../models/User');
const Devotee = require('../models/Devotee');
const { getDirectoryDuplicateMap, isLegacyMorningCopy } = require('./directoryVisibility');
const { protect, requireAdminOrAreaLeader, getAdminEmails } = require('../middleware/auth');

const { requireApproved } = require('../middleware/preachingAccess');

const tourAccount = (req, res, next) => req.user.profileCompleted ? next() : res.sendStatus(403);
router.get('/demo', ...requireApproved, tourAccount, (req, res) => res.json({ seen: !!req.user.baceTourSeenAt }));
router.put('/demo', ...requireApproved, tourAccount, async (req, res, next) => {
  try {
    const result = await User.updateOne(
      { _id: req.user._id, active: { $ne: false }, approvalStatus: 'approved', profileCompleted: true },
      { $set: { baceTourSeenAt: new Date() } }
    );
    if (!result.matchedCount) return res.sendStatus(403);
    res.json({ seen: true });
  } catch (error) { next(error); }
});

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

function isBaceAdminEmail(email) {
  if (!email) return false;
  const clean = String(email).toLowerCase().trim();
  const [local, domain] = clean.split('@');
  if (domain === 'gmail.com') {
    return local.replace(/\./g, '') === 'terkadambajs';
  }
  return clean === 'terkadambajs@gmail.com' || clean === 'terkadamba.js@gmail.com';
}

function isSuryaEmail(email) {
  if (!email) return false;
  const clean = String(email).toLowerCase().trim();
  const [local, domain] = clean.split('@');
  if (domain === 'gmail.com') {
    return local.replace(/\./g, '') === 'suryakiranjune2';
  }
  return clean === 'suryakiranjune2@gmail.com';
}

function isCounsellorEmail(email) {
  if (!email) return false;
  const clean = String(email).toLowerCase().trim();
  const [local] = clean.split('@');
  const loc = (local || '').replace(/\./g, '');
  if (loc === 'anurag0krishna' || clean.startsWith('anurag0krishna@gmail')) return true;
  if (loc === 'shubhamshukla6606' || clean.startsWith('shubham.shukla6606@gmail')) return true;
  return false;
}

function getCounsellorInfo(email) {
  if (!email) return null;
  const clean = String(email).toLowerCase().trim();
  const [local] = clean.split('@');
  const loc = (local || '').replace(/\./g, '');
  if (loc === 'anurag0krishna' || clean.startsWith('anurag0krishna@gmail')) {
    return { name: 'HG Ashray Krishna Pr', email: 'anurag0krishna@gmail.com', appointment: 'Counsellor', role: 'counsellor' };
  }
  if (loc === 'shubhamshukla6606' || clean.startsWith('shubham.shukla6606@gmail')) {
    return { name: 'HG Sarojmukha Madhav Pr', email: 'shubham.shukla6606@gmail.com', appointment: 'Counsellor', role: 'counsellor' };
  }
  return null;
}

const escapeRegex = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * @route   GET /api/auth/config
 * @desc    Get public OAuth configuration (Client ID)
 * @access  Public
 */
router.get('/config', (req, res) => {
  res.json({
    googleClientId: process.env.GOOGLE_CLIENT_ID || ''
  });
});

/**
 * @route   POST /api/auth/google
 * @desc    Verify Google ID token and log in / register devotee
 * @access  Public
 */
router.post('/google', async (req, res) => {
  let stage = 'validate_request';
  try {
    const { token } = req.body;
    if (!token) {
      return res.status(400).json({
        success: false,
        message: 'Google token is required'
      });
    }

    // Verify Google ID token
    stage = 'verify_google_token';
    const ticket = await client.verifyIdToken({
      idToken: token,
      audience: process.env.GOOGLE_CLIENT_ID
    });

    const payload = ticket.getPayload();
    const { sub: googleId, email, name, picture } = payload;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Google account did not provide an email address'
      });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const isBaceAdmin = isBaceAdminEmail(normalizedEmail);
    const isSuryaAreaLeader = isSuryaEmail(normalizedEmail);
    const counsellorInfo = getCounsellorInfo(normalizedEmail);
    const isCounsellor = !!counsellorInfo;

    // 1. Check if user already exists by googleId or email
    stage = 'find_user';
    let user = await User.findOne({
      $or: [{ googleId }, { email: normalizedEmail }]
    }).populate('devotee');

    let devoteeDoc = null;
    let isEmailInDb = false;

    if (isBaceAdmin) {
      // BACE Administrator must NOT be present in devotee database
      await Devotee.deleteMany({
        $or: [
          { email: { $regex: /terkadamba/i } },
          { appointment: { $in: ['System Administrator', 'BACE Administrator'] } },
          { name: 'ISKCON BACE Admin' }
        ]
      });
      devoteeDoc = null;
    } else {
      // 2. Check if a devotee record exists with this email in database
      stage = 'find_devotee';
      const devoteesWithEmail = await Devotee.find({
        email: { $regex: new RegExp('^' + escapeRegex(normalizedEmail) + '$', 'i') }
      }).sort({ createdAt: 1 });

      // Prefer real (non-d_g_) record if multiple exist
      let realDevotee = devoteesWithEmail.find(d => !d.customId?.startsWith('d_g_')) || devoteesWithEmail[0];

      if (realDevotee) {
        devoteeDoc = realDevotee;
        isEmailInDb = true;

        // Clean up any stray dummy records created during earlier failed login attempts
        const dummyDevs = devoteesWithEmail.filter(d => d._id.toString() !== realDevotee._id.toString() && d.customId?.startsWith('d_g_'));
        for (const dummy of dummyDevs) {
          await Devotee.findByIdAndDelete(dummy._id);
        }
      } else if (user && user.devotee) {
        devoteeDoc = user.devotee;
      }

      if (devoteeDoc) {
        isEmailInDb = true;
      } else {
        // 3. If still no devotee record, create a new one (stranger registration)
        stage = 'create_devotee';
        const customId = `d_g_${Date.now()}`;
        const defaultName = isCounsellor ? counsellorInfo.name : (isSuryaAreaLeader ? 'Surya Narayana Das' : (name || 'Google Devotee'));
        const defaultAppt = isCounsellor ? 'Counsellor' : (isSuryaAreaLeader ? 'Area Leader' : 'Devotee');

        devoteeDoc = await Devotee.create({
          customId,
          name: defaultName,
          email: isCounsellor ? counsellorInfo.email : normalizedEmail,
          status: (isCounsellor || isSuryaAreaLeader) ? 'Active' : 'Pending Approval',
          appointment: defaultAppt,
          joined: new Date(),
          occupation: isCounsellor ? 'Counsellor / Senior Guide' : 'Student'
        });
      }
    }

    // Determine appropriate role from devotee record if in database
    let devoteeRole = 'devotee';
    if (devoteeDoc) {
      const appt = (devoteeDoc.appointment || '').toLowerCase();
      const bRole = (devoteeDoc.batchRole || '').toLowerCase();
      if (isSuryaAreaLeader || appt.includes('area leader')) devoteeRole = 'area_leader';
      else if (appt.includes('overall coordinator') || appt === 'coordinator') devoteeRole = 'coordinator';
      else if (appt.includes('preaching manager')) devoteeRole = 'preaching_manager';
      else if (appt.includes('care manager')) devoteeRole = 'care_manager';
      else if (appt.includes('internal manager')) devoteeRole = 'internal_manager';
      else if (appt.includes('department head') || appt.includes('dept head') || appt.includes('department coordinator') || appt.includes('department in-charge')) devoteeRole = 'dept_head';
      else if (appt.includes('preaching coordinator') || bRole === 'coordinator') devoteeRole = 'preaching_coord';
      else if (appt.includes('facilitator') || devoteeDoc.isFacilitator) devoteeRole = 'facilitator';
    }

    const determinedRole = isBaceAdmin ? 'admin' : (isCounsellor ? 'counsellor' : (isSuryaAreaLeader ? 'area_leader' : devoteeRole));
    
    // An existing devotee configured in the temple database is automatically approved (unless explicitly Inactive)
    const isExistingValidDevotee = devoteeDoc && isEmailInDb && !['Inactive', 'Pending Approval'].includes(devoteeDoc.status);
    const isAutoApproved = isBaceAdmin || isSuryaAreaLeader || isCounsellor || isExistingValidDevotee;

    // Promote devotee to Active if they are now approved
    if (devoteeDoc && isAutoApproved && (devoteeDoc.status === 'Pending Approval' || devoteeDoc.status === 'New')) {
      devoteeDoc.status = 'Active';
      await devoteeDoc.save();
    }

    // 4. Create or update User record
    if (!user) {
      stage = 'create_user';
      const baseUsername = normalizedEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '');
      const uniqueUsername = `${baseUsername}_${Math.floor(100 + Math.random() * 900)}`;

      user = await User.create({
        username: uniqueUsername,
        email: normalizedEmail,
        googleId,
        avatar: picture,
        devotee: isBaceAdmin ? null : devoteeDoc?._id,
        role: determinedRole,
        approvalStatus: isAutoApproved ? 'approved' : 'pending_profile',
        profileCompleted: isAutoApproved ? true : false,
        lastLogin: new Date()
      });
    } else {
      stage = 'update_user';
      user.googleId = googleId;
      if (picture) user.avatar = picture;

      if (isBaceAdmin) {
        user.devotee = null;
        user.role = 'admin';
        user.approvalStatus = 'approved';
        user.profileCompleted = true;
      } else {
        if (devoteeDoc) user.devotee = devoteeDoc._id;

        if (isCounsellor) {
          user.role = 'counsellor';
          user.approvalStatus = 'approved';
          user.profileCompleted = true;
          if (devoteeDoc) {
            devoteeDoc.name = counsellorInfo.name;
            devoteeDoc.appointment = 'Counsellor';
            devoteeDoc.status = 'Active';
            await devoteeDoc.save();
          }
        } else if (isSuryaAreaLeader) {
          user.role = 'area_leader';
          user.approvalStatus = 'approved';
          user.profileCompleted = true;
          if (devoteeDoc) {
            devoteeDoc.name = 'Surya Narayana Das';
            devoteeDoc.appointment = 'Area Leader';
            devoteeDoc.status = 'Active';
            await devoteeDoc.save();
          }
        } else if (isAutoApproved) {
          user.approvalStatus = 'approved';
          user.profileCompleted = true;
          if (determinedRole !== 'devotee' && user.role === 'devotee') {
            user.role = determinedRole;
          }
        } else {
          // Devotee is a brand new unverified applicant (Pending Approval) or was deleted
          if (!isEmailInDb || (devoteeDoc && devoteeDoc.status === 'Pending Approval')) {
            if (!isEmailInDb || !user.profileCompleted) {
              user.approvalStatus = 'pending_profile';
              user.profileCompleted = false;
            } else if (user.approvalStatus !== 'approved') {
              user.approvalStatus = 'pending_approval';
            }
          } else if (!user.approvalStatus) {
            user.approvalStatus = user.profileCompleted ? 'pending_approval' : 'pending_profile';
          }
        }
      }

      user.lastLogin = new Date();
      await user.save();
    }

    // 5. Generate application JWT
    stage = 'generate_session_token';
    const jwtSecret = process.env.JWT_SECRET || 'bace_jwt_secret_dev_2026';
    const jwtExpire = process.env.JWT_EXPIRE || '365d';

    const appToken = jwt.sign(
      {
        id: user._id,
        role: user.role,
        email: user.email,
        devoteeId: isBaceAdmin ? null : (devoteeDoc ? devoteeDoc._id : null)
      },
      jwtSecret,
      { expiresIn: jwtExpire }
    );

    res.json({
      success: true,
      message: 'Authenticated successfully',
      token: appToken,
      user: {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        name: isBaceAdmin ? 'BACE Administrator' : (devoteeDoc?.name || name || user.username),
        role: user.role,
        avatar: user.avatar || picture || '',
        approvalStatus: user.approvalStatus,
        profileCompleted: !!user.profileCompleted,
        isApproved: user.approvalStatus === 'approved',
        devotee: isBaceAdmin ? null : (devoteeDoc?.customId || (devoteeDoc ? devoteeDoc._id.toString() : user._id.toString())),
        devoteeDetails: isBaceAdmin ? null : devoteeDoc
      }
    });
  } catch (error) {
    const requestId = req.requestId || 'unknown';
    const status = ['validate_request', 'verify_google_token'].includes(stage) ? 401 : 500;
    console.error(`[${requestId}] Google auth failed during ${stage}:`, error.stack || error);
    res.status(status).json({
      success: false,
      message: `Google login failed during ${stage}`,
      stage,
      code: error.code || error.name || 'GOOGLE_AUTH_ERROR',
      error: error.message || String(error),
      requestId
    });
  }
});

/**
 * @route   GET /api/auth/me
 * @desc    Get current user profile and approval status
 * @access  Private
 */
router.get('/me', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).populate('devotee');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const isBace = isBaceAdminEmail(user.email) || user.role === 'admin';
    const isSurya = isSuryaEmail(user.email);
    const counsellorInfo = getCounsellorInfo(user.email);
    const isCounsellor = !!counsellorInfo || user.role === 'counsellor';

    if (isBace) {
      if (user.role !== 'admin' || user.devotee) {
        user.role = 'admin';
        user.devotee = null;
        user.approvalStatus = 'approved';
        user.profileCompleted = true;
        await user.save();
      }
      return res.json({
        success: true,
        user: {
          id: user._id.toString(),
          username: user.username,
          email: user.email,
          name: 'BACE Administrator',
          role: 'admin',
          avatar: user.avatar || '',
          approvalStatus: 'approved',
          profileCompleted: true,
          isApproved: true,
          rejectionReason: null,
          devotee: null,
          devoteeDetails: null
        }
      });
    }

    if (isCounsellor) {
      if (user.role !== 'counsellor') user.role = 'counsellor';
      user.approvalStatus = 'approved';
      user.profileCompleted = true;
      await user.save();
    } else if (isSurya && user.role !== 'area_leader') {
      user.role = 'area_leader';
      user.approvalStatus = 'approved';
      user.profileCompleted = true;
      await user.save();
    }

    let devoteeDoc = null;
    if (user.email) {
      const devsWithEmail = await Devotee.find({
        email: { $regex: new RegExp('^' + escapeRegex(user.email.toLowerCase().trim()) + '$', 'i') }
      }).select('+initiatedName').sort({ createdAt: 1 });
      devoteeDoc = devsWithEmail.find(d => !d.customId?.startsWith('d_g_')) || devsWithEmail[0];
    }
    if (!devoteeDoc && user.devotee) {
      devoteeDoc = await Devotee.findById(user.devotee).select('+initiatedName');
    }
    if (devoteeDoc) {
      user.devotee = devoteeDoc._id;
    }

    if (isCounsellor && devoteeDoc && counsellorInfo) {
      devoteeDoc.name = counsellorInfo.name;
      devoteeDoc.appointment = 'Counsellor';
      devoteeDoc.status = 'Active';
      await devoteeDoc.save();
    }

    const isValidDevotee = devoteeDoc && !['Inactive', 'Pending Approval'].includes(devoteeDoc.status);

    if (!devoteeDoc && !isBace && !isSurya && !isCounsellor) {
      // Devotee was deleted from the main database
      user.approvalStatus = 'pending_profile';
      user.profileCompleted = false;
      user.devotee = null;
      user.role = 'devotee';
      await user.save();
    } else if (isBace || isSurya || isCounsellor || isValidDevotee) {
      if (devoteeDoc && (devoteeDoc.status === 'Pending Approval' || devoteeDoc.status === 'New')) {
        devoteeDoc.status = 'Active';
        await devoteeDoc.save();
      }
      if (user.approvalStatus !== 'approved' || !user.profileCompleted) {
        user.approvalStatus = 'approved';
        user.profileCompleted = true;
      }
      // Sync user role from devotee appointment if assigned
      if (devoteeDoc && !isBace && !isSurya && !isCounsellor) {
        const appt = (devoteeDoc.appointment || '').toLowerCase();
        let expectedRole = 'devotee';
        if (appt.includes('area leader')) expectedRole = 'area_leader';
        else if (appt.includes('overall coordinator') || appt === 'coordinator') expectedRole = 'coordinator';
        else if (appt.includes('preaching manager')) expectedRole = 'preaching_manager';
        else if (appt.includes('care manager')) expectedRole = 'care_manager';
        else if (appt.includes('internal manager')) expectedRole = 'internal_manager';
        else if (appt.includes('department head') || appt.includes('dept head') || appt.includes('department coordinator') || appt.includes('department in-charge')) expectedRole = 'dept_head';
        else if (appt.includes('preaching coordinator')) expectedRole = 'preaching_coord';
        else if (appt.includes('facilitator') || devoteeDoc.isFacilitator) expectedRole = 'facilitator';

        if (user.role !== expectedRole) {
          user.role = expectedRole;
        }
      }
      await user.save();
    } else if (devoteeDoc && devoteeDoc.status === 'Pending Approval') {
      if (!user.profileCompleted) {
        user.approvalStatus = 'pending_profile';
      } else if (user.approvalStatus !== 'approved') {
        user.approvalStatus = 'pending_approval';
      }
      await user.save();
    }

    res.json({
      success: true,
      user: {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        name: devoteeDoc?.name || user.username,
        role: user.role,
        appointment: devoteeDoc?.appointment || user.appointment || '',
        avatar: user.avatar || '',
        approvalStatus: user.approvalStatus,
        profileCompleted: !!user.profileCompleted,
        isApproved: user.approvalStatus === 'approved',
        rejectionReason: user.rejectionReason,
        devotee: devoteeDoc?.customId || (devoteeDoc ? devoteeDoc._id.toString() : user._id.toString()),
        devoteeDetails: devoteeDoc
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * @route   POST /api/auth/complete-profile
 * @desc    Update devotee profile with all database items and mark pending approval
 * @access  Private
 */
router.post('/complete-profile', protect, async (req, res) => {
  try {
    const user = req.user;
    if (isBaceAdminEmail(user.email) || user.role === 'admin') {
      return res.json({
        success: true,
        message: 'BACE Administrator profile is managed by the system',
        user: {
          id: user._id.toString(),
          username: user.username,
          email: user.email,
          name: 'BACE Administrator',
          role: 'admin',
          avatar: user.avatar || '',
          approvalStatus: 'approved',
          profileCompleted: true,
          isApproved: true,
          devotee: null,
          devoteeDetails: null
        }
      });
    }

    let devoteeDoc = await Devotee.findById(user.devotee).select("+initiatedName");

    if (!devoteeDoc) {
      const customId = `d_${Date.now()}`;
      devoteeDoc = new Devotee({
        customId,
        email: user.email,
        name: req.body.name || user.username,
        status: user.approvalStatus === 'approved' ? 'Active' : 'Pending Approval'
      });
    }

    const {
      name,
      initiatedName,
      gender,
      dob,
      phone,
      address,
      highestEducation,
      presentStudiesOrJob,
      residence,
      occupation,
      org,
      emergency,
      attendanceMode,
      demographicCategory,
      morningStandardTime,
      rounds,
      morningProgram,
      readingBook,
      nature,
      interests,
      skills,
      personalSkills,
      availability,
      source
    } = req.body;

    if (initiatedName !== undefined && (typeof initiatedName !== 'string' || initiatedName.trim().length > 120)) {
      return res.status(400).json({success:false,message:'Enter an initiated name of up to 120 characters.'});
    }
    if (name) devoteeDoc.name = name.trim();
    if (initiatedName !== undefined) devoteeDoc.initiatedName = initiatedName.trim();
    if (gender) devoteeDoc.gender = gender;
    if (dob) devoteeDoc.dob = new Date(dob);
    if (phone) devoteeDoc.phone = phone.trim();
    if (address) devoteeDoc.address = address.trim();
    if (highestEducation) devoteeDoc.highestEducation = highestEducation.trim();
    if (org) devoteeDoc.org = org.trim();
    else if (highestEducation && !devoteeDoc.org) devoteeDoc.org = highestEducation.trim();
    if (presentStudiesOrJob) devoteeDoc.presentStudiesOrJob = presentStudiesOrJob.trim();
    if (occupation) devoteeDoc.occupation = occupation.trim();
    else if (presentStudiesOrJob && !devoteeDoc.occupation) devoteeDoc.occupation = presentStudiesOrJob.trim();
    if (residence) devoteeDoc.residence = residence.trim();
    if (demographicCategory !== undefined) devoteeDoc.demographicCategory = String(demographicCategory || '').trim();
    if (morningStandardTime) devoteeDoc.morningStandardTime = String(morningStandardTime).trim();
    if (emergency) devoteeDoc.emergency = emergency.trim();
    if (attendanceMode) devoteeDoc.attendanceMode = attendanceMode;

    if (!devoteeDoc.sadhana) devoteeDoc.sadhana = {};
    if (rounds !== undefined) devoteeDoc.sadhana.rounds = Math.max(0, Math.min(64, Number(rounds) || 0));
    if (morningProgram !== undefined) devoteeDoc.sadhana.morningProgram = Math.max(0, Math.min(100, Number(morningProgram) || 0));
    if (readingBook !== undefined) devoteeDoc.sadhana.readingBook = String(readingBook || '').trim().slice(0, 200);
    devoteeDoc.sadhana.lastReported = new Date();

    if (!devoteeDoc.swabhav) devoteeDoc.swabhav = {};
    if (nature) devoteeDoc.swabhav.nature = nature;
    if (interests) {
      devoteeDoc.swabhav.interests = Array.isArray(interests)
        ? interests
        : String(interests).split(',').map(s => s.trim()).filter(Boolean);
    }

    const effectiveSkills = personalSkills || skills;
    if (effectiveSkills) {
      devoteeDoc.skills = Array.isArray(effectiveSkills)
        ? effectiveSkills
        : String(effectiveSkills).split(',').map(s => s.trim()).filter(Boolean);
    }
    if (availability) devoteeDoc.availability = availability;
    if (source) devoteeDoc.source = source;

    user.profileCompleted = true;

    // If user is not yet approved, set approval status to pending_approval
    if (user.approvalStatus !== 'approved') {
      user.approvalStatus = 'pending_approval';
      devoteeDoc.status = 'Pending Approval';
    }

    await devoteeDoc.save();
    user.devotee = devoteeDoc._id;
    await user.save();

    res.json({
      success: true,
      message: user.approvalStatus === 'approved'
        ? 'Profile updated successfully'
        : 'Profile submitted successfully and is pending Area Leader approval',
      user: {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        name: devoteeDoc.name,
        role: user.role,
        avatar: user.avatar || '',
        approvalStatus: user.approvalStatus,
        profileCompleted: user.profileCompleted,
        isApproved: user.approvalStatus === 'approved',
        devotee: devoteeDoc.customId || devoteeDoc._id.toString(),
        devoteeDetails: devoteeDoc
      }
    });
  } catch (err) {
    console.error('Error completing profile:', err);
    res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * Compute name similarity score (0..1) between two devotee names.
 */
function scoreProfileNames(applicant, existing) {
  const names = person => [person?.name, person?.initiatedName].filter(n => typeof n === 'string' && n.trim());
  const normalize = name => name.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
  return Math.max(0, ...names(applicant).flatMap(a => names(existing).map(b =>
    normalize(a) === normalize(b) ? 1 : scoreDevoteeNameMatch(a, b))));
}

function scoreDevoteeNameMatch(nameA, nameB) {
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const a = norm(nameA);
  const b = norm(nameB);
  if (!a || !b) return 0;
  if (a === b) return 1;

  const levSim = (s1, s2) => {
    const m = s1.length, n = s2.length;
    if (!m || !n) return 0;
    const dp = Array.from({ length: m + 1 }, (_, i) => [i]);
    for (let j = 1; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return 1 - dp[m][n] / Math.max(m, n);
  };

  let score = 0;
  if (a.length >= 3 && b.length >= 3 && (a.includes(b) || b.includes(a))) {
    score = Math.max(score, 0.86);
  }

  const HONORIFICS = new Set(['pr', 'prabhu', 'prabhuji', 'ji', 'das', 'dasa', 'mataji', 'devi', 'hg', 'hh']);
  const tokA = a.split(' ').filter(Boolean);
  const tokB = b.split(' ').filter(Boolean);
  const sigA = tokA.filter(t => !HONORIFICS.has(t));
  const sigB = tokB.filter(t => !HONORIFICS.has(t));
  const effA = sigA.length ? sigA : tokA;
  const effB = sigB.length ? sigB : tokB;

  if (effA.length && effB.length) {
    let shared = 0;
    let hasLongShared = false;
    const usedB = new Set();
    for (const ta of effA) {
      let matched = false;
      for (let j = 0; j < effB.length; j++) {
        if (usedB.has(j)) continue;
        const tb = effB[j];
        if (ta === tb || (ta.length >= 4 && tb.length >= 4 && levSim(ta, tb) >= 0.78)) {
          usedB.add(j);
          shared++;
          if (Math.min(ta.length, tb.length) >= 4) hasLongShared = true;
          matched = true;
          break;
        }
      }
      if (!matched && effB.includes(ta)) {
        shared++;
        if (ta.length >= 4) hasLongShared = true;
      }
    }
    if (shared > 0) {
      const jaccard = shared / Math.max(1, effA.length + effB.length - shared);
      const overlapMin = shared / Math.min(effA.length, effB.length);
      score = Math.max(score, jaccard * 0.35 + overlapMin * 0.65);
      if (hasLongShared) score = Math.max(score, 0.5);
    }
  }

  // Levenshtein similarity on full normalized strings
  if (a.length <= 60 && b.length <= 60) {
    score = Math.max(score, levSim(a, b));
  }

  return Number(score.toFixed(3));
}

/**
 * @route   GET /api/auth/users
 * @desc    Get all user accounts for Admin Console
 * @access  Private (Admin / Area Leader)
 */
router.get('/users', protect, requireAdminOrAreaLeader, async (req, res) => {
  try {
    const users = await User.find({})
      .populate('devotee', 'customId name email phone batch dept role appointment status')
      .sort({ createdAt: -1 })
      .lean();

    const data = users.map(u => {
      const dev = u.devotee && typeof u.devotee === 'object' ? u.devotee : null;
      return {
        id: u._id.toString(),
        username: u.username,
        email: u.email,
        role: u.role || 'devotee',
        approvalStatus: u.approvalStatus || 'approved',
        profileCompleted: !!u.profileCompleted,
        devotee: dev ? (dev.customId || dev._id.toString()) : (u.devotee ? String(u.devotee) : null),
        devoteeName: dev?.name || u.username || u.email,
        dept: dev?.dept ? String(dev.dept) : '',
        batch: dev?.batch ? String(dev.batch) : '',
        devoteeStatus: dev?.status || ''
      };
    });

    res.json({ success: true, count: data.length, data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * @route   GET /api/auth/pending-approvals
 * @desc    Get all devotees awaiting Area Leader approval
 * @access  Private (Admin / Area Leader)
 */
router.get('/pending-approvals', protect, requireAdminOrAreaLeader, async (req, res) => {
  try {
    const pendingUsers = await User.find({
      approvalStatus: { $in: ['pending_approval', 'pending_profile'] }
    }).populate({path:'devotee',select:'+initiatedName'});

    // Also get devotees with status 'Pending Approval' who may not have a user yet
    const pendingDevotees = await Devotee.find({
      status: 'Pending Approval'
    }).select('+initiatedName').sort({ createdAt: -1 });

    // Existing non-pending devotees for name-similarity matching (excluding legacy directory duplicates)
    const rawExistingDevotees = await Devotee.find({
      status: { $ne: 'Pending Approval' }
    }).select('_id customId name +initiatedName email phone dob address residence batch dept careGroup facilitator mentor roles history batchRole appointment status createdAt morningAttendance').lean();
    const dupCandidates = rawExistingDevotees.filter(isLegacyMorningCopy);
    const linkedIds = new Set(dupCandidates.length
      ? (await User.find({ devotee: { $in: dupCandidates.map(d => d._id) } }).distinct('devotee')).map(String)
      : []);
    const dupCopies = getDirectoryDuplicateMap(rawExistingDevotees, linkedIds);
    const existingDevotees = rawExistingDevotees.filter(ex => !dupCopies.has(String(ex._id)));

    const attachMatches = (applicant, currentDevId) => {
      if (!applicant.name && !applicant.initiatedName) return { suggestedMatch: null, similarMatches: [] };
      const scored = [];
      for (const ex of existingDevotees) {
        if (currentDevId && String(ex._id) === String(currentDevId)) continue;
        const score = scoreProfileNames(applicant, ex);
        if (score >= 0.45) {
          scored.push({
            id: ex.customId || String(ex._id),
            _id: String(ex._id),
            name: ex.name,
            initiatedName: ex.initiatedName || '',
            email: ex.email || '',
            phone: ex.phone || '',
            batch: ex.batch ? String(ex.batch) : '',
            score
          });
        }
      }
      scored.sort((a, b) => b.score - a.score);
      const top = scored.slice(0, 5);
      const best = top[0] && top[0].score >= 0.55 ? top[0] : null;
      return { suggestedMatch: best, similarMatches: top };
    };

    const seenDevoteeIds = new Set(pendingUsers.map(u => u.devotee?._id?.toString()).filter(Boolean));
    const seenEmails = new Set(pendingUsers.map(u => (u.email || u.devotee?.email || '').toLowerCase().trim()).filter(Boolean));

    const results = pendingUsers.map(u => {
      const devName = u.devotee?.name || u.username;
      const matches = attachMatches({name:devName, initiatedName:u.devotee?.initiatedName}, u.devotee?._id);
      return {
        userId: u._id,
        username: u.username,
        email: u.email,
        avatar: u.avatar,
        approvalStatus: u.approvalStatus,
        createdAt: u.createdAt,
        devotee: u.devotee,
        ...matches
      };
    });

    // Add any devotee records with status Pending Approval that aren't already represented
    for (const d of pendingDevotees) {
      const devIdStr = d._id?.toString();
      const devEmail = (d.email || '').toLowerCase().trim();
      if (!seenDevoteeIds.has(devIdStr) && (!devEmail || !seenEmails.has(devEmail))) {
        const matches = attachMatches(d, devIdStr);
        results.push({
          userId: null,
          username: d.email?.split('@')[0] || d.name,
          email: d.email,
          avatar: '',
          approvalStatus: 'pending_approval',
          createdAt: d.createdAt,
          devotee: d,
          ...matches
        });
      }
    }

    res.json({
      success: true,
      count: results.length,
      data: results
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * @route   POST /api/auth/approve-devotee/:id
 * @desc    Approve a pending devotee (by devotee ID or user ID), optionally linking to an existing profile
 * @access  Private (Admin / Area Leader)
 */
router.post('/approve-devotee/:id', protect, requireAdminOrAreaLeader, async (req, res) => {
  try {
    const targetId = req.params.id;
    const { batch, dept, role, deptDuty, leadBatch, batchDuty, linkToDevoteeId, exactName } = req.body || {};

    // Find pending devotee by _id or customId
    let devotee = await Devotee.findOne({
      $or: [
        { _id: targetId.match(/^[0-9a-fA-F]{24}$/) ? targetId : null },
        { customId: targetId }
      ].filter(x => Object.values(x)[0] !== null)
    }).select('+initiatedName');

    let user = await User.findOne({
      $or: [
        { _id: targetId.match(/^[0-9a-fA-F]{24}$/) ? targetId : null },
        { devotee: devotee?._id },
        ...(devotee?.email ? [{ email: devotee.email }] : [])
      ].filter(x => Object.values(x)[0] !== null)
    });

    if (!devotee && user?.devotee) {
      devotee = await Devotee.findById(user.devotee).select('+initiatedName');
    }

    if (!devotee && !user) {
      return res.status(404).json({ success: false, message: 'Devotee / User not found' });
    }

    const newRoles = ['dept_head', 'preaching_coord', 'preaching_manager'];
    if (role && !newRoles.includes(role)) return res.status(400).json({success:false,message:'Choose a listed approval role.'});
    if (role && (!user || user.approvalStatus !== 'pending_approval' || user.active === false || user.role !== 'devotee')) {
      return res.status(409).json({success:false,message:'Use Admin Users to change the role of an existing account.'});
    }
    const refs = raw => {
      if (typeof raw !== 'string' || !raw.trim() || raw.length > 160) return null;
      const value=raw.trim();
      return {$or:[...(mongoose.Types.ObjectId.isValid(value)?[{_id:value}]:[]),{customId:value}]};
    };
    let scope = null;
    if (role === 'dept_head' || role === 'preaching_coord') {
      const isDept = role === 'dept_head';
      const Model = isDept ? require('../models/Department') : Batch;
      const duty = isDept ? deptDuty : batchDuty;
      const slot = isDept && duty === 'coordinator' ? 'head' : duty;
      const ref = refs(isDept ? dept : leadBatch);
      if (!ref || !(isDept ? ['head','incharge'] : ['coordinator','incharge']).includes(slot)) {
        return res.status(400).json({success:false,message:isDept?'Choose a department and responsibility.':'Choose a batch and responsibility.'});
      }
      const record = await Model.findOne(ref);
      if (!record || record.status !== 'Active') return res.status(400).json({success:false,message:'Choose an active department or batch.'});
      scope = {Model, slot, record, isDept, duty};
    }

    let mergedFromId = null;
    let linkedExisting = false;
    let pendingToRemove = null;
    let selectedBatch = null;
    if (batch !== undefined && batch !== null && batch !== '') {
      if (typeof batch !== 'string' || !batch.trim() || batch.length > 160) return res.status(400).json({ success: false, message: 'Choose a valid batch.' });
      const value = batch.trim();
      const aliases = [{ customId: value }, { name: value }];
      if (mongoose.Types.ObjectId.isValid(value)) aliases.unshift({ _id: value });
      selectedBatch = await Batch.findOne({ $or: aliases });
      if (!selectedBatch) return res.status(400).json({ success: false, message: 'That batch no longer exists. Choose another batch.' });
      if (!devotee && (!linkToDevoteeId || linkToDevoteeId === 'new')) return res.status(409).json({ success: false, message: 'This applicant has no profile to assign to a batch yet.' });
    }

    // Optional: Link & merge into an existing devotee profile in the database
    if (linkToDevoteeId && String(linkToDevoteeId).trim() && String(linkToDevoteeId) !== 'new') {
      const linkStr = String(linkToDevoteeId).trim();
      const existingTarget = await Devotee.findOne({
        $or: [
          { _id: linkStr.match(/^[0-9a-fA-F]{24}$/) ? linkStr : null },
          { customId: linkStr }
        ].filter(x => Object.values(x)[0] !== null)
      }).select('+initiatedName');

      if (!existingTarget) {
        return res.status(404).json({ success: false, message: 'Selected existing devotee profile not found' });
      }

      if (!devotee || existingTarget._id.toString() !== devotee._id.toString()) {
        const pendingDoc = devotee;
        if (existingTarget.status === 'Pending Approval' || existingTarget.status === 'Inactive') {
          return res.status(409).json({ success: false, message: 'Select an active, confirmed existing devotee profile.' });
        }
        const alreadyLinked = await User.findOne({ devotee: existingTarget._id, approvalStatus: 'approved' });
        if (alreadyLinked && String(alreadyLinked._id) !== String(user?._id || '')) {
          return res.status(409).json({ success: false, message: 'This profile already has an approved account. Ask the devotee to use that account.' });
        }
        linkedExisting = true;
        if (!existingTarget.initiatedName && pendingDoc?.initiatedName) existingTarget.initiatedName = pendingDoc.initiatedName;
        existingTarget.status = 'Active';

        if (pendingDoc) {
          if (pendingDoc.email) existingTarget.email = pendingDoc.email;
          if (pendingDoc.phone) existingTarget.phone = pendingDoc.phone;
          if (pendingDoc.gender) existingTarget.gender = pendingDoc.gender;
          if (pendingDoc.dob) existingTarget.dob = pendingDoc.dob;
          if (pendingDoc.address) existingTarget.address = pendingDoc.address;
          if (pendingDoc.residence) existingTarget.residence = pendingDoc.residence;
          if (pendingDoc.emergency) existingTarget.emergency = pendingDoc.emergency;
          if (pendingDoc.demographicCategory) existingTarget.demographicCategory = pendingDoc.demographicCategory;
          if (pendingDoc.org) existingTarget.org = pendingDoc.org;
          if (pendingDoc.occupation) existingTarget.occupation = pendingDoc.occupation;
          if (pendingDoc.highestEducation) existingTarget.highestEducation = pendingDoc.highestEducation;
          if (pendingDoc.presentStudiesOrJob) existingTarget.presentStudiesOrJob = pendingDoc.presentStudiesOrJob;
          if (pendingDoc.morningStandardTime) existingTarget.morningStandardTime = pendingDoc.morningStandardTime;
          if (Array.isArray(pendingDoc.skills) && pendingDoc.skills.length) existingTarget.skills = pendingDoc.skills;
          if (pendingDoc.sadhana) {
            if (!existingTarget.sadhana) existingTarget.sadhana = {};
            if (typeof pendingDoc.sadhana.rounds === 'number' && pendingDoc.sadhana.rounds > 0) {
              existingTarget.sadhana.rounds = pendingDoc.sadhana.rounds;
              existingTarget.sadhana.lastReported = new Date();
            }
            if (pendingDoc.sadhana.readingBook) existingTarget.sadhana.readingBook = pendingDoc.sadhana.readingBook;
          }
          mergedFromId = pendingDoc.customId || pendingDoc._id.toString();
        }

        devotee = existingTarget;

        if (pendingDoc && pendingDoc._id.toString() !== existingTarget._id.toString()) {
          pendingToRemove = pendingDoc._id;
        }
      }
    }

    if (scope) {
      if (!devotee) return res.status(409).json({success:false,message:'Link a devotee profile before assigning this role.'});
      const current = scope.record[scope.slot];
      const canonicalId = String(devotee._id);
      const currentId = String(current?._id || current || '');
      if (currentId && currentId !== canonicalId && currentId !== String(devotee.customId || '')) {
        return res.status(409).json({success:false,message:'This responsibility is already assigned. Change it in the department or batch first.'});
      }
      const storedId = scope.isDept && scope.slot === 'incharge' ? canonicalId : devotee._id;
      const patch = {$set:{[scope.slot]:storedId}};
      if (!scope.isDept) patch.$inc = {revision:1};
      const filter = {_id:scope.record._id,status:'Active',[scope.slot]:current==null?null:current};
      if (!(await scope.Model.updateOne(filter,patch)).matchedCount) {
        return res.status(409).json({success:false,message:'The assignment changed. Reload and try again.'});
      }
    }

    const ensurePrSuffix = (raw) => {
      const n = String(raw || '').trim();
      if (!n) return n;
      if (/\bpr\.?$/i.test(n)) return n;
      return `${n} Pr`;
    };

    if (devotee) {
      if (!linkedExisting && exactName && String(exactName).trim()) {
        devotee.name = ensurePrSuffix(exactName);
      } else if (!linkedExisting && devotee.name) {
        devotee.name = ensurePrSuffix(devotee.name);
      }
      devotee.status = 'Active';
      if (selectedBatch && String(devotee.batch || '') !== String(selectedBatch._id)) {
        const prior = devotee.batch ? await Batch.findById(devotee.batch) : null;
        devotee.batch = selectedBatch._id;
        devotee.level = selectedBatch.level;
        devotee.history = devotee.history || [];
        devotee.history.push({ type: 'Batch', from: prior?.name || '-', to: selectedBatch.name, date: new Date() });
      }
      if (scope?.isDept) {
        devotee.dept = scope.record._id;
        devotee.appointment = {head:'Department Head', coordinator:'Department Coordinator', incharge:'Department In-charge'}[scope.duty];
      } else if (role === 'preaching_coord' || role === 'preaching_manager') {
        devotee.appointment = role === 'preaching_manager' ? 'Preaching Manager' : 'Preaching Coordinator';
      } else if (dept && !role) {
        if (mongoose.Types.ObjectId.isValid(dept)) {
          devotee.dept = dept;
        } else {
          try {
            const Department = require('../models/Department');
            const foundDept = await Department.findOne({ $or: [{ customId: dept }, { name: dept }] });
            if (foundDept) devotee.dept = foundDept._id;
          } catch (_) {}
        }
      }
      await devotee.save();
    }

    if (user) {
      if (devotee) {
        user.devotee = devotee._id;
        if (devotee.name) user.username = devotee.name;
      } else if (user.username) {
        user.username = ensurePrSuffix(user.username);
      }
      user.approvalStatus = 'approved';
      user.profileCompleted = true;
      user.approvedBy = req.user._id;
      user.approvedAt = new Date();
      if (role) {
        user.role = role;
      } else if (devotee && user.role === 'devotee') {
        const appt = (devotee.appointment || '').toLowerCase();
        const bRole = (devotee.batchRole || '').toLowerCase();
        if (appt.includes('area leader')) user.role = 'area_leader';
        else if (appt.includes('overall coordinator') || appt === 'coordinator') user.role = 'coordinator';
        else if (appt.includes('preaching manager')) user.role = 'preaching_manager';
        else if (appt.includes('care manager')) user.role = 'care_manager';
        else if (appt.includes('internal manager')) user.role = 'internal_manager';
        else if (appt.includes('department head') || appt.includes('dept head') || appt.includes('department coordinator') || appt.includes('department in-charge')) user.role = 'dept_head';
        else if (appt.includes('preaching coordinator') || bRole === 'coordinator') user.role = 'preaching_coord';
        else if (appt.includes('facilitator') || devotee.isFacilitator) user.role = 'facilitator';
      }
      await user.save();
    }
    if (pendingToRemove) await Devotee.deleteOne({ _id: pendingToRemove });

    res.json({
      success: true,
      message: `Devotee ${devotee?.name || user?.username} has been approved successfully!`,
      devotee,
      user,
      mergedFromId
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * @route   POST /api/auth/reject-devotee/:id
 * @desc    Reject a pending devotee registration
 * @access  Private (Admin / Area Leader)
 */
router.post('/reject-devotee/:id', protect, requireAdminOrAreaLeader, async (req, res) => {
  try {
    const targetId = req.params.id;
    const { reason } = req.body;

    let devotee = await Devotee.findOne({
      $or: [
        { _id: targetId.match(/^[0-9a-fA-F]{24}$/) ? targetId : null },
        { customId: targetId }
      ].filter(x => Object.values(x)[0] !== null)
    });

    let user = await User.findOne({
      $or: [
        { _id: targetId.match(/^[0-9a-fA-F]{24}$/) ? targetId : null },
        { devotee: devotee?._id },
        ...(devotee?.email ? [{ email: devotee.email }] : [])
      ].filter(x => Object.values(x)[0] !== null)
    });

    if (devotee) {
      devotee.status = 'Inactive';
      await devotee.save();
    }

    if (user) {
      user.approvalStatus = 'rejected';
      user.rejectionReason = reason || 'Registration declined by Area Leader';
      await user.save();
    }

    res.json({
      success: true,
      message: `Registration for ${devotee?.name || user?.username} has been rejected.`,
      devotee,
      user
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
