const ShopRole = require('../models/ShopRole')
const ShopInfo = require('../models/ShopInfo')
const { can, ACTIONS, PERMISSION_GROUPS, isAdmin, isMerchant } = require('../utils/permissions')

module.exports = {
  get: {
    // 获取权限分组定义（前端渲染多选框用）
    async permissionGroups(ctx, next) {
      ctx.body = {
        data: PERMISSION_GROUPS,
        msg: '获取成功'
      }
    },

    // 获取角色列表 (统一按商家获取全局角色)
    async list(ctx, next) {
      const userId = ctx.state.user.id
      const ownerId = ctx.state.user.ownerId || userId

      // 权限检查
      const canViewRoles = await can(ctx.state.user, ACTIONS.ROLE_CREATE) || 
                           await can(ctx.state.user, ACTIONS.ROLE_UPDATE) ||
                           await can(ctx.state.user, ACTIONS.EMPLOYEE_ASSIGN);
      
      if (!canViewRoles) {
        ctx.status = 403
        return ctx.body = { msg: '无权查看角色列表' }
      }

      // 核心修改：只返回商家的全局通用角色，不再按店铺区分
      const query = { creatorId: ownerId }
      const roles = await ShopRole.find(query).sort({ createdAt: -1 })

      ctx.body = {
        data: {
          content: roles,
          permissionGroups: PERMISSION_GROUPS
        },
        msg: '获取成功'
      }
    },

    // 角色详情
    async detail(ctx, next) {
      const { id } = ctx.query
      if (!id) {
        ctx.status = 400
        return ctx.body = { msg: '角色ID不能为空' }
      }

      const role = await ShopRole.findById(id)
      if (!role) {
        ctx.status = 404
        return ctx.body = { msg: '角色不存在' }
      }

      ctx.body = {
        data: {
          ...role.toJSON(),
          permissionGroups: PERMISSION_GROUPS
        },
        msg: '获取成功'
      }
    }
  },

  post: {
    // 创建角色 (统一创建为商家全局角色)
    async insert(ctx, next) {
      const { name, permissions, color } = ctx.request.body
      const userId = ctx.state.user.id
      const ownerId = ctx.state.user.ownerId || userId

      if (!name) {
        ctx.status = 400
        return ctx.body = { msg: '角色名称不能为空' }
      }

      // 权限检查
      if (!await can(ctx.state.user, ACTIONS.ROLE_CREATE)) {
        ctx.status = 403
        return ctx.body = { msg: '无权创建角色' }
      }

      // 检查同名角色 (在商家全局范围内检查)
      const existingRole = await ShopRole.findOne({ name, creatorId: ownerId })
      if (existingRole) {
        ctx.status = 400
        return ctx.body = { msg: '已存在同名角色' }
      }

      try {
        const roleData = {
          creatorId: ownerId, // 统一记录为商家ID
          name,
          permissions: permissions || [],
          color: color || '#0A84FF'
        }
        
        const role = new ShopRole(roleData)
        const err = role.validateSync()
        if (err) {
          ctx.status = 400
          return ctx.body = { msg: '数据校验失败: ' + err.message }
        }

        const result = await role.save()
        ctx.body = { data: result, msg: '创建成功' }
      } catch (error) {
        console.error('创建角色失败:', error)
        ctx.status = 500
        ctx.body = { msg: '创建失败，请联系管理员' }
      }
    },

    // 更新角色
    async update(ctx, next) {
      const { id, name, permissions, color } = ctx.request.body

      if (!id) {
        ctx.status = 400
        return ctx.body = { msg: '角色ID不能为空' }
      }

      const role = await ShopRole.findById(id)
      if (!role) {
        ctx.status = 404
        return ctx.body = { msg: '角色不存在' }
      }

      // 权限检查
      if (!await can(ctx.state.user, ACTIONS.ROLE_UPDATE)) {
        ctx.status = 403
        return ctx.body = { msg: '无权修改角色' }
      }

      try {
        const updateData = {}
        if (name !== undefined) updateData.name = name
        if (permissions !== undefined) updateData.permissions = permissions
        if (color !== undefined) updateData.color = color

        const result = await ShopRole.updateOne(
          { _id: id },
          { $set: updateData },
          { runValidators: true }
        )

        if (result.matchedCount > 0) {
          ctx.body = { msg: '修改成功' }
        } else {
          ctx.status = 500
          ctx.body = { msg: '修改失败' }
        }
      } catch (error) {
        console.error('更新角色失败:', error)
        ctx.status = 500
        ctx.body = { msg: '修改失败' }
      }
    },

    // 删除角色
    async delete(ctx, next) {
      const { id } = ctx.request.body

      if (!id) {
        ctx.status = 400
        return ctx.body = { msg: '角色ID不能为空' }
      }

      const role = await ShopRole.findById(id)
      if (!role) {
        ctx.status = 404
        return ctx.body = { msg: '角色不存在' }
      }

      // 权限检查
      if (!await can(ctx.state.user, ACTIONS.ROLE_DELETE)) {
        ctx.status = 403
        return ctx.body = { msg: '无权删除角色' }
      }

      // 自动解绑所有绑定该角色的员工（改为无角色状态）
      const EmployeeShopIds = require('../models/EmployeeShopIds')
      const updateResult = await EmployeeShopIds.updateMany({ roleId: id }, { $set: { roleId: null } })
      const affectedCount = updateResult.modifiedCount || 0
 
      try {
        const result = await ShopRole.delete({ _id: id })
        if (result.modifiedCount || result.matchedCount) {
          ctx.body = { data: { affectedCount }, msg: '删除成功' }
        } else {
          ctx.status = 500
          ctx.body = { msg: '删除失败' }
        }
      } catch (error) {
        console.error('删除角色失败:', error)
        ctx.status = 500
        ctx.body = { msg: '删除失败' }
      }
    }
  }
}
