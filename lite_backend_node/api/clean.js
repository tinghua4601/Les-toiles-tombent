const CleanRecord = require('../models/CleanRecord')
const User = require('../models/User')
const RoomInfo = require('../models/RoomInfo')

module.exports = {
  post: {
    // 添加保洁记录
    async addRecord(ctx, next) {
      try {
        const { shopId, roomId, content, images } = ctx.request.body
        const userId = ctx.state.user.id

        if (!shopId || !roomId) {
          return (ctx.body = { code: 400, msg: '参数不完整' })
        }

        if ((!content || !content.trim()) && (!images || images.length === 0)) {
           return (ctx.body = { code: 400, msg: '请填写打扫内容或上传照片' })
        }

        // 权限检查
        const { can, ACTIONS } = require('../utils/permissions')
        const ShopInfo = require('../models/ShopInfo')
        const shop = await ShopInfo.findOne({ _id: shopId })
        const hasAccess = await can(ctx.state.user, ACTIONS.CLEAN_SUBMIT, shopId, shop)

        if (!hasAccess) {
          return (ctx.body = { code: 403, msg: '您不是该店铺的保洁员或老板' })
        }

        // 获取保洁员信息
        const cleaner = await User.findById(userId)

        const record = await CleanRecord.create({
          shopId,
          roomId,
          cleanerId: userId,
          cleanerName: cleaner.name || cleaner.username || '未知保洁员',
          content: content || '',
          images: images || []
        })

        // 更新房间保洁状态为已保洁 (0)
        await RoomInfo.findByIdAndUpdate(roomId, { cleanStatus: 0 })

        ctx.body = {
          code: 200,
          msg: '提交成功',
          data: record
        }
      } catch (err) {
        console.error(err)
        ctx.status = 500
        ctx.body = { code: 500, msg: '服务器错误' }
      }
    }
  },
  get: {
    // 获取保洁记录列表
    async list(ctx, next) {
      try {
        const { shopId, roomId, page = 0, size = 10 } = ctx.query
        const userId = ctx.state.user.id
        const query = {}
        
        if (shopId) query.shopId = shopId
        if (roomId) query.roomId = roomId
        
        // 日期筛选
        let { startDate, endDate } = ctx.query
        
        // 尝试将时间戳字符串转换为数字
        if (startDate && !isNaN(startDate)) startDate = parseInt(startDate)
        if (endDate && !isNaN(endDate)) endDate = parseInt(endDate)

        if (startDate && endDate) {
          query.createdAt = {
            $gte: new Date(startDate),
            $lte: new Date(endDate)
          }
        } else if (startDate) {
          query.createdAt = { $gte: new Date(startDate) }
        } else if (endDate) {
          query.createdAt = { $lte: new Date(endDate) }
        }

        // 获取当前用户信息，判断身份
        const { can, ACTIONS } = require('../utils/permissions')
        const ShopInfo = require('../models/ShopInfo')
        const shop = shopId ? await ShopInfo.findOne({ _id: shopId }) : null

        // 如果有 CLEAN_VIEW_ALL 权限，可以查看全店记录，否则只能看自己的
        const canViewAll = await can(ctx.state.user, ACTIONS.CLEAN_VIEW_ALL, shopId, shop)
        
        if (!canViewAll) {
          query.cleanerId = userId
        }

        console.log(query, 'query')

        const list = await CleanRecord.find(query)
          .sort({ createdAt: -1 })
          .skip(page * size)
          .limit(parseInt(size))

        const total = await CleanRecord.countDocuments(query)

        ctx.body = {
          code: 200,
          msg: '获取成功',
          data: {
            content: list,
            total,
            page: parseInt(page),
            size: parseInt(size)
          }
        }
      } catch (err) {
        console.error(err)
        ctx.status = 500
        ctx.body = { code: 500, msg: '服务器错误' }
      }
    },
    // 获取保洁统计 (用于结算工资)
    async stats(ctx, next) {
      try {
        let { shopId, startDate, endDate } = ctx.query
        const query = {}
        if (shopId) query.shopId = shopId
        
        if (startDate && !isNaN(startDate)) startDate = parseInt(startDate)
        if (endDate && !isNaN(endDate)) endDate = parseInt(endDate)

        if (startDate && endDate) {
          query.createdAt = {
            $gte: new Date(startDate),
            $lte: new Date(endDate)
          }
        }

        // 使用聚合框架按保洁员统计
        const stats = await CleanRecord.aggregate([
          { $match: query },
          {
            $group: {
              _id: '$cleanerId',
              cleanerName: { $first: '$cleanerName' },
              totalCount: { $sum: 1 },
              records: { $push: { roomId: '$roomId', createdAt: '$createdAt' } }
            }
          },
          { $sort: { totalCount: -1 } }
        ])

        ctx.body = {
          code: 200,
          msg: '获取成功',
          data: stats
        }
      } catch (err) {
        console.error(err)
        ctx.status = 500
        ctx.body = { code: 500, msg: '服务器错误' }
      }
    }
  }
}
