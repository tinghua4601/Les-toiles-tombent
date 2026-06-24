const mongoose = require('../config/mongoose');
const { Point, Polygon } = require('./_shared');

const PointModel = mongoose.model('Point', Point);
const PolygonModel = mongoose.model('Polygon', Polygon);

module.exports = {
  Point: PointModel,
  Polygon: PolygonModel
};
