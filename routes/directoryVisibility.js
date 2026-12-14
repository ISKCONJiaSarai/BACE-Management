// Reconcile a known repeated Dec 14 fingerprint import without deleting records or references.
// This is intentionally not a global "one person per name" rule.
const importMinutes=new Set(['04:27','04:28','04:29','05:52','06:14']);
const idOf=row=>String(row._id);
const normalizedName=name=>String(name||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
function isLegacyMorningCopy(row){
  const created=new Date(row.createdAt);
  if(!Number.isFinite(created.getTime()))return false;
  const stamp=created.toISOString();
  return stamp.startsWith('2026-12-14T') && importMinutes.has(stamp.slice(11,16)) &&
    /^d_[a-z0-9]{6}$/i.test(row.customId||'') && row.appointment==='Devotee';
}
const strongIdentity=(row,linked)=>linked.has(idOf(row)) ||
  ['email','phone','dob','address','residence','batch','dept','careGroup','facilitator','mentor'].some(k=>!!row[k]) ||
  (row.roles||[]).some(x=>x && String(x).toLowerCase()!=='devotee') ||
  (row.history||[]).length>0;
function getDirectoryDuplicateMap(rows,linked=new Set()){
  const groups=new Map(),copies=new Map();
  for(const row of rows){
    const name=normalizedName(row.name);
    if(!name)continue;
    if(!groups.has(name))groups.set(name,[]);
    groups.get(name).push(row);
  }
  for(const sameName of groups.values()){
    if(sameName.length<2)continue;
    const flagged=sameName.filter(isLegacyMorningCopy);
    // Require multiple rows from the observed import pattern. Leave all other identities alone.
    if(flagged.length<2)continue;
    const primaryCandidates=sameName.filter(row=>!isLegacyMorningCopy(row)||strongIdentity(row,linked));
    if(primaryCandidates.length>1)continue;
    const primary=primaryCandidates[0]||[...flagged].sort((a,b)=>
      (b.morningAttendance?.presentCount||0)-(a.morningAttendance?.presentCount||0) ||
      new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime() || idOf(a).localeCompare(idOf(b)))[0];
    for(const row of flagged)if(idOf(row)!==idOf(primary) && !strongIdentity(row,linked))copies.set(idOf(row),idOf(primary));
  }
  return copies;
}
module.exports={getDirectoryDuplicateMap,isLegacyMorningCopy};
