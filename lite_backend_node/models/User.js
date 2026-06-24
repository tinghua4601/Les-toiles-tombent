const mongoose = require('../config/mongoose');
const { Schema } = mongoose;
const mongooseDelete = require('mongoose-delete');
const { configureSchema } = require('./_shared');

const userSchema = new Schema(
  {
    identity: {
      type: Array,
      default: ["consumer"] 
    },
    username: {
      type: String,
      default: ''
    },
    nickName: {
      type: String,
      default: ''
    },
    openid: {
      type: String,
      default: '',
      index: true
    },
    avatarUrl: {
      type: String,
      default: ''
    },
    phone: {
      type: String,
      default: '',
      required: [true, '手机号不能为空']
    },
    password: {
      type: String,
      default: '',
      required: [true, '密码不能为空']
    },
    info: {
      type: Object,
      default: {}
    },
    name: {
      type: String,
      default: ''
    },
    frontImage: {
      type: String,
      default: ''
    },
    backImage: {
      type: String,
      default: ''
    },
    applyStatus: {
      type: String,
      default: 'none',   // none, pending, approved, rejected
    },
    applyTime: {
      type: Date
    },
    isBanned: {
      type: Boolean,
      default: false
    },
    userNo: {
      type: Number,
      unique: true,
      sparse: true,
    },
    complianceAgreedAt: {
      type: Date,
      default: null
    },
    businessLicense: {
      type: String,
      default: ''
    },
    subMchId: {
      type: String, // 微信支付特约商户号
      default: ''
    },
    commissionRate: {
      type: Number, // 抽成比例 (0-100)
      default: 0
    }
  },
  { timestamps: true }
);

userSchema.plugin(mongooseDelete, { deletedAt: true, overrideMethods: 'all' });
configureSchema(userSchema);

module.exports = mongoose.model('User', userSchema);
