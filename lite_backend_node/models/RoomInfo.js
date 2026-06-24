const mongoose = require('../config/mongoose');
const { Schema } = mongoose;
const mongooseDelete = require('mongoose-delete');
const { configureSchema } = require('./_shared');
const { deviceInfoSchema } = require('./DeviceInfo');

const roomInfoSchema = new Schema(
  {
    creatorId: {
      type: String,
      default: ''
    },
    updatedById: {
      type: String,
      default: '',
    },
    shopId: {
      type: String,
      default: '',
      required: [true, '店铺ID不能空']
    },
    name: {
      type: String,
      default: '',
      required: [true, '房间名称不能空']
    },
    info: {
      type: String,
      default: ''
    },
    images: {
      type: [Object],
      default: [],
      required: [true, '房间名称不能空']
    },
    hourlyWage: {
      type: Number,
      default: 0
    },
    discountRate: { type: Number, default: 1 },
    deviceInfo: {
      type: [deviceInfoSchema],
      default: []
    },
    cleanStatus: {
      type: Number,
      default: 0
    },
    deletedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

roomInfoSchema.plugin(mongooseDelete, { deletedAt: true, overrideMethods: 'all' });
configureSchema(roomInfoSchema);

module.exports = mongoose.model('RoomInfo', roomInfoSchema);
