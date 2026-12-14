const mongoose = require('mongoose');

const ContactSchema = new mongoose.Schema({
  customId: { type: String, trim: true, index: true },
  name: { type: String, required: true, trim: true },
  phone: { type: String, trim: true, default: '' },
  email: { type: String, trim: true, default: '' },
  org: { type: String, trim: true, default: '' },
  profession: { type: String, trim: true, default: '' },
  source: { type: String, trim: true, default: 'Other' },
  stage: { type: String, trim: true, default: 'First Contact' },
  batch: { type: String, trim: true, default: '' },
  classes: { type: Number, default: 0 },
  last: { type: String, trim: true, default: '' },
  notes: { type: String, trim: true, default: '' },
  owner: { type: String, trim: true, default: '' },
  timeline: { type: Array, default: [] }
}, {
  timestamps: true
});

module.exports = mongoose.models.Contact || mongoose.model('Contact', ContactSchema);
