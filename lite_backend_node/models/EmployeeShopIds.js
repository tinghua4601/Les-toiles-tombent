const mongoose = require('../config/mongoose');
const { Schema } = mongoose;
const mongooseDelete = require('mongoose-delete');
const { configureSchema } = require('./_shared');

const employeeShopIdsSchema = new Schema(
  {
    creatorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    updatedById: {
      type: String,
      default: '',
    },
    shopId: {
      type: String,
      default: ''
    },
    userId: {
      type: String,
      default: ''
    },
    employeeId: {
      type: String,
      default: ''
    },
    roleId: {
      type: Schema.Types.ObjectId,
      ref: 'ShopRole',
      default: null
    },
    identity: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

employeeShopIdsSchema.plugin(mongooseDelete, { deletedAt: true, overrideMethods: 'all' });
configureSchema(employeeShopIdsSchema);

module.exports = mongoose.model('EmployeeShopIds', employeeShopIdsSchema);
