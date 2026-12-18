const mongoose = require('mongoose');
const Device = new mongoose.Schema({
  _id: String,
  owner: {type: mongoose.Schema.Types.ObjectId, required:true, index:true},
  subscription: {type: mongoose.Schema.Types.Mixed, required:true},
  prefs:{type:mongoose.Schema.Types.Mixed, default:{}}
}, {timestamps:true});
const Receipt = new mongoose.Schema({
  _id: String, expiresAt: {type:Date, required:true}
});
Receipt.index({expiresAt:1},{expireAfterSeconds:0});
module.exports = {
  Device: mongoose.model('ReminderDevice',Device),
  Receipt: mongoose.model('ReminderDelivery',Receipt)
};
