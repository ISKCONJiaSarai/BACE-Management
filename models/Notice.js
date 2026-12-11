const mongoose = require('mongoose');

const NoticeSchema = new mongoose.Schema({
  customId: {
    type: String,
    unique: true,
    sparse: true
  },
  title: {
    type: String,
    required: [true, 'Notice title is required'],
    trim: true
  },
  summary: {
    type: String,
    default: '',
    trim: true
  },
  badge: {
    type: String,
    default: '',
    trim: true
  },
  buttonText: {
    type: String,
    default: '',
    trim: true
  },
  link: {
    type: String,
    default: '',
    trim: true
  },
  imageUrl: {
    type: String,
    default: ''
  },
  active: {
    type: Boolean,
    default: true
  },
  showFrom: {
    type: String,
    default: ''
  },
  showUntil: {
    type: String,
    default: ''
  },
  createdBy: {
    type: String,
    default: ''
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('Notice', NoticeSchema);
