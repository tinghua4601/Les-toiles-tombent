const mongoose = require('mongoose');
const { Schema } = mongoose;

function configureSchema(schema) {
  schema.virtual('id').get(function () {
    return this?._id?.toString();
  });
  schema.set('toJSON', {
    virtuals: true,
    transform: (doc, ret) => {
      delete ret._id;
      delete ret.__v;
      return ret;
    }
  });
}

const Point = new Schema(
  {
    type: {
      type: String,
      enum: ['Point'],
      required: true
    },
    coordinates: {
      type: [Number],
      validate: {
        validator: (v) => v.length == 2,
        message: (props) => `坐标经纬如[xxx,xx]`
      },
      required: [true, '坐标不能为空']
    }
  },
  { _id: false }
);

const Polygon = new Schema(
  {
    type: {
      type: String,
      enum: ['Polygon'],
      required: true,
      default: 'Polygon'
    },
    coordinates: {
      type: [[[Number]]],
      required: true,
      index: { type: '2dsphere', sparse: false },
      validate: {
        validator: (v) => v.length,
        message: (props) => `坐标经纬如[[[xxx,xx],[xxx,xx]]]`
      }
    }
  },
  { _id: false }
);

configureSchema(Point);
configureSchema(Polygon);

module.exports = {
  configureSchema,
  Point,
  Polygon
};
