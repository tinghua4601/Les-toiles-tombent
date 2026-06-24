const { getRoleList, deleteRole } = require('../../../api/role')
import { hasPermission } from '../../../utils/permissions'
import { shopDetail } from '../../../api/shop'

Page({
  data: {
    navHeight: 0,
    roles: [],
    loading: true,
    authFlags: {
      canCreate: false,
      canEdit: false,
      canDelete: false
    }
  },
  onLoad(options) {
    this.computeAuthFlags()
  },
  async computeAuthFlags() {
    const flags = {
      canCreate: hasPermission('role:create', null),
      canEdit: hasPermission('role:update', null),
      canDelete: hasPermission('role:delete', null)
    }

    this.setData({ authFlags: flags })
  },
  onShow() {
    this.loadRoles()
  },
  onNavHeight(e) {
    this.setData({ navHeight: e.detail.height })
  },
  async loadRoles() {
    this.setData({ loading: true })
    try {
      const infoData = JSON.parse(wx.getStorageSync('infoData') || "{}")
      const req = {
        ownerId: infoData.userId || ''
      }
      const res = await getRoleList(req)
      const { content = [], permissionGroups = [] } = res.data || {}
      
      // 构建权限映射表
      const permMap = {}
      permissionGroups.forEach(group => {
        group.items.forEach(item => {
          permMap[item.key] = item.label
        })
      })

      // 汉化权限名称
      const roles = content.map(role => {
        return {
          ...role,
          permissions: (role.permissions || []).map(p => permMap[p] || p)
        }
      })

      this.setData({ roles })
    } catch (e) {
      console.error(e)
    }
    this.setData({ loading: false })
  },
  onAddRole() {
    if (!this.data.authFlags.canCreate) {
      return wx.showToast({ title: '暂无创建角色权限', icon: 'none' })
    }
    wx.navigateTo({
      url: `/pages/role/addOrEdit/index`
    })
  },
  onEditRole(e) {
    if (!this.data.authFlags.canEdit) {
      return wx.showToast({ title: '暂无编辑角色权限', icon: 'none' })
    }
    const role = e.currentTarget.dataset.role
    wx.navigateTo({
      url: `/pages/role/addOrEdit/index?roleId=${role.id}`
    })
  },
  onDeleteRole(e) {
    if (!this.data.authFlags.canDelete) {
      return wx.showToast({ title: '暂无删除角色权限', icon: 'none' })
    }
    const role = e.currentTarget.dataset.role
    wx.showModal({
      title: '确认删除',
      content: `确定要删除角色「${role.name}」吗？删除后，已绑定该角色的员工将变为「无岗位」状态，权限自动降级为「仅可查看」。`,
      success: async (res) => {
        if (res.confirm) {
          try {
            const result = await deleteRole({ id: role.id })
            const affectedCount = result.data?.affectedCount || 0
            
            wx.showModal({
              title: '删除成功',
              content: affectedCount > 0 
                ? `该角色已删除，${affectedCount} 名员工已变为「无岗位」状态（降级为仅可查看权限）。` 
                : '该角色已删除。',
              showCancel: false,
              confirmText: '我知道了',
              success: () => {
                this.loadRoles()
              }
            })
          } catch (err) {
            wx.showToast({ title: err.msg || '删除失败', icon: 'none' })
          }
        }
      }
    })
  }
})
