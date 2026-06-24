const mongoose = require('../config/mongoose');
const { Schema } = mongoose;
const { configureSchema } = require('./_shared');

const favoriteShopSchema = new Schema(
  {
    userId: {
      type: String,
      default: ''
    },
    shopIds: {
      type: Object,
      default: {}
    }
  },
  { timestamps: true }
);

configureSchema(favoriteShopSchema);

module.exports = mongoose.model('FavoriteShop', favoriteShopSchema);
