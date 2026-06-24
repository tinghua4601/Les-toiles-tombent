const { getPermissionGroups, getRoleDetail, createRole, updateRole } = require('../../../api/role')

const COLOR_OPTIONS = ['#0A84FF', '#34C759', '#FF9500', '#FF3B30', '#AF52DE', '#5856D6', '#FF2D55', '#00C7BE']

Page({
  data: {
    navHeight: 0,
    roleId: '',
    isEdit: false,
    colorOptions: COLOR_OPTIONS,
    permissionGroups: [],
    formData: {
      name: '',
      color: '#0A84FF',
      permissions: []
    }
  },
  onLoad(options) {
    this.setData({
      roleId: options.roleId || '',
      isEdit: !!options.roleId
    })
    this.loadPermissionGroups()
    if (options.roleId) {
      this.loadRoleDetail(options.roleId)
    }
  },
  onNavHeight(e) {
    this.setData({ navHeight: e.detail.height })
  },
  async loadPermissionGroups() {
    try {
      const res = await getPermissionGroups()
      if (res && res.data) {
        this.setData({ permissionGroups: res.data })
      }
    } catch (e) {
      console.error(e)
    }
  },
  async loadRoleDetail(roleId) {
    try {
      const res = await getRoleDetail({ id: roleId })
      if (res && res.data) {
        this.setData({
          formData: {
            name: res.data.name || '',
            color: res.data.color || '#0A84FF',
            permissions: res.data.permissions || []
          }
        })
      }
    } catch (e) {
      console.error(e)
    }
  },
  onInputName(e) {
    this.setData({ 'formData.name': e.detail.value })
  },
  onSelectColor(e) {
    const color = e.currentTarget.dataset.color
    this.setData({ 'formData.color': color })
  },
  onTogglePermission(e) {
    const key = e.currentTarget.dataset.key
    let permissions = [...this.data.formData.permissions]
    const index = permissions.indexOf(key)
    if (index > -1) {
      permissions.splice(index, 1)
    } else {
      permissions.push(key)
    }
    this.setData({ 'formData.permissions': permissions })
  },
  onToggleGroup(e) {
    const groupIndex = e.currentTarget.dataset.index
    const group = this.data.permissionGroups[groupIndex]
    const allKeys = group.items.map(item => item.key)
    let permissions = [...this.data.formData.permissions]
    
    const allSelected = allKeys.every(key => permissions.includes(key))
    if (allSelected) {
      permissions = permissions.filter(p => !allKeys.includes(p))
    } else {
      for (const key of allKeys) {
        if (!permissions.includes(key)) permissions.push(key)
      }
    }
    this.setData({ 'formData.permissions': permissions })
  },
  async onSubmit() {
    const { formData, shopId, roleId, isEdit } = this.data
    if (!formData.name.trim()) {
      return wx.showToast({ title: '请输入角色名称', icon: 'none' })
    }
    try {
      if (isEdit) {
        await updateRole({ id: roleId, ...formData })
        wx.showToast({ title: '修改成功', icon: 'success' })
      } else {
        await createRole({ 
          ...formData 
        })
        wx.showToast({ title: '创建成功', icon: 'success' })
      }
      setTimeout(() => wx.navigateBack(), 800)
    } catch (err) {
      wx.showToast({ title: err.msg || '操作失败', icon: 'none' })
    }
  },
  onCancel() {
    wx.navigateBack()
  }
})
