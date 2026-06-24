const mongoose = require('../config/mongoose');

const devicePowerOffJobSchema = new mongoose.Schema({
  deviceId: { type: String, required: true },
  orderId: { type: String, required: true },
  shopId: { type: String, required: true },
  roomId: { type: String, required: true },
  modelNumber: { type: String, required: true, unique: true },
  powerOffAt: {
    type: Date,
    required: true,
    validate: (v) => v instanceof Date && !isNaN(v),
    message: 'powerOffAt 必须是有效日期'
  },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('PowerOffJob', devicePowerOffJobSchema);
