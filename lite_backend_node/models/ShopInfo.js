const mongoose = require('../config/mongoose');
const { Schema } = mongoose;
const mongooseDelete = require('mongoose-delete');
const { configureSchema, Point } = require('./_shared');

const shopInfoSchema = new Schema(
  {
    shopName: {
      type: String,
      default: '',
      required: [true, '店铺名称不能为空']
    },
    businessStatus: {
      type: Number,
      default: 0
    },
    openingTime: {
      type: String,
      default: ''
    },
    location: {
      type: Point,
      index: '2dsphere'
    },
    address: {
      type: String,
      default: '',
      required: [true, '附近地址不能为空']
    },
    detailedLocation: {
      type: String,
      default: '',
      required: [true, '详细地址不能为空']
    },
    userId: {
      type: String,
      default: ''
    },
    describe: {
      type: String,
      default: ''
    },
    backgroundImage: {
      type: String,
      default: '',
      required: [true, '背景图不能为空']
    },
    cleanerStartTime: {
      type: String,
      default: ''
    },
    cleanerEndTime: {
      type: String,
      default: ''
    },
    managerId: {
      type: String,
      default: '',
    },
    deletedAt: { type: Date, default: null },
    isBlocked: {
      type: Boolean,
      default: false
    },
    blockReason: {
      type: String,
      default: ''
    },
    mchId: {
      type: String, // 关联的支付商户号
      default: ''
    }
  },
  { timestamps: true }
);

shopInfoSchema.plugin(mongooseDelete, { deletedAt: true, overrideMethods: ['find', 'findOne', 'countDocuments'] });
configureSchema(shopInfoSchema);

module.exports = mongoose.model('ShopInfo', shopInfoSchema);
