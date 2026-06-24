const User = require('../models/User')
const EmployeeInfo = require('../models/EmployeeInfo')
const EmployeeShopIds = require('../models/EmployeeShopIds')
const { can, ACTIONS, isAdmin, isMerchant } = require('../utils/permissions')
const ShopInfo = require('../models/ShopInfo')
// 格式错误提醒
function cleanErrorMessage(err) {
  if (err.name !== 'ValidationError') return err.message

  const messages = Object.values(err.errors).map((e) =>
    e.message.replace(/^[a-zA-Z0-9_.]+:\s*/, '')
  )

  return messages.join('；')
}

module.exports = {
  get: {
    async list(ctx, next) {
      let { identity = null, page = 0, size = 10, shopId = null } = ctx.query
      let req = { identity, shopId }
      if (!req['identity']) delete req['identity']
      if (!req['shopId']) delete req['shopId']

      // 权限检查：使用统一的 can 函数
      if (shopId) {
        // 严格模式：只检查查看权限（can 函数内部已优化，不再需要手动查库）
        if (!await can(ctx.state.user, ACTIONS.EMPLOYEE_VIEW, shopId)) {
          return (ctx.body = { msg: '无权限查看该店铺员工' }) && (ctx.status = 403)
        }
      }

      let employeeShopIds = await EmployeeShopIds.find(req).skip(page * size).limit(size)
      employeeShopIds = employeeShopIds.map((doc) => doc.toJSON())
      let content = []
      const ShopRole = require('../models/ShopRole')
      for (let i of employeeShopIds) {
        if (!i.employeeId) continue
        let obj = await EmployeeInfo.findOne({_id: i.employeeId})
        if (!obj) continue
        obj = obj.toJSON()
        
        // 联查角色信息以获取颜色
        let roleInfo = null
        if (i.roleId) {
          roleInfo = await ShopRole.findById(i.roleId)
        }
        
        content.push({
          ...obj, 
          identity: i.identity, 
          roleId: i.roleId,
          roleName: roleInfo ? roleInfo.name : (i.identity === 'cleaner' ? '保洁' : '普通员工'),
          roleColor: roleInfo ? roleInfo.color : '#8e8e93'
        })
      }
      const total = await EmployeeInfo.countDocuments(req)
      ctx.body = {
        data: {
          content,
          pagination: {
            page,
            size,
            total
          }
        },
        msg: '查询成功'
      }
    },
    // 商家添加的员工
    async ownerList (ctx, next) {
      let { page = 0, size = 50 } = ctx.query
      let ownerId = ctx.query.ownerId

      // 如果没有传 ownerId，后端自动根据当前登录身份推断
      if (!ownerId) {
        if (isMerchant(ctx.state.user) || isAdmin(ctx.state.user)) {
          ownerId = ctx.state.user.id
        } else {
          // 店员身份：查找其对应的老板 ID
          const empRecord = await EmployeeInfo.findOne({ userId: ctx.state.user.id })
          ownerId = empRecord ? empRecord.ownerId : null
        }
      }

      if (!ownerId) {
        return (ctx.body = { msg: '无法确定所属商家ID', data: { content: [] } })
      }

      // const mongoose = require('mongoose')
      // const toObjectId = (id) => {
      //   try { return mongoose.Types.ObjectId(id) } catch (e) { return id }
      // }

      let req = {
        $or: [
          { ownerId: ownerId.toString() },
          // { creatorId: ownerId.toString()  }
        ]
      }
      const total = await EmployeeInfo.countDocuments(req)
      let queryData = await EmployeeInfo.find(
        req,
        { __v: false }
      )
        .skip(page * size)
        .limit(size)
      console.log(req, queryData, 'queryData')
      queryData = queryData.map((doc) => doc.toJSON())
      for (let i of queryData) {
        let employeeShopIds = await EmployeeShopIds.find({employeeId: i.id})
        i['employeeShopIds'] = employeeShopIds
      }
      ctx.body = {
        data: {
          content: queryData,
          pagination: {
            page,
            size,
            total
          }
        },
        msg: '查询成功'
      }
    },
    // 员工详情
    async detail(ctx, next) {
      let { id, shopId } = ctx.query
      if (!id) {
        return (ctx.body = { msg: '员工ID不能为空' }) && (ctx.status = 400)
      }
      try {
        let employeeData = await EmployeeInfo.findOne({ _id: id }, { __v: false })
        if (!employeeData) {
          return (ctx.body = { msg: '员工不存在' }) && (ctx.status = 404)
        }

        // 权限检查：优先校验店铺级别权限
        const { can, ACTIONS, isMerchant } = require('../utils/permissions')
        if (shopId) {
          if (!await can(ctx.state.user, ACTIONS.EMPLOYEE_VIEW, shopId)) {
            return (ctx.body = { msg: '无权限访问该店铺员工详情' }) && (ctx.status = 403)
          }
        } else {
          // 全局档案访问权限
          const isCreator = employeeData.creatorId && employeeData.creatorId.toString() === ctx.state.user.id
          if (!isCreator && !isMerchant(ctx.state.user)) {
            return (ctx.body = { msg: '无权限访问该员工档案' }) && (ctx.status = 403)
          }
        }
        let req = {
          employeeId: id,
        }
        if (shopId) req['shopId'] = shopId
        let employeeShopIds = await EmployeeShopIds.find(req)
        ctx.body = {
          data: {
            ...employeeData.toJSON(),
            employeeShopIds
          },
          msg: '查询成功'
        }
      } catch (err) {
        return (ctx.body = { msg: '查询失败' }) && (ctx.status = 500)
      }
    }
  },
  post: {
    // 添加信息
    async insert(ctx, next) {
      let { frontImage, backImage, name, phone, remark, shopId, roleId } = ctx.request.body
      
      // 1. 基本校验
      if (!phone || !name) return (ctx.body = { msg: '姓名和手机号不能为空' }) && (ctx.status = 400)
      if (phone == ctx.state.user.phone) return (ctx.body = { msg: '不能添加自己为员工' }) && (ctx.status = 400)

      const { can, ACTIONS } = require('../utils/permissions')
      
      // 2. 权限检查
      if (shopId) {
        const shop = await ShopInfo.findOne({ _id: shopId })
        if (!await can(ctx.state.user, ACTIONS.EMPLOYEE_ASSIGN, shopId, shop)) {
          return (ctx.body = { msg: '无权限将员工分配至该店铺' }) && (ctx.status = 403)
        }
      } else {
        if (!await can(ctx.state.user, ACTIONS.EMPLOYEE_CREATE)) {
          return (ctx.body = { msg: '无权限创建员工档案' }) && (ctx.status = 403)
        }
      }

      // 3. 查找全局档案和关联关系
      let userData = await User.findOne({ phone })
      let employeeInfo = await EmployeeInfo.findOne({ phone })
      
      // 4. 如果档案已存在
      if (employeeInfo) {
        if (!shopId) {
          return (ctx.body = { msg: '员工档案已存在' }) && (ctx.status = 400)
        }
        
        // 检查该店铺是否已有关联
        let alreadyInShop = await EmployeeShopIds.findOne({ employeeId: employeeInfo._id, shopId })
        if (alreadyInShop) {
          return (ctx.body = { msg: '该员工已在当前店铺中' }) && (ctx.status = 400)
        }

        // 档案存在但该店没有 -> 只创建关联
        let rel = new EmployeeShopIds({
          creatorId: ctx.state.user.id,
          shopId,
          userId: userData ? userData.id : (employeeInfo.userId || ''),
          employeeId: employeeInfo._id,
          roleId: roleId || null,
        })
        await rel.save()
        
        // 同步更新用户身份
        if (userData) {
          await User.updateOne(
            { _id: userData.id },
            { $addToSet: { identity: `staff:${shopId}` } }
          )
        }
        return ctx.body = { msg: '添加成功', data: rel }
      }

      // 5. 档案不存在 -> 创建档案 (+ 关联)
      let newEmployee = new EmployeeInfo({
        creatorId: ctx.state.user.id,
        ownerId: ctx.state.user.ownerId || ctx.state.user.id,
        name,
        phone,
        remark,
        frontImage,
        backImage,
        userId: userData ? userData.id : ''
      })
      
      await newEmployee.save()

      if (shopId) {
        let rel = new EmployeeShopIds({
          creatorId: ctx.state.user.id,
          shopId,
          userId: userData ? userData.id : '',
          employeeId: newEmployee._id,
          roleId: roleId || null,
        })
        await rel.save()
        
        if (userData) {
          await User.updateOne(
            { _id: userData.id },
            { $addToSet: { identity: `staff:${shopId}` } }
          )
        }
        ctx.body = { msg: '添加成功', data: rel }
      } else {
        if (roleId && userData) {
          await User.updateOne(
            { _id: userData.id },
            { $addToSet: { identity: `staff:global` } }
          )
        }
        ctx.body = { msg: '档案创建成功', data: newEmployee }
      }
    },
    // 更新已添加的员工标签等信息
    async updateAdded(ctx, next) {
      let { shopId, userId, employeeId, identity, roleId } = ctx.request.body
      
      if (!shopId || !employeeId) {
        ctx.status = 400
        return ctx.body = { msg: '店铺ID和员工ID不能为空' }
      }

      // 权限检查
      const shop = await ShopInfo.findOne({ _id: shopId })
      if (!await can(ctx.state.user, ACTIONS.EMPLOYEE_ASSIGN, shopId, shop)) {
        return (ctx.body = { msg: '无权限分配店员' }) && (ctx.status = 403)
      }

      try {
        // 1. 查找该员工在该店铺的关联关系
        let rel = await EmployeeShopIds.findOne({ employeeId, shopId })
        
        // 2. 准备更新或创建的数据
        let updateData = {
          updatedById: ctx.state.user.id,
          userId: userId || '',
          identity: identity || '',
          roleId: roleId || null
        }
        
        if (!rel) {
          // 创建新关联
          const newRel = new EmployeeShopIds({
            creatorId: ctx.state.user.id,
            shopId,
            employeeId,
            ...updateData
          })
          await newRel.save()
          
          // 同步更新用户身份
          if (userId && userId.length === 24) {
            await User.updateOne(
              { _id: userId },
              { $addToSet: { identity: `staff:${shopId}` } }
            )
          }
          ctx.body = { msg: '添加成功' }
        } else {
          // 更新现有关联
          await EmployeeShopIds.updateOne(
            { _id: rel._id },
            { $set: updateData }
          )
          ctx.body = { msg: '修改成功' }
        }
      } catch (error) {
        console.error('updateAdded error:', error)
        ctx.status = 500
        ctx.body = { msg: `操作失败: ${error.message}` }
      }
    },
    async updateData(ctx, next) {
      let { id, frontImage, backImage, name, phone, remark, shopId, employeeShopIds } = ctx.request.body
      
      if (!id) {
        return (ctx.body = { msg: '员工ID不能为空' }) && (ctx.status = 400)
      }
      
      let userData = await User.findOne({ phone })
      const { can, ACTIONS } = require('../utils/permissions')
      
      if (shopId) {
        const shop = await ShopInfo.findOne({ _id: shopId })
        if (!await can(ctx.state.user, ACTIONS.EMPLOYEE_UPDATE, shopId, shop)) {
          return (ctx.body = { msg: '无权限修改该店铺员工' }) && (ctx.status = 403)
        }
      } else {
        if (!await can(ctx.state.user, ACTIONS.EMPLOYEE_UPDATE)) {
          return (ctx.body = { msg: '无权限修改员工档案' }) && (ctx.status = 403)
        }
      }
      if (userData && userData.phone == ctx.state.user.phone) return (ctx.body = { msg: '不能操作自己' }) && (ctx.status = 400)

      try {
        let employeeData = await EmployeeInfo.findOne({ _id: id })
        if (!employeeData) {
          return (ctx.body = { msg: '员工未找到或无权限修改' }) && (ctx.status = 404)
        }
        
        let updatedData = {}

        // 如果是商家或者该记录的创建者，拥有最高修改权（可修改敏感字段如身份证图）
        const isFullAccess = isMerchant(ctx.state.user) || (employeeData.creatorId && employeeData.creatorId.toString() === ctx.state.user.id)
        
        if (isFullAccess) {
          updatedData = {
            updatedById: ctx.state.user.id,
            frontImage, 
            backImage, 
            name, 
            phone, 
            remark
          }
        } else {
          // 普通管理者只能修改基本信息
          updatedData = {
            updatedById: ctx.state.user.id,
            name,
            phone,
            remark
          }
        }
        
        let updatedInfo = await EmployeeInfo.updateOne(
          { _id: id },
          {
            $set: updatedData
          },
          {
            runValidators: true,
            context: 'query'
          }
        )
        if (shopId && ctx.request.body.roleId) {
          const newRoleId = ctx.request.body.roleId
          await EmployeeShopIds.updateOne(
            { shopId, employeeId: id },
            {
              $set: {
                roleId: newRoleId
              }
            }
          )
        }
        
        if (updatedInfo.matchedCount > 0) {
          ctx.body = { msg: '修改成功' }
        } else {
          ctx.body = { msg: '修改失败' }
          ctx.status = 500
        }
      } catch (err) {
        ctx.body = { msg: cleanErrorMessage(err) || '修改失败' }
        ctx.status = 500
      }
    },
    // 删除员工（支持从店铺移除或完全从系统注销）
    async delete(ctx, next) {
      let { id, shopId } = ctx.request.body
      if (!id) {
        return (ctx.body = { msg: '员工ID不能为空' }) && (ctx.status = 400)
      }
      try {
        let employeeData = await EmployeeInfo.findOne({ _id: id })
        if (!employeeData) {
          return (ctx.body = { msg: '员工不存在' }) && (ctx.status = 404)
        }

        // 安全校验：防止非商家身份的员工误删自己（导致失去管理权限）
        if (employeeData.userId && employeeData.userId === ctx.state.user.id && !isMerchant(ctx.state.user)) {
          return (ctx.body = { msg: '为了防止失去管理权限，员工不能移除/注销自己' }) && (ctx.status = 403)
        }

        // 1. 如果指定了 shopId -> 执行“从店铺移除”逻辑
        if (shopId) {
          const shop = await ShopInfo.findOne({ _id: shopId })
          if (!await can(ctx.state.user, ACTIONS.EMPLOYEE_REMOVE, shopId, shop)) {
            return (ctx.body = { msg: '无权限从该店铺移除员工' }) && (ctx.status = 403)
          }

          let oldRel = await EmployeeShopIds.findOne({ employeeId: id, shopId })
          if (oldRel) {
            await User.updateOne({ phone: employeeData.phone }, {
              $pull: { identity: `staff:${shopId}` }
            })
            await EmployeeShopIds.delete({ _id: oldRel._id })
            ctx.body = { msg: '员工已从该店铺中移除' }
          } else {
            ctx.body = { msg: '员工未关联该店铺' }
          }
        } 
        // 2. 如果没指定 shopId -> 执行“全局注销”逻辑
        else {
          // 权限检查
          if (!await can(ctx.state.user, ACTIONS.EMPLOYEE_DELETE)) {
            return (ctx.body = { msg: '无权限删除员工档案' }) && (ctx.status = 403)
          }

          // 清除用户身上关联的所有该商家店铺的身份
          let rels = await EmployeeShopIds.find({ employeeId: id })
          for (let rel of rels) {
            await User.updateOne({ phone: employeeData.phone }, {
              $pull: { identity: `staff:${rel.shopId}` }
            })
          }
          
          await EmployeeInfo.delete({ _id: id })
          await EmployeeShopIds.delete({ employeeId: id }) // 这里的 delete 是 mongoose-delete 的批量软删
          
          ctx.body = { msg: '员工档案已彻底注销' }
        }
      } catch (error) {
        console.error('删除员工失败:', error)
        ctx.body = { msg: `操作失败: ${error.message}` }
        ctx.status = 500
      }
    },
    
  }
}
