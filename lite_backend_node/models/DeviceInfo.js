const mongoose = require('../config/mongoose');
const { Schema } = mongoose;
const { configureSchema } = require('./_shared');

const deviceInfoSchema = new Schema(
  {
    state: {
      type: Number,
      default: 0
    },
    pwr: {
      type: Number,
      default: 0 // 0: 关, 1: 开
    },
    door: {
      type: Number,
      default: 0 // 0: 关, 1: 开
    },
    online: {
      type: Number,
      default: 0 // 0: 离线, 1: 在线
    },
    modelNumber: {
      type: String,
      required: [true, '设备编号不能为空'],
      trim: true,
      set: v => v ? v.trim().toUpperCase() : v,
      validate: {
        validator: function(v) {
          return v && v.trim().length > 0;
        },
        message: '设备编号不能为空'
      }
    },
    info: {
      type: String,
      required: [true, '设备信息不能为空'],
      validate: {
        validator: function(v) {
          return v && v.trim().length > 0;
        },
        message: '设备信息不能为空'
      }
    },
    enable: {
      type: Boolean,
      default: true
    },
    password: {
      type: String,
      default: ''
    },
    lastSeen: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

configureSchema(deviceInfoSchema);

const DeviceInfo = mongoose.model('DeviceInfo', deviceInfoSchema);

module.exports = {
  DeviceInfo,
  deviceInfoSchema
};
