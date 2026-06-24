
const Location = require('../models/Location')

module.exports = {
  get: {},
  post: {
    async insert (ctx,next) {
    /** 插入位置
      * @swagger
      * /location/insert:
      * post:
      * description: 插入位置
      * tags: [位置]
      * produces:
      *  - application/json
      * parameters:
      *  - type: object
      *    properties:
      *     longitude:  经度必填
      *     latitude: 维度必填
      *     address: 地址
      *     type: string
      *     enum: [Point, Polygon]

    */
      let { Point, Polygon } = Location
      let { location } = ctx.request.body
      let err = null, result, queryData
      switch (location.type) {
        case 'Point':
          let point = new Point({ ...ctx.request.body, userId: ctx.state.user.id })
          err = point.validateSync()
          if (err) return (ctx.body = {msg: err.message}) && (ctx.status = 401)
          result = await point.save().catch(err => console.log(err))
          queryData = await Point.find()
          break
        case 'Polygon':
          // return await Polygon.deleteOne({ _id: "654c3554b7b73803ec84ab98" })
          let polygon = new Polygon({ ...ctx.request.body, userId: ctx.state.user.id })
          err = polygon.validateSync()
          if (err) return (ctx.body = {msg: err.message}) && (ctx.status = 401)
          result = await polygon.save().catch(err => {
            console.log('数据保存失败：', err);
          })
          queryData = await Polygon.find()

          break
      }
      ctx.body = {
        data: {
          result,
          queryData
        },
        msg: '添加成功'
      }
      
    },
    async nearby (ctx,next) {
      let { coordinates, type } = ctx.request.body
      // console.log(coordinates, 'coordinates')
      let { Point, Polygon } = Location
      let queryData = null
      switch (type) {
        case 'Point':
          // 附近的点
          queryData = await Point.find({
            location: {
              $near: {
                $geometry: {
                  type: 'Point',
                  coordinates
                },
                $maxDistance: 300000
              }
            }
          }).catch(err => console.log(err))
          break
        case 'PolygonPoint':
          // 多边形内的点
          queryData = await Point.find({
            location: {
              $geoWithin: {
                $geometry: {
                  type: 'Polygon',
                  // coordinates: [[[114.438628,38.067927],[114.441374,37.931032],[114.624708,37.927782],[114.631575,38.068468],[114.438628,38.067927]]] ,
                  coordinates
                }
              }
              // $near: {
              //   $geometry: {
              //     type: 'Polygon',
              //     coordinates: coordinates
              //   },
              //   $maxDistance: 300000
              // }
            }
          }).catch(err => console.log(err))
          break
        case 'Polygon':
        // mongodb做不了，没这操作
          break
      }
      
      ctx.body = {
        data: {
          queryData
        },
        msg: '查询成功'
      }
    },

    async nearbyList (ctx,next) {
      let { coordinates, maxDistance } = ctx.request.body
      let { Point } = Location
      // let b = await Point.deleteMany({})
      // console.log(b)
      let content = await Point.aggregate(
        [
          {
            $geoNear: {
               near: { type: "Point", coordinates },
               distanceField: "distance",
               maxDistance: maxDistance || 9999999999,
               key: "location",
              //  query: { category: "restaurant" },
               spherical: true
            }
          },
          {
            $sort: {
              distance: 1
            }
          }
        ]
      ).catch(err => console.log(err))
      ctx.body = {
        content,
        msg: '查询成功'
      }
    },

  }
}