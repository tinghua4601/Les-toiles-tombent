const mongoose = require('../config/mongoose');
const { Schema } = mongoose;

const systemConfigSchema = new Schema(
  {
    // 平台名称
    platformName: {
      type: String,
      default: '智能自助平台'
    },
    // 客服电话
    servicePhone: {
      type: String,
      default: ''
    },
    // 平台公告内容
    announcement: {
      type: String,
      default: ''
    },
    // 是否开启公告展示
    showAnnouncement: {
      type: Boolean,
      default: false
    },
    // 是否允许新商家提交入驻申请
    allowNewMerchant: {
      type: Boolean,
      default: true
    },
    // 关于我们/平台简介
    aboutUs: {
      type: String,
      default: ''
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('SystemConfig', systemConfigSchema);
