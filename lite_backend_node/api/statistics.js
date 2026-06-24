const OrderInfo = require('../models/OrderInfo')
const FavoriteShop = require('../models/FavoriteShop')


module.exports = {
  get: {
    async info(ctx, next) {
      let queryData = await FavoriteShop.findOne({ userId: ctx.state.user.id }) || {}
      let arr = []
      for (let i in queryData.shopIds || []) if (queryData.shopIds[i]) arr.push(i)
      const orderTotal = await OrderInfo.countDocuments({ userId: ctx.state.user.id })
      ctx.body = {
        data: {
          favoriteTotal: arr.length,
          orderTotal
        },
        msg: '查询成功',
      }
    },
  },
  post: {},
}
