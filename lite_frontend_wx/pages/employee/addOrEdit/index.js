import { employeeInsert, ownerInsert, employeeUpdate, employeeDetail } from '../../../api/employee'
import { uploadImage } from '../../../api/common'
import { getRoleList } from '../../../api/role'

Page({
  data: {
    isEdit: false,
    employeeId: '',
    formData: {
      name: '',
      phone: '',
      frontImage: '',
      backImage: '',
      remark: '',
      roleId: ''
    },
    shopRoles: [],
    shopId: null,
    infoData: {},
    navHeight: 0
  },

  async onLoad(options) {
    let infoData = JSON.parse(wx.getStorageSync('infoData') || "{}")
    this.setData({
      infoData,
    })
    const isEdit = !!options.employeeId
    this.setData({
      isEdit,
      employeeId: options.employeeId || '',
      shopId: options.shopId
    })
    // 加载商家全局角色列表
    this.loadRoles()
    
    // 如果是编辑模式，加载员工数据
    if (isEdit) {
      await this.loadEmployeeData(options.employeeId)
    }
  },

  // 加载角色列表 (全局)
  async loadRoles() {
    try {
      const res = await getRoleList({}) // 不传 shopId，获取全局角色
      this.setData({ shopRoles: res.data.content || [] })
    } catch (e) {
      console.error('加载角色失败:', e)
    }
  },

  // 加载员工数据（编辑模式）
  async loadEmployeeData(id) {
    try {
      wx.showLoading({ title: '加载中...', mask: true })
      const res = await employeeDetail({ id, shopId: this.data.shopId || ''})
      wx.hideLoading()

      if (res && res.data) {
        const employeeData = res.data
        // 核心修复：回显时，从嵌套的关联关系中提取 roleId
        if (employeeData.employeeShopIds) {
          employeeData.roleId = employeeData.employeeShopIds.roleId || ''
        }
        this.setData({
          formData: employeeData
        })
      } else {
        wx.showToast({
          title: '员工数据不存在',
          icon: 'none'
        })
      }
    } catch (error) {
      wx.hideLoading()
      console.error('加载员工数据失败:', error)
      wx.showToast({
        title: '加载员工数据失败',
        icon: 'none'
      })
    }
  },

  // 选择角色
  selectRole(e) {
    const { id } = e.currentTarget.dataset
    this.setData({
      'formData.roleId': id
    })
  },

  // 选择图片
  async chooseImage(e) {
    const { type } = e.currentTarget.dataset

    try {
      const res = await wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        sizeType: ['compressed']
      })

      if (res.tempFiles && res.tempFiles.length > 0) {
        const tempFilePath = res.tempFiles[0].tempFilePath

        // 检查图片大小
        const fileSize = res.tempFiles[0].size
        if (fileSize > 1024 * 1024) { // 1MB
          // 压缩图片
          const compressRes = await wx.compressImage({
            src: tempFilePath,
            quality: 80
          })
          await this.uploadImage(compressRes.tempFilePath, type)
        } else {
          await this.uploadImage(tempFilePath, type)
        }
      }
    } catch (error) {
      console.error('选择图片失败:', error)
      wx.showToast({
        title: '选择图片失败',
        icon: 'none'
      })
    }
  },

  // 上传图片
  async uploadImage(filePath, type) {
    wx.showLoading({ title: '上传中...', mask: true })

    const result = await uploadImage(filePath, { path: 'employee' })
    console.log(result, '?')
    wx.hideLoading()

    if (result && result.url) {
      const fieldName = type === 'front' ? 'frontImage' : 'backImage'
      this.setData({
        [`formData.${fieldName}`]: result.url
      })

      wx.showToast({
        title: '上传成功',
        icon: 'success'
      })
    } else {
      wx.showToast({
        title: '上传失败',
        icon: 'none'
      })
    }
  },

  // 预览图片
  previewImage(e) {
    const { url } = e.currentTarget.dataset
    wx.previewImage({
      urls: [url],
      current: url
    })
  },

  // 删除图片
  deleteImage(e) {
    const { type } = e.currentTarget.dataset
    const fieldName = type === 'front' ? 'frontImage' : 'backImage'

    wx.showModal({
      title: '确认删除',
      content: '确定要删除这张图片吗？',
      success: (res) => {
        if (res.confirm) {
          this.setData({
            [`formData.${fieldName}`]: ''
          })
        }
      }
    })
  },

  // 输入框变化处理
  onInputChange(e) {
    const { field } = e.currentTarget.dataset
    const { value } = e.detail

    this.setData({
      [`formData.${field}`]: value
    })
  },

  // 文本域变化处理
  onTextareaChange(e) {
    const { field } = e.currentTarget.dataset
    const { value } = e.detail

    this.setData({
      [`formData.${field}`]: value
    })
  },

  // 表单验证
  validateForm() {
    const { formData } = this.data

    if (!formData.name.trim()) {
      wx.showToast({
        title: '请输入员工姓名',
        icon: 'none'
      })
      return false
    }

    if (!formData.phone.trim()) {
      wx.showToast({
        title: '请输入手机号',
        icon: 'none'
      })
      return false
    }

    // 手机号格式验证
    const phoneRegex = /^1[3-9]\d{9}$/
    if (!phoneRegex.test(formData.phone)) {
      wx.showToast({
        title: '请输入正确的手机号',
        icon: 'none'
      })
      return false
    }

    if (this.data.shopId && !formData.roleId) {
      wx.showToast({
        title: '请选择员工角色',
        icon: 'none'
      })
      return false
    }

    // if (!formData.frontImage) {
    //   wx.showToast({
    //     title: '请上传身份证正面',
    //     icon: 'none'
    //   })
    //   return false
    // }

    // if (!formData.backImage) {
    //   wx.showToast({
    //     title: '请上传身份证反面',
    //     icon: 'none'
    //   })
    //   return false
    // }

    return true
  },

  // 提交表单
  async onSubmit() {
    if (!this.validateForm()) {
      return
    }

    const { formData, isEdit, employeeId } = this.data

    try {
      wx.showLoading({ title: isEdit ? '更新中...' : '保存中...', mask: true })

      let result
      if (isEdit) {
        result = await employeeUpdate({
          id: employeeId,
          shopId: this.data.shopId,
          ...formData
        })
      } else {
        result = await employeeInsert({
          shopId: this.data.shopId,
          ...formData
        })
      }

      wx.hideLoading()

      if (result) {
        wx.showToast({
          title: isEdit ? '更新成功' : '保存成功',
          icon: 'success'
        })

        setTimeout(() => {
          wx.navigateBack()
        }, 1500)
      } else {
        wx.showToast({
          title: isEdit ? '更新失败' : '保存失败',
          icon: 'none'
        })
      }
    } catch (error) {
      wx.hideLoading()
      console.error('提交失败:', error)
      wx.showToast({
        title: isEdit ? '更新失败' : '保存失败',
        icon: 'none'
      })
    }
  },

  // 取消操作
  onCancel() {
    wx.showModal({
      title: '确认取消',
      content: '确定要取消编辑吗？未保存的内容将丢失。',
      success: (res) => {
        if (res.confirm) {
          wx.navigateBack()
        }
      }
    })
  },
  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  }
})