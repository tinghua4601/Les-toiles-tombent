const User = require('../models/User')
const ShopInfo = require('../models/ShopInfo')
const RoomInfo = require('../models/RoomInfo')
const OrderInfo = require('../models/OrderInfo')
const { DeviceInfo } = require('../models/DeviceInfo')
const EmployeeShopIds = require('../models/EmployeeShopIds')
const SystemConfig = require('../models/SystemConfig')

// Helper for pagination and role filtering
const getPagination = (query) => {
  const page = parseInt(query.page) || 1
  const limit = parseInt(query.limit) || 10
  const skip = (page - 1) * limit
  return { page, limit, skip }
}

const { isAdmin, isMerchant } = require('../utils/permissions')

module.exports = {
  get: {
    async dashboardStats(ctx, next) {
      try {
        const user = ctx.state.user
        let query = {}
        
        if (isMerchant(user) && !isAdmin(user)) {
          query.userId = user.id
        }

        const userCount = isAdmin(user) ? await User.countDocuments() : 0
        const shopCount = await ShopInfo.countDocuments(query)
        
        // Orders are linked to shops
        let orderQuery = {}
        if (isMerchant(user) && !isAdmin(user)) {
          const myShops = await ShopInfo.find({ userId: user.id }).select('id')
          const shopIds = myShops.map(s => s.id)
          orderQuery.shopId = { $in: shopIds }
        }
        const orderCount = await OrderInfo.countDocuments(orderQuery)
        
        ctx.body = {
          data: {
            userCount,
            orderCount,
            shopCount
          },
          msg: '获取成功'
        }
      } catch (e) {
        ctx.status = 500
        ctx.body = { msg: String(e) }
      }
    },
    async listUsers(ctx, next) {
      try {
        const user = ctx.state.user
        if (!isAdmin(user)) {
          ctx.status = 403
          return ctx.body = { msg: '权限不足' }
        }

        const { page, limit, skip } = getPagination(ctx.query)
        const { applyStatus, keyword, identity } = ctx.query
        
        let filter = {}
        if (applyStatus) filter.applyStatus = applyStatus
        if (identity) filter.identity = identity
        
        // 增加对 "undefined" 字符串的容错处理
        if (keyword && keyword !== 'undefined' && keyword.trim() !== '') {
          filter.$or = [
            { phone: new RegExp(keyword, 'i') },
            { name: new RegExp(keyword, 'i') },
            { username: new RegExp(keyword, 'i') }
          ]
        }
        
        const list = await User.find(filter).sort({applyTime: -1, createdAt: -1}).skip(skip).limit(limit)
        const total = await User.countDocuments(filter)

        // Enrich with Employee information
        const userIds = list.map(u => u._id.toString())
        const employeeLinks = await EmployeeShopIds.find({ userId: { $in: userIds } })
        
        const shopIds = [...new Set(employeeLinks.map(l => l.shopId).filter(id => id))]
        const shops = await ShopInfo.find({ _id: { $in: shopIds } }).select('shopName')
        const shopMap = shops.reduce((acc, s) => {
          acc[s._id.toString()] = s.shopName
          return acc
        }, {})

        const enrichedList = list.map(u => {
          const uObj = u.toObject()
          const links = employeeLinks.filter(l => l.userId === uObj._id.toString())
          if (links.length > 0) {
            uObj.identity = uObj.identity || []
            if (!uObj.identity.includes('staff')) {
              uObj.identity.push('staff')
            }
            uObj.associatedShops = links.map(l => ({
              shopId: l.shopId,
              shopName: shopMap[l.shopId] || '未知店铺'
            }))
          }
          return uObj
        })
        
        ctx.body = { data: enrichedList, total, msg: '获取成功' }
      } catch (e) {
        ctx.status = 500
        ctx.body = { msg: String(e) }
      }
    },
    async listOrders(ctx, next) {
      try {
        const user = ctx.state.user
        const { page, limit, skip } = getPagination(ctx.query)
        const { status, keyword } = ctx.query
        let query = {}

        if (status !== undefined && status !== '' && status !== 'all') {
          query.orderStatus = parseInt(status)
        }
        if (keyword) {
          query.$or = [
            { orderNo: { $regex: keyword, $options: 'i' } },
            { id: keyword }
          ]
        }

        if (isMerchant(user) && !isAdmin(user)) {
          const myShops = await ShopInfo.find({ userId: user.id }).select('id')
          const shopIds = myShops.map(s => s.id)
          query.shopId = { $in: shopIds }
        }

        const list = await OrderInfo.find(query).sort({createdAt: -1}).skip(skip).limit(limit).lean()
        
        // Fetch shop names for the list
        const extractedShopIds = [...new Set(list.map(item => item.shopId ? item.shopId.toString() : null).filter(id => !!id))]
        
        // Use mongoose to cast strings to ObjectIds for safer querying if needed, 
        // though Mongoose usually handles this, being explicit helps with .lean()
        const shops = await ShopInfo.find({ _id: { $in: extractedShopIds } }).select('_id shopName').lean()
        
        const shopMap = {}
        shops.forEach(s => {
          shopMap[s._id.toString()] = s.shopName
        })

        const enrichedList = list.map(item => {
          const sIdStr = item.shopId ? item.shopId.toString() : ''
          return {
            ...item,
            shopName: shopMap[sIdStr] || '未知店铺'
          }
        })

        const total = await OrderInfo.countDocuments(query)
        
        ctx.body = { data: enrichedList, total, msg: '获取成功' }
      } catch (e) {
        ctx.status = 500
        ctx.body = { msg: String(e) }
      }
    },
    async listShops(ctx, next) {
      try {
        const user = ctx.state.user
        const { page, limit, skip } = getPagination(ctx.query)
        const { keyword } = ctx.query
        let query = {}

        if (keyword) {
          query.shopName = { $regex: keyword, $options: 'i' }
        }

        if (isMerchant(user) && !isAdmin(user)) {
          query.userId = user.id
        }

        const list = await ShopInfo.find(query).sort({createdAt: -1}).skip(skip).limit(limit)
        const total = await ShopInfo.countDocuments(query)
        
        ctx.body = { data: list, total, msg: '获取成功' }
      } catch (e) {
        ctx.status = 500
        ctx.body = { msg: String(e) }
      }
    },
    async getSystemConfig(ctx, next) {
      try {
        let config = await SystemConfig.findOne()
        if (!config) {
          config = await SystemConfig.create({})
        }
        ctx.body = { data: config, msg: '获取成功' }
      } catch (e) {
        ctx.status = 500
        ctx.body = { msg: String(e) }
      }
    },
    async getPublicSystemConfig(ctx, next) {
      try {
        let config = await SystemConfig.findOne().select('platformName servicePhone announcement showAnnouncement allowNewMerchant aboutUs')
        if (!config) {
          config = await SystemConfig.create({})
        }
        ctx.body = { data: config, msg: '获取成功' }
      } catch (e) {
        ctx.status = 500
        ctx.body = { msg: String(e) }
      }
    }
  },
  post: {
    async updateUser(ctx, next) {
      try {
        const adminUser = ctx.state.user
        if (!isAdmin(adminUser)) {
          ctx.status = 403
          return ctx.body = { msg: '权限不足' }
        }

        const { id, identity, username, phone } = ctx.request.body
        if (!id) {
          ctx.status = 400
          return ctx.body = { msg: 'ID不能为空' }
        }

        const updateData = {}
        if (identity) updateData.identity = identity
        if (username) updateData.username = username
        if (phone) updateData.phone = phone

        const result = await User.findByIdAndUpdate(id, updateData, { new: true })
        if (!result) {
          ctx.status = 404
          return ctx.body = { msg: '用户未找到' }
        }

        ctx.body = { data: result, msg: '更新成功' }
      } catch (e) {
        ctx.status = 500
        ctx.body = { msg: String(e) }
      }
    },
    async approveMerchant(ctx, next) {
      try {
        const adminUser = ctx.state.user
        if (!isAdmin(adminUser)) {
          ctx.status = 403
          return ctx.body = { msg: '权限不足' }
        }

        const { id, approved } = ctx.request.body
        if (!id) return (ctx.body = { msg: 'ID不能为空' }) && (ctx.status = 400)

        const updateData = {
          applyStatus: approved ? 'approved' : 'rejected'
        }
        
        if (approved) {
          // Add merchant role if approved
          const tgUser = await User.findById(id)
          if (!tgUser) return (ctx.body = { msg: '用户未找到' }) && (ctx.status = 404)
          let roles = tgUser.identity || []
          if (!roles.includes('merchant')) {
            roles.push('merchant')
          }
          updateData.identity = roles
        }

        const result = await User.findByIdAndUpdate(id, updateData, { new: true })
        ctx.body = { data: result, msg: approved ? '已开通商家权限' : '已拒绝申请' }
      } catch (e) {
        ctx.status = 500
        ctx.body = { msg: String(e) }
      }
    },
    async banMerchant(ctx, next) {
      try {
        const adminUser = ctx.state.user
        if (!isAdmin(adminUser)) {
          ctx.status = 403
          return ctx.body = { msg: '权限不足' }
        }

        const { id, isBanned } = ctx.request.body
        if (!id) return (ctx.body = { msg: 'ID不能为空' }) && (ctx.status = 400)

        const result = await User.findByIdAndUpdate(id, { isBanned }, { new: true })
        if (!result) return (ctx.body = { msg: '用户未找到' }) && (ctx.status = 404)

        ctx.body = { data: result, msg: isBanned ? '已封禁该账号' : '已解除封禁' }
      } catch (e) {
        ctx.status = 500
        ctx.body = { msg: String(e) }
      }
    },
    async updateSystemConfig(ctx, next) {
      try {
        const user = ctx.state.user
        if (!isAdmin(user)) {
          ctx.status = 403
          return ctx.body = { msg: '权限不足' }
        }
        const updateData = ctx.request.body
        let config = await SystemConfig.findOneAndUpdate({}, updateData, { new: true, upsert: true })
        ctx.body = { data: config, msg: '更新成功' }
      } catch (e) {
        ctx.status = 500
        ctx.body = { msg: String(e) }
      }
    }
  }
}
