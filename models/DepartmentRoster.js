const mongoose = require('mongoose');

const DepartmentRosterSchema = new mongoose.Schema({
  deptKey: {
    type: String,
    required: true,
    unique: true,
    enum: ['deity', 'cleaning']
  },
  services: {
    type: [mongoose.Schema.Types.Mixed],
    default: []
  },
  weeklySlots: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  slots: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  dressingSchedule: {
    type: [mongoose.Schema.Types.Mixed],
    default: []
  }
}, {
  timestamps: true,
  minimize: false
});

module.exports = mongoose.model('DepartmentRoster', DepartmentRosterSchema);
