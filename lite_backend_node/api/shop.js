const User = require('../models/User')
const ShopInfo = require('../models/ShopInfo')
const FavoriteShop = require('../models/FavoriteShop')
const EmployeeInfo = require('../models/EmployeeInfo')
const EmployeeShopIds = require('../models/EmployeeShopIds')
const jwt = require('jsonwebtoken')
let { origin, secret } = require('../config/env')

const CITY_CENTER_MAP = {
  '石家庄': [114.53122, 38.0061],
  '北京': [116.4074, 39.9042],
  '上海': [121.4737, 31.2304],
  '广州': [113.2644, 23.1291],
  '深圳': [114.0579, 22.5431],
}

const DEFAULT_CITY_COORDINATES = CITY_CENTER_MAP['石家庄']

function normalizeIp(ip) {
  if (!ip) return ''
  return ip.replace(/^::ffff:/, '').split(',')[0].trim()
}

function isPrivateIp(ip) {
  return /^10\.|^192\.168\.|^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(ip)
}

function getCityCoordinatesFromRequest(ctx, body = {}) {
  if (Array.isArray(body.coordinates) && body.coordinates.length === 2) {
    return body.coordinates
  }
  const city = (body.city || body.cityName || body.province || body.area || '').trim()
  if (city && CITY_CENTER_MAP[city]) {
    return CITY_CENTER_MAP[city]
  }
  const ip = normalizeIp(ctx.headers['x-forwarded-for'] || ctx.headers['x-real-ip'] || ctx.ip || ctx.request.ip)
  if (isPrivateIp(ip)) {
    return DEFAULT_CITY_COORDINATES
  }
  return null
}

const init = async () => {
  const publicPrefix = '/public'
  const result = await ShopInfo.updateMany(
    {
      $and: [
        {
          $or: [
            { backgroundImage: { $not: new RegExp(origin, 'i') } },
            // { frontImage: { $not: new RegExp(origin, 'i') } },
            // { backImage: { $not: new RegExp(origin, 'i') } }
          ]
        },
        {
          backgroundImage: { $type: 'string', $ne: '' },
          // frontImage: { $type: 'string', $ne: '' },
          // backImage: { $type: 'string', $ne: '' }
        }
      ]
    },
    [
      {
        $set: {
          'backgroundImage': {
            $concat: [
              origin,
              publicPrefix,
              { $arrayElemAt: [{ $split: ['$backgroundImage', publicPrefix] }, 1] }
            ]
          },
          // 'frontImage': {
          //   $concat: [
          //     origin,
          //     publicPrefix,
          //     { $arrayElemAt: [{ $split: ['$frontImage', publicPrefix] }, 1] }
          //   ]
          // },
          // 'backImage': {
          //   $concat: [
          //     origin,
          //     publicPrefix,
          //     { $arrayElemAt: [{ $split: ['$backImage', publicPrefix] }, 1] }
          //   ]
          // }
        }
      }
    ]
  );

  if (result.acknowledged) {
    console.log(`✅ 更新shop图片地址成功：共匹配 ${result.matchedCount} 条，实际修改 ${result.modifiedCount} 条`);
  } else {
    console.log('❌ 更新shop图片地址未被确认');
  }
}
// init()
module.exports = {
  get: {
    async myFavoriteList(ctx, next) {
      let { page = 0, size = 30 } = ctx.query

      let queryData = await FavoriteShop.findOne({ userId: ctx.state.user.id }) || {}
      let arr = []
      for (let i in queryData.shopIds || []) {
        if (queryData.shopIds[i]) arr.push(i)
      }
      let content = await ShopInfo.find({ _id: arr }).skip(page * size)
        .limit(size)
      // for (let i of content) {
      //   if (!i.backgroundImage) continue
      //   i.backgroundImage = `${origin}/public${i.backgroundImage.split('public')[1]}`
      // }
      ctx.body = {
        data: {
          content,
          total: arr.length
        },
        msg: '查询成功',
      }
    },
    async myList(ctx, next) {
      let { page = 0, size = 30 } = ctx.query
      const total = await ShopInfo.countDocuments({ userId: ctx.state.user.id })
      let content = await ShopInfo.find({ userId: ctx.state.user.id }).skip(page * size)
        .limit(size)
      
      ctx.body = {
        data: {
          content,
          total
        },
        msg: '查询成功',
      }
    },
    async appointmentList (ctx, next) {
      const user = await User.findById(ctx.state.user.id)
      if (!user) {
        return (ctx.body = { msg: '用户不存在' }) && (ctx.status = 404)
      }

      // 关键改进：先通过手机号找到员工档案，再通过员工ID找关联店铺
      // 这能解决部分历史数据中 EmployeeShopIds 表没有 userId 的问题
      const employeeInfo = await EmployeeInfo.findOne({ phone: user.phone })
      
      let shopIds = []
      if (employeeInfo) {
        const employeeData = await EmployeeShopIds.find({ employeeId: employeeInfo._id })
        shopIds = employeeData.map(i => i.shopId)
      }

      // 补充：万一 employeeInfo 没找到，但关联表里有 userId 的情况（双重保障）
      const directData = await EmployeeShopIds.find({ userId: ctx.state.user.id })
      directData.forEach(i => {
        if (!shopIds.includes(i.shopId)) shopIds.push(i.shopId)
      })
      
      let content = []
      if (shopIds.length > 0) {
        content = await ShopInfo.find({ _id: { $in: shopIds } })
      }

      ctx.body = {
        data: {
          content
        },
        msg: '查询成功',
      }
    }
    // // 无token验证，用来格式数据
    // async test () {
    //   let list = await ShopInfo.find()
    //   for (let i of list) {
    //     await ShopInfo.updateOne({
    //       _id: i._id
    //     },
    //     {
    //       $set: { backgroundImage: i.backgroundImage.replace('http://192.168.1.106:1116', '') }
    //     }
    //     )
    //   }
    // }
  },
  post: {
    async insert(ctx, next) {
      /**
       * @swagger
       * /shop/insert:
       *   post:
       *     description: 当前用户的坐标
       *     tags: [商户信息]
       *     produces:
       *       - application/json
       *     parameters:
       *       - type: Point
       *         coordinates
       *          - longitude: 经度必填
       *            latitude: 维度必填
       *         address: 地址
       */
      const { id } = ctx.state.user
      const { can, ACTIONS } = require('../utils/permissions')
      
      if (!await can(ctx.state.user, ACTIONS.SHOP_CREATE)) {
        ctx.body = { msg: '仅限商家或管理员可以新建店铺' }
        ctx.status = 403
        return
      }

      try {
        const content = new ShopInfo({
          ...ctx.request.body,
          userId: id
        })
        
        const err = content.validateSync()
        if (err) {
          ctx.body = { msg: err.message }
          ctx.status = 500
          return
        }
        
        const result = await content.save()
        ctx.body = {
          data: { result },
          msg: '添加成功'
        }
      } catch (error) {
        console.error('创建店铺失败:', error)
        ctx.body = { msg: '创建店铺失败' }
        ctx.status = 500
      }
    },
    async update(ctx, next) {
      const { can, ACTIONS } = require('../utils/permissions')
      const { id } = ctx.request.body
      
      if (!id) {
        ctx.body = { msg: '店铺ID不能为空' }
        ctx.status = 400
        return
      }

      // 验证店铺是否存在
      const existingShop = await ShopInfo.findOne({ _id: id })
      if (!existingShop) {
        ctx.body = { msg: '店铺不存在' }
        ctx.status = 404
        return
      }

      // 权限检查
      if (!await can(ctx.state.user, ACTIONS.SHOP_UPDATE, id, existingShop)) {
        ctx.body = { msg: '无权限修改该店铺' }
        ctx.status = 403
        return
      }

      try {
        // 使用验证器验证数据
        const updateData = { ...ctx.request.body }
        delete updateData.id // 移除id字段，避免更新时包含
        // 先创建一个临时对象进行验证
        const tempShop = new ShopInfo(updateData)
        const validationError = tempShop.validateSync()
        if (validationError) {
          ctx.body = { msg: validationError.message }
          ctx.status = 500
          return
        }

        // 执行更新操作，启用验证器
        const updatedInfo = await ShopInfo.updateOne(
          { _id: id },
          { $set: updateData },
          { 
            runValidators: true,
            context: 'query'
          }
        )

        if (updatedInfo.matchedCount) {
          ctx.body = { msg: '修改成功' }
        } else {
          ctx.body = { msg: '修改失败' }
          ctx.status = 500
        }
      } catch (error) {
        // 捕获验证错误
        if (error.name === 'ValidationError') {
          const errorMsg = Object.values(error.errors).map(err => err.message).join(', ')
          ctx.body = { msg: errorMsg }
          ctx.status = 400
        } else {
          console.error('更新店铺失败:', error)
          ctx.body = { msg: '系统错误，请稍后重试' }
          ctx.status = 500
        }
      }
    },
    async nearby(ctx, next) {
      let { coordinates, maxDistance } = ctx.request.body
      coordinates = getCityCoordinatesFromRequest(ctx, ctx.request.body) || coordinates || DEFAULT_CITY_COORDINATES
      try {
        let content = await ShopInfo.aggregate(
          [
            {
              $geoNear: {
                near: { type: "Point", coordinates },
                distanceField: "distance",
                maxDistance: maxDistance === 0 ? 99999 : (maxDistance || 99999),
                key: "location",
                spherical: true,
                query: { deletedAt: null, isBlocked: { $ne: true } }
              }
            },
            {
              $sort: {
                distance: 1
              }
            },
            {
              $project: {
                __v: 0,
              }
            },
          ]
        )
        for (let i of content) {
          i.shopId = i._id
          i._id = undefined
        }
        ctx.body = {
          data: {
            content,
          },
          msg: '查询成功',
        }
      } catch (error) {
        console.error('查询附近店铺失败:', error.message)
        // 判断是否为索引缺失错误 (MongoError code 27 是 IndexNotFound)
        const isIndexError = error.code === 27 || error.message.includes('index');
        ctx.body = {
          data: {
            content: [],
          },
          msg: isIndexError ? '数据库索引初始化中，请稍后重试' : '暂无数据',
        }
      }
    },
    async list(ctx, next) {
      let { page = 0, size = 30, coordinates, maxDistance } = ctx.request.body || {}
      coordinates = getCityCoordinatesFromRequest(ctx, ctx.request.body) || coordinates
      if (Array.isArray(coordinates) && coordinates.length === 2) {
        try {
          let content = await ShopInfo.aggregate(
            [
              {
                $geoNear: {
                  near: { type: "Point", coordinates },
                  distanceField: "distance",
                  maxDistance: maxDistance === 0 ? 99999 : (maxDistance || 99999),
                  key: "location",
                  spherical: true,
                  query: { deletedAt: null, isBlocked: { $ne: true } }
                }
              },
              {
                $sort: {
                  distance: 1
                }
              },
              {
                $skip: page * size
              },
              {
                $limit: size
              },
              {
                $project: {
                  __v: 0,
                }
              },
            ]
          )
          for (let i of content) {
            i.shopId = i._id
            i._id = undefined
          }
          ctx.body = {
            data: {
              content,
              total: content.length
            },
            msg: '查询成功',
          }
          return
        } catch (error) {
          console.error('查询附近店铺失败:', error.message)
          const isIndexError = error.code === 27 || error.message.includes('index');
          ctx.body = {
            data: {
              content: [],
              total: 0
            },
            msg: isIndexError ? '数据库索引初始化中，请稍后重试' : '暂无数据',
          }
          return
        }
      }

      let query = { deletedAt: null, isBlocked: { $ne: true } }
      const total = await ShopInfo.countDocuments(query)
      let content = await ShopInfo.find(query, { __v: 0 })
        .skip(page * size)
        .limit(size)
        .lean()
      content = content.map(item => {
        item.shopId = item._id
        item._id = undefined
        return item
      })
      ctx.body = {
        data: {
          content,
          total
        },
        msg: '查询成功',
      }
    },

    async detail(ctx, next) {
      let id = ctx.request.body.id || ctx.query.id
      if (!id) {
        ctx.body = { msg: '店铺ID不能为空' }
        ctx.status = 400
        return
      }
      let content = await ShopInfo.findOne({ _id: id }, { __v: false }).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
      // content.backgroundImage = `${origin}/public${content.backgroundImage.split('public')[1]}`
      // content.frontImage = `${origin}/public${content.frontImage.split('public')[1]}`
      // content.backImage = `${origin}/public${content.backImage.split('public')[1]}`
      let userContent = {}, favoriteShopContent = {}, employeeInfo = {}, shopIds = {}
      // const authorizationHeader = ctx.headers.authorization
      // if (authorizationHeader) token = authorizationHeader.split(' ')[1]
      // if (token) {
      //   try {
      //     ctx.state.user = jwt.verify(token, secret)
      //   } catch (err) {
      //     ctx.status = 401
      //     ctx.body = { msg: 'Token认证失败' }
      //   }
      // }
      if (ctx.state?.user?.id) {
        userContent = await User.findOne({ _id: ctx.state.user.id }).lean() || {}
        favoriteShopContent = await FavoriteShop.findOne({ userId: ctx.state.user.id }).lean() || {}
        shopIds = favoriteShopContent?.shopIds || {}
      }
      ctx.body = {
        data: {
          content,
          // 是否是收藏，确保返回布尔值
          isFavorite: !!(shopIds && shopIds[id]),
          phone: userContent.phone
        },
        msg: '查询成功',
      }
    },
    async favorite(ctx, next) {
      let { id } = ctx.request.body
      if (!id) {
        ctx.body = { msg: '店铺ID不能为空' }
        ctx.status = 400
        return
      }

      // 1. 使用 lean 模式获取当前最真实的状态
      let record = await FavoriteShop.findOne({ userId: ctx.state.user.id }).lean()
      let currentIds = (record && record.shopIds) ? record.shopIds : {}
      let newStatus = !currentIds[id]

      // 2. 使用原子化路径更新，避免 Mixed 类型的变更检测失效问题
      let updatedInfo = await FavoriteShop.updateOne(
        { userId: ctx.state.user.id },
        { $set: { [`shopIds.${id}`]: newStatus } },
        { upsert: true }
      )

      if (updatedInfo.acknowledged) {
        ctx.body = { 
          msg: newStatus ? '收藏成功' : '已取消收藏',
          data: { isFavorite: newStatus }
        }
      } else {
        ctx.body = { msg: '操作失败' }
        ctx.status = 400
      }
    },
    async deleteAll(ctx, next) {
      console.log('?')
      let deleteInfo = await ShopInfo.deleteMany({})
      console.log(deleteInfo, 'deleteInfo')
      if (deleteInfo.acknowledged) ctx.body = { msg: '清空成功' }
      else ctx.body = { msg: '清空失败' }
    },
    async delete(ctx, next) {
      const { id } = ctx.request.body;
      
      if (!id) {
        ctx.body = { msg: '店铺ID不能为空' };
        ctx.status = 400;
        return;
      }
      
      // 验证当前用户是否有权限删除该店铺
      const shop = await ShopInfo.findOne({ _id: id });
      
      if (!shop) {
        ctx.body = { msg: '店铺不存在' };
        ctx.status = 404;
        return;
      }
      
      // 权限检查
      const { can, ACTIONS } = require('../utils/permissions')
      if (!await can(ctx.state.user, ACTIONS.SHOP_DELETE, id, shop)) {
        ctx.body = { msg: '无权限删除该店铺' };
        ctx.status = 403;
        return;
      }
      
      try {
        // 执行软删除操作
        const deleteResult = await ShopInfo.delete({ _id: id });
        if (!deleteResult.matchedCount) return
        // 同时删除相关的收藏记录
        await FavoriteShop.updateMany(
          { [`shopIds.${id}`]: true },
          { $unset: { [`shopIds.${id}`]: "" } }
        );
        let employeeShopIdsDeleteInfo = await EmployeeShopIds.deleteMany({ shopId: id })
        console.log(employeeShopIdsDeleteInfo, 'deleteInfodeleteInfo')
        ctx.body = { 
          msg: '店铺删除成功',
          data: { id }
        };
      } catch (error) {
        console.error('删除店铺失败:', error);
        ctx.body = { msg: '店铺删除失败' };
        ctx.status = 500;
      }
    },

  },
}
