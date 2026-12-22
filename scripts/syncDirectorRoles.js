const { DIRECTORS, staffRoles, setDirectorProfile } = require('../config/directorRoles');

async function syncDirectorRoles(User, Devotee) {
  await Promise.all(DIRECTORS.map(async director => {
    const local = director.email.split('@')[0].replace(/\./g, '');
    const email = new RegExp('^' + [...local].join('\\.?') + '@gmail\\.com$', 'i');
    const account = await User.findOne({ email, googleId: { $type: 'string', $ne: '' }, active: { $ne: false }, approvalStatus: 'approved' });
    if (account) {
      const roles = staffRoles(account.roles, director);
      if (account.role !== director.role || JSON.stringify(account.roles) !== JSON.stringify(roles)) {
        await User.updateOne({ _id: account._id, email, active: { $ne: false }, approvalStatus: 'approved' }, { $set: { role: director.role, roles } });
      }
    }
    const profile = (account?.devotee && await Devotee.findOne({ _id: account.devotee, $or: [{ email }, { email: '' }, { email: null }] })) ||
      await Devotee.findOne({ email });
    if (profile) {
      const previous = JSON.stringify([profile.appointment, profile.appointments, profile.roles]);
      setDirectorProfile(profile, director);
      if (previous !== JSON.stringify([profile.appointment, profile.appointments, profile.roles])) {
        await Devotee.updateOne({ _id: profile._id }, { $set: { appointment: profile.appointment, appointments: profile.appointments, roles: profile.roles } });
      }
    }
  }));
}
module.exports = { syncDirectorRoles };
