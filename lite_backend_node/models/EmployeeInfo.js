const mongoose = require('../config/mongoose');
const { Schema } = mongoose;
const mongooseDelete = require('mongoose-delete');
const { configureSchema } = require('./_shared');

const employeeInfoSchema = new Schema(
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
    ownerId: {
      type: String,
      default: '',
    },
    userId: {
      type: String,
      default: '',
    },
    name: {
      type: String,
      default: '',
      required: [true, '姓名不能为空']
    },
    phone: {
      type: String,
      default: '',
      required: [true, '手机号不能为空']
    },
    frontImage: {
      type: String,
      default: '',
    },
    backImage: {
      type: String,
      default: '',
    },
    remark: {
      type: String,
      default: ''
    }
  },
  { timestamps: true }
);

employeeInfoSchema.plugin(mongooseDelete, { deletedAt: true, overrideMethods: 'all' });
configureSchema(employeeInfoSchema);

module.exports = mongoose.model('EmployeeInfo', employeeInfoSchema);
