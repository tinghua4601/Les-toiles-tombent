const mongoose = require('../config/mongoose');

const devicePowerOffHistorySchema = new mongoose.Schema({
  deviceInfo: { type: Object, required: true },
  status: {
    type: Number,
    required: true,
    validate: (v) => v === 1 || v === 0 || v === 2,
    message: 'status 必须是 0 或 1 或 2'
  },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('PowerOffHistory', devicePowerOffHistorySchema);
