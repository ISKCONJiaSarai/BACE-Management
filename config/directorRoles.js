const DIRECTORS = Object.freeze([
  Object.freeze({ name: 'HG Ashray Krishna Pr', email: 'anurag0krishna@gmail.com', appointment: 'Co-director', role: 'co_director' }),
  Object.freeze({ name: 'HG Sarojmukha Madhav Pr', email: 'shubham.shukla6606@gmail.com', appointment: 'Assistant Director', role: 'assistant_director' })
]);
const DIRECTOR_ROLES = DIRECTORS.map(d => d.role);
const getDirector = email => {
  const match = /^([a-z0-9.]+)@gmail\.com$/i.exec(String(email || '').trim());
  if (!match) return null;
  const local = match[1].replace(/\./g, '').toLowerCase();
  return DIRECTORS.find(d => d.email.split('@')[0].replace(/\./g, '') === local) || null;
};
const staffRoles = (values, director) => [director.role, ...new Set((values || []).filter(r => r !== 'admin' && r !== 'counsellor' && !DIRECTOR_ROLES.includes(r)))];
const staffAppointments = (values, director) => [director.appointment, ...new Set((values || []).filter(r => !/^(?:co-director|assistant director|counsellor|senior facilitator)$/i.test(String(r).trim())))];
const setDirectorProfile = (d, director) => {
  d.appointment = director.appointment;
  d.appointments = staffAppointments(d.appointments, director);
  d.roles = staffRoles(d.roles, director);
};
const includesDirectorRole = input => [input?.role, input?.appointment, ...(Array.isArray(input?.roles) ? input.roles : []), ...(Array.isArray(input?.appointments) ? input.appointments : [])].some(r => /(?:^|[,;])\s*(?:co[_ -]director|assistant[_ -]director)\s*(?:$|[,;])/i.test(String(r || '')));
module.exports = { DIRECTORS, DIRECTOR_ROLES, getDirector, staffRoles, setDirectorProfile, includesDirectorRole };
