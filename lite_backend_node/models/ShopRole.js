const mongoose = require('../config/mongoose');
const { Schema } = mongoose;
const mongooseDelete = require('mongoose-delete');
const { configureSchema } = require('./_shared');

const shopRoleSchema = new Schema(
  {
    shopId: {
      type: Schema.Types.ObjectId,
      ref: 'ShopInfo',
      required: false
    },
    creatorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    name: {
      type: String,
      required: [true, '角色名称不能为空'],
      trim: true,
      maxlength: [20, '角色名称最多20个字符']
    },
    permissions: {
      type: [String],
      default: []
    },
    color: {
      type: String,
      default: '#0A84FF'
    }
  },
  { timestamps: true }
);

shopRoleSchema.plugin(mongooseDelete, { deletedAt: true, overrideMethods: 'all' });
configureSchema(shopRoleSchema);

module.exports = mongoose.model('ShopRole', shopRoleSchema);
