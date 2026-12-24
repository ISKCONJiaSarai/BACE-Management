const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  username: {
    type: String,
    unique: true,
    trim: true,
    lowercase: true,
    sparse: true
  },
  email: {
    type: String,
    unique: true,
    trim: true,
    lowercase: true,
    sparse: true
  },
  googleId: {
    type: String,
    unique: true,
    sparse: true
  },
  avatar: {
    type: String
  },
  password: {
    type: String,
    select: false,
    required: function() {
      return !this.googleId && !this.emailRegistration;
    }
  },
  emailRegistration: { type: Boolean, default: false },
  bacePasswordHash: { type: String, select: false },
  emailApprovedAt: { type: Date, default: null },
  devotee: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Devotee'
  },
  role: {
    type: String,
    enum: [
      'co_director',
      'assistant_director',
      'counsellor',
      'area_leader',
      'coordinator',
      'internal_manager',
      'preaching_manager',
      'care_manager',
      'dept_head',
      'preaching_coord',
      'facilitator',
      'admin',
      'devotee'
    ],
    default: 'devotee'
  },
  roles: [{
    type: String,
    trim: true
  }],
  active: {
    type: Boolean,
    default: true
  },
  approvalStatus: {
    type: String,
    enum: ['pending_profile', 'pending_approval', 'approved', 'rejected'],
    default: 'pending_profile'
  },
  profileCompleted: {
    type: Boolean,
    default: false
  },
  approvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  approvedAt: {
    type: Date,
    default: null
  },
  rejectionReason: {
    type: String,
    default: null
  },
  baceTourSeenAt: { type: Date, default: null },
  lastLogin: {
    type: Date
  }
}, {
  timestamps: true,
  toJSON: { transform(_doc, ret) { delete ret.password; delete ret.bacePasswordHash; return ret; } }
});

module.exports = mongoose.model('User', UserSchema);
