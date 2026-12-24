const mongoose = require('mongoose');
const { Devotee, User, Attendance, Followup, Batch } = require('../models');

const STATUS_RANK = { Present: 4, Late: 3, Excused: 2, Absent: 1 };

async function mergeSumitProfiles() {
  try {
    const candidates = await Devotee.find({
      $nor: [{customId:/^d_email_/,status:'Pending Approval'}],
      name: { $regex: /^\s*(?:hg\s+)?sumit(?:\s+kothe)?(?:\s+(?:pr\.?|prabhu|ji|das))?\s*$/i }
    }).sort({ createdAt: 1 });

    const allMatches = [...new Map(candidates.map(d => [d._id.toString(), d])).values()];
    if (allMatches.length === 0) {
      await cleanupSumitInRosters();
      return { merged: false, reason: 'No Sumit profiles found', count: 0 };
    }

    // Prefer the record linked to an active User, or with email/batch, or oldest
    const linkedUsers = await User.find({ devotee: { $in: allMatches.map(d => d._id) } }).lean();
    const linkedIds = new Set(linkedUsers.map(u => u.devotee.toString()));
    allMatches.sort((a, b) => {
      const aScore = (linkedIds.has(a._id.toString()) ? 4 : 0) + (a.email ? 2 : 0) + (a.batch ? 1 : 0);
      const bScore = (linkedIds.has(b._id.toString()) ? 4 : 0) + (b.email ? 2 : 0) + (b.batch ? 1 : 0);
      return bScore - aScore;
    });

    const primary = allMatches[0];
    const secondaries = allMatches.slice(1);
    const primaryObjId = primary._id;
    const primaryKey = primary.customId || primary._id.toString();
    const primaryKeys = new Set([primary._id.toString(), primary.customId].filter(Boolean));

    const fillFields = [
      'email', 'phone', 'gender', 'dob', 'address', 'residence', 'emergency',
      'demographicCategory', 'org', 'occupation', 'highestEducation', 'presentStudiesOrJob',
      'morningStandardTime', 'batch', 'dept', 'careGroup', 'facilitator', 'mentor',
      'appointment', 'batchRole', 'membershipStart'
    ];

    for (const sec of secondaries) {
      for (const f of fillFields) {
        if (!primary[f] && sec[f]) primary[f] = sec[f];
      }
      if (sec.isFacilitator) primary.isFacilitator = true;
      if (Array.isArray(sec.skills) && sec.skills.length) {
        primary.skills = [...new Set([...(primary.skills || []), ...sec.skills])];
      }
      if (Array.isArray(sec.history) && sec.history.length) {
        primary.history = [...(primary.history || []), ...sec.history];
      }
      if (Array.isArray(sec.timeline) && sec.timeline.length) {
        primary.timeline = [...(primary.timeline || []), ...sec.timeline];
      }
      if (sec.sadhana) {
        if (!primary.sadhana) primary.sadhana = {};
        primary.sadhana.rounds = Math.max(primary.sadhana.rounds || 0, sec.sadhana.rounds || 0);
        primary.sadhana.morningProgram = Math.max(primary.sadhana.morningProgram || 0, sec.sadhana.morningProgram || 0);
        if (!primary.sadhana.readingBook && sec.sadhana.readingBook) {
          primary.sadhana.readingBook = sec.sadhana.readingBook;
        }
      }
      primary.classes = Math.max(primary.classes || 0, sec.classes || 0);
      primary.events = Math.max(primary.events || 0, sec.events || 0);
    }

    if (primary.name !== 'Sumit Kothe Pr' || primary.status !== 'Active') {
      primary.name = 'Sumit Kothe Pr';
      primary.status = 'Active';
      await primary.save();
    }

    const secObjIds = secondaries.map(s => s._id);
    const secStrIds = [...new Set(secondaries.flatMap(s => [s._id.toString(), s.customId].filter(Boolean)))];

    // 1. Re-link Users safely (avoid unique username E11000 collision)
    if (secObjIds.length > 0) {
      await User.updateMany(
        { devotee: { $in: secObjIds } },
        { $set: { devotee: primaryObjId } }
      );
    }
    const existingKotheUser = await User.findOne({ username: 'sumit kothe pr' }).lean();
    const primaryUser = await User.findOne({ devotee: primaryObjId }).sort({ createdAt: 1 });
    if (primaryUser && (!existingKotheUser || existingKotheUser._id.toString() === primaryUser._id.toString())) {
      primaryUser.username = 'sumit kothe pr';
      await primaryUser.save();
    }

    // 2. Re-link Attendance & 3-6. Merge secondary refs only if duplicates existed
    if (secObjIds.length > 0) {
      await Attendance.updateMany(
        { devotee: { $in: secObjIds } },
        { $set: { devotee: primaryObjId } }
      );

      // 3. Merge SharedBatchAttendance marks
      const SharedBatchAttendance = mongoose.models.SharedBatchAttendance;
      if (SharedBatchAttendance) {
        const sessions = await SharedBatchAttendance.find({ 'marks.devotee': { $in: secStrIds } });
        for (const sess of sessions) {
          const byDev = new Map();
          for (const m of sess.marks || []) {
            const isSec = secStrIds.includes(String(m.devotee));
            const targetId = isSec ? primaryKey : (primaryKeys.has(String(m.devotee)) ? primaryKey : String(m.devotee));
            const prev = byDev.get(targetId);
            if (!prev || (STATUS_RANK[m.status] || 0) > (STATUS_RANK[prev.status] || 0)) {
              byDev.set(targetId, { devotee: targetId, status: m.status });
            }
          }
          sess.marks = [...byDev.values()];
          sess.revision = (sess.revision || 0) + 1;
          await sess.save();
        }
      }

      // 4. Re-link BatchCallNotes
      const BatchCallNote = mongoose.models.BatchCallNote;
      if (BatchCallNote) {
        await BatchCallNote.updateMany(
          { member: { $in: secStrIds } },
          { $set: { member: primaryKey } }
        );
      }

      // 5. Re-link Followups
      await Followup.updateMany(
        { subject: { $in: secStrIds } },
        { $set: { subject: primaryKey, subjectName: 'Sumit Kothe Pr' } }
      );
      await Followup.updateMany(
        { assigned: { $in: secStrIds } },
        { $set: { assigned: primaryKey } }
      );

      // 6. Re-link Devotee facilitator/mentor refs & Batch.facilitators
      await Devotee.updateMany({ facilitator: { $in: secStrIds } }, { $set: { facilitator: primaryKey } });
      await Devotee.updateMany({ mentor: { $in: secStrIds } }, { $set: { mentor: primaryKey } });

      const batchesWithFac = await Batch.find({ facilitators: { $in: secStrIds } });
      for (const b of batchesWithFac) {
        b.facilitators = [...new Set((b.facilitators || []).map(f => (secStrIds.includes(String(f)) ? primaryKey : f)))];
        await b.save();
      }
    }

    // 6b. Always replace "Sumit Pr" in DepartmentRoster slots/weeklySlots/dressingSchedule
    await cleanupSumitInRosters();

    // 7. Delete duplicate secondary devotee docs
    if (secObjIds.length > 0) {
      await Devotee.deleteMany({ _id: { $in: secObjIds } });
    }

    console.log(`[Migration] Normalized/merged ${allMatches.length} Sumit profile(s) into "Sumit Kothe Pr" (${primaryKey}).`);
    return { merged: secObjIds.length > 0, primaryId: primaryKey, removedCount: secObjIds.length };
  } catch (err) {
    console.error('[Migration] mergeSumitProfiles failed:', err.message);
    return { merged: false, error: err.message };
  }
}

async function cleanupSumitInRosters() {
  const DepartmentRoster = mongoose.models.DepartmentRoster;
  if (!DepartmentRoster) return;
  const replaceSumit = val => {
    if (typeof val !== 'string') return val;
    return val.replace(/\bSumit\s+Pr\.?\b/gi, 'Sumit Kothe Pr');
  };
  const rosters = await DepartmentRoster.find({});
  for (const r of rosters) {
    let changed = false;
    for (const field of ['weeklySlots', 'slots']) {
      const mapObj = r[field];
      if (!mapObj || typeof mapObj !== 'object') continue;
      for (const k1 of Object.keys(mapObj)) {
        const inner = mapObj[k1];
        if (!inner || typeof inner !== 'object') continue;
        for (const sId of Object.keys(inner)) {
          const slot = inner[sId];
          if (slot && typeof slot.devotees === 'string') {
            const updated = replaceSumit(slot.devotees);
            if (updated !== slot.devotees) {
              slot.devotees = updated;
              changed = true;
            }
          }
          if (slot && Array.isArray(slot.devOutcomes)) {
            slot.devOutcomes.forEach(o => {
              if (o && typeof o.orig === 'string') {
                const u1 = replaceSumit(o.orig);
                if (u1 !== o.orig) { o.orig = u1; changed = true; }
              }
              if (o && typeof o.sub === 'string') {
                const u2 = replaceSumit(o.sub);
                if (u2 !== o.sub) { o.sub = u2; changed = true; }
              }
            });
          }
        }
      }
    }
    if (Array.isArray(r.dressingSchedule)) {
      r.dressingSchedule.forEach(item => {
        if (!item || typeof item !== 'object') return;
        for (const k of Object.keys(item)) {
          if (typeof item[k] === 'string') {
            const upd = replaceSumit(item[k]);
            if (upd !== item[k]) {
              item[k] = upd;
              changed = true;
            }
          }
        }
      });
    }
    if (changed) {
      r.markModified('weeklySlots');
      r.markModified('slots');
      r.markModified('dressingSchedule');
      await r.save();
    }
  }
}

module.exports = { mergeSumitProfiles };
