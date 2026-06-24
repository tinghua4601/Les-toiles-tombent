const mongoose = require('../config/mongoose');
const { Schema } = mongoose;
const mongooseDelete = require('mongoose-delete');
const { configureSchema } = require('./_shared');

const complaintSchema = new Schema(
  {
    userId: {
      type: String,
      required: [true, '用户ID不能为空']
    },
    shopId: {
      type: String,
      required: [true, '店铺ID不能为空']
    },
    type: {
      type: String,
      enum: ['illegal_activity', 'facility_damage', 'hygiene_issue', 'service_attitude', 'other'],
      default: 'other',
      required: [true, '举报类型不能为空']
    },
    content: {
      type: String,
      default: '',
      required: [true, '举报内容不能为空']
    },
    images: {
      type: Array,
      default: []
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'resolved', 'ignored'],
      default: 'pending'
    },
    adminRemark: {
      type: String,
      default: ''
    }
  },
  { timestamps: true }
);

complaintSchema.plugin(mongooseDelete, { deletedAt: true, overrideMethods: 'all' });
configureSchema(complaintSchema);

module.exports = mongoose.model('Complaint', complaintSchema);
