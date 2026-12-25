const express = require('express');
const router = express.Router();
const { DepartmentRoster, Department } = require('../models');
const { protect, getAdminEmails, isBaceAdminEmail, isSuryaEmail } = require('../middleware/auth');

const cleaning = require('../public/cleaning-roster');
const cleaningServices = cleaning.services.map(s => ({...s}));

function cleanRosterView(doc) {
  if (!doc || doc.deptKey !== 'cleaning') return doc;
  const raw = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {...raw, ...cleaning.normalize(raw)};
}

async function ensureCleaningServices(doc) {
  if (doc && JSON.stringify(doc.services) !== JSON.stringify(cleaningServices)) {
    await DepartmentRoster.updateOne({ _id: doc._id }, { $set: { services: cleaningServices } });
  }
}

const VALID_DEPTS = new Set(['deity', 'cleaning']);

const leadershipRoles = new Set(['admin','area_leader','counsellor','co_director','assistant_director','internal_manager','coordinator']);
const roleLabels = {'area leader':'area_leader', counsellor:'counsellor', 'internal manager':'internal_manager', coordinator:'coordinator', 'department head':'dept_head'};
const ids = (...list) => new Set(list.filter(Boolean).map(v => String(v._id || v)));
async function canWriteRoster(user, devotee, key) {
  if (!user || user.active === false || user.approvalStatus !== 'approved' || user.profileCompleted !== true) return false;
  const email = String(user.email || '').toLowerCase().trim();
  const roles = [user.role, ...(user.roles || []).filter(r=>!['admin','co_director','assistant_director'].includes(r)), ...(devotee?.roles || []).filter(r=>!['admin','co_director','assistant_director'].includes(r))];
  for(const label of [...(devotee?.appointments || []), ...String(devotee?.appointment || '').split(/[,;\/·]/)]) roles.push(roleLabels[String(label).toLowerCase().trim()]);
  if (roles.some(role => leadershipRoles.has(role)) || isSuryaEmail(email) || isBaceAdminEmail(email) || getAdminEmails().includes(email)) return true;
  const dept = await Department.findOne({ status:'Active', $or:[{customId:key==='deity'?'dp3':'dp8'},{module:key}] }).lean();
  if (!dept || !devotee) return false;
  const personIds = ids(devotee._id, devotee.customId);
  return [dept.head,dept.incharge].some(v=>v&&personIds.has(String(v._id || v))) ||
    (roles.includes('dept_head') && !!devotee.dept && ids(dept._id,dept.customId).has(String(devotee.dept._id || devotee.dept)));
}

router.use('/:deptKey', (req,res,next)=>{
  if (!['PUT','POST','PATCH'].includes(req.method)) return next();
  if (!VALID_DEPTS.has(req.params.deptKey)) return res.status(400).json({success:false,message:'Invalid department'});
  if (!process.env.JWT_SECRET) return res.status(503).json({success:false,message:'Roster editing is unavailable'});
  return protect(req,res,()=>{
    canWriteRoster(req.user,req.devotee,req.params.deptKey).then(allowed=>{
      if (!allowed) return res.status(403).json({success:false,message:'Only authorized department staff can edit seva'});
      next();
    }).catch(next);
  });
});
function getDayKey(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] || 'Mon';
}

// @route   GET /api/rosters
// @desc    Get all department rosters (deity & cleaning) from MongoDB
router.get('/', async (req, res) => {
  try {
    const rosters = await DepartmentRoster.find({ deptKey: { $in: ['deity', 'cleaning'] } });
    await ensureCleaningServices(rosters.find(r => r.deptKey === 'cleaning'));
    res.json({
      success: true,
      rosters: rosters.map(cleanRosterView)
    });
  } catch (err) {
    console.error('Error fetching rosters:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   GET /api/rosters/:deptKey
// @desc    Get a single department roster from MongoDB
router.get('/:deptKey', async (req, res) => {
  try {
    const { deptKey } = req.params;
    if (!VALID_DEPTS.has(deptKey)) {
      return res.status(400).json({ success: false, message: 'Invalid department key' });
    }
    const roster = await DepartmentRoster.findOne({ deptKey });
    if (deptKey === 'cleaning') await ensureCleaningServices(roster);
    res.json({
      success: true,
      roster: cleanRosterView(roster) || null
    });
  } catch (err) {
    console.error('Error fetching roster:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   PUT /api/rosters/:deptKey
// @desc    Upsert full department roster (weeklySlots, slots, services, dressingSchedule)
async function upsertRosterHandler(req, res) {
  try {
    const { deptKey } = req.params;
    if (!VALID_DEPTS.has(deptKey)) {
      return res.status(400).json({ success: false, message: 'Invalid department key' });
    }

    const { services, weeklySlots, slots, dressingSchedule } = req.body || {};
    const updateData = { deptKey };
    if (Array.isArray(services)) updateData.services = services;
    if (weeklySlots && typeof weeklySlots === 'object') updateData.weeklySlots = weeklySlots;
    if (slots && typeof slots === 'object') updateData.slots = slots;
    if (Array.isArray(dressingSchedule)) updateData.dressingSchedule = dressingSchedule;

    if (deptKey === 'cleaning') {
      const canonical = cleaning.normalize(updateData);
      updateData.services = canonical.services;
      if (updateData.weeklySlots) updateData.weeklySlots = canonical.weeklySlots;
      if (updateData.slots) updateData.slots = canonical.slots;
    }
    // A bulk save must not overwrite previously recorded days from another browser.
    // Past-date corrections use the authenticated single-slot PATCH.
    if (updateData.slots) {
      const today = new Date(Date.now()+19800000).toISOString().slice(0,10);
      for (const [date,row] of Object.entries(updateData.slots)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date<today || !row || typeof row!=='object') continue;
        for (const [id,slot] of Object.entries(row)) {
          if (/^[a-zA-Z0-9_:-]{1,120}$/.test(id) && !['__proto__','constructor','prototype'].includes(id)) updateData['slots.'+date+'.'+id]=slot;
        }
      }
      delete updateData.slots;
    }

    const doc = await DepartmentRoster.findOneAndUpdate(
      { deptKey },
      { $set: updateData },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.json({
      success: true,
      roster: cleanRosterView(doc)
    });
  } catch (err) {
    console.error('Error saving roster:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

router.put('/:deptKey', upsertRosterHandler);
router.post('/:deptKey', upsertRosterHandler);

// @route   PATCH /api/rosters/:deptKey/weekly
// @desc    Update a single weekly master slot and reflect on non-overridden daily slots
router.patch('/:deptKey/weekly', async (req, res) => {
  try {
    const { deptKey } = req.params;
    if (!VALID_DEPTS.has(deptKey)) {
      return res.status(400).json({ success: false, message: 'Invalid department key' });
    }
    const { dayKey, serviceId, devotees, time, western, indian } = req.body || {};
    if (!dayKey || !serviceId) {
      return res.status(400).json({ success: false, message: 'dayKey and serviceId are required' });
    }

    const doc = await DepartmentRoster.findOne({ deptKey });
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Roster not found' });
    }

    if (deptKey === 'cleaning' && !(cleaning.days.includes(dayKey) && (cleaning.dailyIds.has(serviceId) || (dayKey === 'Sun' && serviceId === cleaning.sundayId)))) {
      return res.status(400).json({ success: false, message: 'Invalid cleaning service for this day' });
    }
    const weeklySlots = doc.weeklySlots || {};
    if (!weeklySlots[dayKey]) weeklySlots[dayKey] = {};
    const existing = weeklySlots[dayKey][serviceId] || {};
    weeklySlots[dayKey][serviceId] = {
      ...existing,
      devotees: devotees !== undefined ? devotees : (existing.devotees || ''),
      time: time !== undefined ? time : (existing.time || '')
    };

    if (deptKey === 'cleaning') {
      if (serviceId === cleaning.sundayId) weeklySlots.Sun[serviceId] = { western: typeof western === 'string' ? western.trim() : existing.western || '', indian: typeof indian === 'string' ? indian.trim() : existing.indian || '' };
      else weeklySlots[dayKey][serviceId].time = cleaning.time;
    }
    const slots = doc.slots || {};
    if (deptKey === 'cleaning') cleaning.syncDaily({slots, weeklySlots}, dayKey, serviceId, new Date(Date.now() + 19800000).toISOString().slice(0,10));
    else Object.keys(slots).forEach(dateStr => {
      if (dateStr >= new Date(Date.now()+19800000).toISOString().slice(0,10) && getDayKey(dateStr) === dayKey && slots[dateStr]?.[serviceId] && !slots[dateStr][serviceId].isDailyOverride && !slots[dateStr][serviceId].markedExplicitly) {
        slots[dateStr][serviceId].devotees = weeklySlots[dayKey][serviceId].devotees;
        if (weeklySlots[dayKey][serviceId].time) {
          slots[dateStr][serviceId].time = weeklySlots[dayKey][serviceId].time;
        }
      }
    });

    const updated = await DepartmentRoster.findOneAndUpdate(
      { deptKey },
      { $set: { weeklySlots, slots } },
      { new: true }
    );

    res.json({ success: true, roster: cleanRosterView(updated) });
  } catch (err) {
    console.error('Error updating weekly slot:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// @route   PATCH /api/rosters/:deptKey/daily
// @desc    Update a single daily slot without modifying weeklySlots
router.patch('/:deptKey/daily', async (req, res) => {
  try {
    const { deptKey } = req.params;
    if (!VALID_DEPTS.has(deptKey)) {
      return res.status(400).json({ success: false, message: 'Invalid department key' });
    }
    const {dateStr,serviceId,devotees,time,status,devOutcomes}=req.body || {};
    const today=new Date(Date.now()+19800000).toISOString().slice(0,10);
    const deityThrough=new Date(Date.parse(today+'T00:00:00Z')+2*86400000).toISOString().slice(0,10);
    const upcoming=deptKey==='deity' && dateStr>today && dateStr<=deityThrough;
    const parsed=typeof dateStr==='string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) && Date.parse(dateStr+'T00:00:00Z');
    if (parsed===false || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0,10)!==dateStr ||
        (dateStr>today && (!upcoming || status!=='pending' || !Array.isArray(devOutcomes) || devOutcomes.length)) || typeof serviceId!=='string' || !/^[a-zA-Z0-9_:-]{1,120}$/.test(serviceId) ||
        !['pending','done','missed','partial'].includes(status) || typeof devotees!=='string' || devotees.length>600 ||
        (time!==undefined && (typeof time!=='string' || time.length>30))) {
      return res.status(400).json({success:false,message:'Choose a valid daily seva date and status. Future Deity assignments may be edited up to two days ahead, without marking completion.'});
    }
    if (!Array.isArray(devOutcomes) || devOutcomes.length>2 || devOutcomes.some(o=>!o || typeof o.orig!=='string' ||
      !o.orig.trim() || o.orig.length>160 || !['pending','done','missed'].includes(o.status) || typeof o.sub!=='string' ||
      o.sub.length>160 || (o.status!=='missed' && !!o.sub))) {
      return res.status(400).json({success:false,message:'Invalid devotee outcome.'});
    }
    const doc=await DepartmentRoster.findOne({deptKey}).lean();
    if (!doc) return res.status(404).json({success:false,message:'Roster not found.'});
    const toilet=deptKey==='cleaning' && cleaning.sundayById.has(serviceId);
    const dressing=deptKey==='deity' && serviceId.startsWith('dress:');
    const saved=doc.slots?.[dateStr]?.[serviceId];
    const planned=dressing && doc.dressingSchedule?.find(x=>'dress:'+x.id===serviceId && x.date===dateStr);
    const eligible=deptKey==='cleaning'
      ? (toilet ? cleaning.dayKey(dateStr)==='Sun' && !!cleaning.dailySlot(doc,dateStr,serviceId,today)?.devotees : cleaning.dailyIds.has(serviceId))
      : (dressing ? !!planned?.devotees || (!!planned && !!saved?.devotees) : doc.services?.some(s=>s.id===serviceId) || /^d[1-8]$/.test(serviceId));
    if (!eligible) return res.status(400).json({success:false,message:'This seva is not scheduled for that date.'});
    const slot={...saved,devotees:devotees.trim(),time:deptKey==='cleaning'?(toilet?'':cleaning.time):(time??saved?.time??''),
      status,isDailyOverride:true,markedExplicitly:!upcoming};
    if (devOutcomes.length) slot.devOutcomes=devOutcomes.map(({orig,status,sub})=>({orig:orig.trim(),status,sub:sub.trim()}));
    else delete slot.devOutcomes;
    const field='slots.'+dateStr+'.'+serviceId;
    const updated=await DepartmentRoster.findOneAndUpdate({deptKey},{$set:{[field]:slot}},{new:true});
    if (!updated) return res.status(404).json({success:false,message:'Roster not found.'});
    res.json({success:true,slot,roster:cleanRosterView(updated)});
  } catch (err) {
    console.error('Error updating daily slot:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
