(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BaceCleaningRoster = factory();
})(typeof globalThis === 'object' ? globalThis : this, function() {
  'use strict';
  const time = '09:00 PM';
  const sundayId = 'clean-sunday-toilets';
  const services = Object.freeze([
    { id: 'clean-gallery-kitchen', name: 'Gallery + Kitchen Front', time, sort: 1 },
    { id: 'clean-basin-kitchen', name: 'Basin + Kitchen Front', time, sort: 2 },
    { id: 'clean-prasadam-toilet-gallery', name: 'Prasadam Area + Toilet Gallery', time, sort: 3 }
  ].map(Object.freeze));
  const sunday = Object.freeze({ id: sundayId, name: 'Toilet Cleaning', time: '', sort: 4, weeklyOnly: true });
  const sundayDaily = Object.freeze([{ id: 'clean-sunday-western', name: 'Western Toilet Cleaning', field: 'western', time: '' }, { id: 'clean-sunday-indian', name: 'Indian Toilet Cleaning', field: 'indian', time: '' }].map(Object.freeze));
  const sundayById = new Map(sundayDaily.map(x => [x.id, x]));
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dailyIds = new Set(services.map(s => s.id));
  const dayKey = date => days[new Date(date + 'T12:00:00Z').getUTCDay()];
  const text = value => typeof value === 'string' ? value.trim() : '';
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const entries = value => object(value) ? Object.entries(value) : [];
  const isRecorded = slot => !!slot && (slot.markedExplicitly || slot.status === 'done' || slot.status === 'missed');
  function sanitizeSlot(slot) {
    return { ...slot, time };
  }
  function normalize(roster) {
    const weeklySlots = {};
    for (const day of days) {
      weeklySlots[day] = {};
      for (const [id, slot] of entries(roster?.weeklySlots?.[day])) {
        if (!object(slot)) continue;
        if (dailyIds.has(id)) weeklySlots[day][id] = sanitizeSlot(slot);
        else if (day === 'Sun' && id === sundayId) weeklySlots[day][id] = { western: text(slot.western), indian: text(slot.indian) };
      }
    }
    const slots = {};
    for (const [date, row] of entries(roster?.slots)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const active = Object.fromEntries(entries(row).filter(([id, slot]) => (dailyIds.has(id) || (dayKey(date) === 'Sun' && sundayById.has(id))) && object(slot)).map(([id, slot]) => [id, sundayById.has(id) ? {...slot, time: ''} : sanitizeSlot(slot)]));
      if (Object.keys(active).length) slots[date] = active;
    }
    return { services: services.map(s => ({ ...s })), weeklySlots, slots, dressingSchedule: [] };
  }
  function sundayAssignments(roster) {
    const slot = roster?.weeklySlots?.Sun?.[sundayId];
    return { western: text(slot?.western), indian: text(slot?.indian) };
  }
  function sundayLines(roster) {
    const { western, indian } = sundayAssignments(roster);
    return [`Western: ${western || 'Unassigned'}`, `Indian: ${indian || 'Unassigned'}`];
  }
  function dailySlot(roster, date, id, today = date) {
    const daily = roster.slots?.[date]?.[id];
    const toilet = sundayById.get(id);
    if (toilet) {
      if (dayKey(date) !== 'Sun') return null;
      if (daily && (date < today || daily.isDailyOverride || isRecorded(daily))) return daily;
      return { time: '', devotees: date < today ? '' : sundayAssignments(roster)[toilet.field], status: 'pending', isDailyOverride: false };
    }
    if (daily && (daily.isDailyOverride || isRecorded(daily) || date < today)) return sanitizeSlot(daily);
    const weekly = roster.weeklySlots?.[dayKey(date)]?.[id];
    return { ...daily, time, devotees: date < today ? '' : text(weekly?.devotees), status: 'pending', isDailyOverride: false };
  }
  function syncDaily(roster, day, id, today) {
    if (!dailyIds.has(id)) return;
    for (const [date, row] of entries(roster.slots)) {
      const slot = row?.[id];
      if (!slot || date < today || dayKey(date) !== day || isRecorded(slot)) continue;
      row[id] = { ...slot, devotees: text(roster.weeklySlots?.[day]?.[id]?.devotees), time, isDailyOverride: false };
    }
  }
  return { services, sunday, sundayId, sundayDaily, sundayById, time, dailyIds, days, dayKey, normalize, dailySlot, syncDaily, sundayAssignments, sundayLines, isRecorded };
});
