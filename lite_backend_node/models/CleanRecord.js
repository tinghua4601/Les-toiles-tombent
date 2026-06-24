const mongoose = require('../config/mongoose');
const { Schema } = mongoose;
const mongooseDelete = require('mongoose-delete');
const { configureSchema } = require('./_shared');

const cleanRecordSchema = new Schema(
  {
    shopId: {
      type: String,
      required: true
    },
    roomId: {
      type: String,
      required: true
    },
    cleanerId: {
      type: String,
      required: true
    },
    cleanerName: {
      type: String,
      default: ''
    },
    content: {
      type: String,
      default: ''
    },
    images: {
      type: [String],
      default: []
    },
    deletedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

cleanRecordSchema.plugin(mongooseDelete, { deletedAt: true, overrideMethods: 'all' });
configureSchema(cleanRecordSchema);

module.exports = mongoose.model('CleanRecord', cleanRecordSchema);
