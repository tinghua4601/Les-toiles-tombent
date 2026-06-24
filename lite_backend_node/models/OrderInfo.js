const mongoose = require('../config/mongoose');
const { Schema } = mongoose;
const { configureSchema } = require('./_shared');

const RenewalSchema = new mongoose.Schema(
  {
    timeInterval: { type: Array, required: true },
    addedMinutes: { type: Number, required: true },
    addedFee: { type: Number, required: true },
    orderNo: { type: String }, // 续费交易号
    transactionId: { type: String }, // 续费微信支付单号
    paidAt: { type: Date } // 支付完成时间
  },
  { _id: false }
);

const orderInfoSchema = new Schema(
  {
    userId: {
      type: String,
      default: '',
      required: [true, '用户ID不能为空']
    },
    shopId: {
      type: String,
      default: '',
      required: [true, '店铺ID不能空']
    },
    roomId: {
      type: String,
      default: ''
    },
    timeInterval: {
      type: Array,
      default: []
    },
    totalMinutes: {
      type: Number,
      default: 0
    },
    actualEndInterval: {
      type: Array,
      default: []
    },
    actualEndTotalMinutes: {
      type: Number,
      default: 0
    },
    //     <text wx:if="{{item.orderStatus == -1}}">待支付</text>
    //     <text wx:if="{{item.orderStatus == 0}}">待开始</text>
    // <text wx:if="{{item.orderStatus == 1}}">进行中</text>
    // <text wx:if="{{item.orderStatus == 2}}">已提前结束</text>
    // <text wx:if="{{item.orderStatus == 3}}">已结束</text>
    // <text wx:if="{{item.orderStatus == 4}}">已取消</text>
    // <text wx:if="{{item.orderStatus == 5}}">超时未到</text>
    orderStatus: {
      type: Number,
      default: 0,
    },
    orderNo: {
      type: String, // 修改为 String 以防大数处理问题
      default: ''
    },
  transactionId: String, // 微信支付订单号
  prepayId: String, // 微信预支付 ID
  paidAt: Date, // 支付完成时间
  refundTransactionId: String, // 微信退款单号
  refundStatus: String, // 退款状态: SUCCESS/PROCESSING/FAILED/CLOSED
    powerOnTimestamp: Number,
    powerOffTimestamp: Number,
    renewals: [RenewalSchema],
    pendingRenewals: [RenewalSchema], // 存放待支付的续费记录
    originalAmount: Number,
    payableAmount: Number,
    refundAmount: Number,
    cancelTime: {
      type: Object,
      default: {}
    },
    cancelReason: {
      type: String,
      default: ''
    }
  },
  { timestamps: true }
);

configureSchema(orderInfoSchema);

module.exports = mongoose.model('OrderInfo', orderInfoSchema);
