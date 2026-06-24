import { userBecomeMerchant, userProfile } from '../../../api/personalCenter'
import { uploadImage } from '../../../api/common'
import { formatTime } from '../../../utils/index'
import { adminGetPublicSystemConfig } from '../../../api/admin'

Page({
  data: {
    formData: {
      name: '',
      phone: ''
    },
    fileList: [],
    agreedToTerms: false,
    canSubmit: false,
    navHeight: 0,
    applyStatus: 'none', // none, pending, approved, rejected
    applyTimeStr: '',
    loading: true,
    recruitmentDisabled: false
  },
  onNavHeight(e) {
    this.setData({ navHeight: e.detail.height })
  },

  async onLoad(options) {
    this.fetchStatus()
    this.checkRecruitmentStatus()
  },

  async checkRecruitmentStatus() {
    try {
      const res = await adminGetPublicSystemConfig()
      if (res && res.data) {
        if (res.data.allowNewMerchant === false) {
          this.setData({ recruitmentDisabled: true })
        }
      }
    } catch (e) {}
  },

  async fetchStatus() {
    this.setData({ loading: true })
    try {
      const res = await userProfile()
      if (res && res.data) {
        const user = res.data
        this.setData({
          applyStatus: user.applyStatus || 'none',
          applyTimeStr: user.applyTime ? formatTime(new Date(user.applyTime)) : '',
          'formData.phone': user.phone || this.data.formData.phone,
          'formData.name': user.name || '',
          loading: false
        })
        
        if (user.businessLicense) {
          this.setData({
            fileList: [{ url: user.businessLicense, isImage: true }]
          })
        }
      }
    } catch (e) {
      this.setData({ loading: false })
      console.error('获取状态失败:', e)
    }
    this.checkCanSubmit()
  },

  // 输入框变化处理
  onInputChange(e) {
    const { field } = e.currentTarget.dataset
    const { value } = e.detail
    
    this.setData({
      [`formData.${field}`]: value
    })
    this.checkCanSubmit()
  },

  // 切换协议同意状态
  toggleAgreement() {
    this.setData({
      agreedToTerms: !this.data.agreedToTerms
    })
    this.checkCanSubmit()
  },

  async afterRead(event) {
    const { file } = event.detail
    const { fileList } = this.data
    
    wx.showLoading({ title: '上传中...' })
    
    try {
      const result = await uploadImage(file.url)
      this.setData({
        fileList: [...fileList, { ...file, url: result.url }]
      })
      this.checkCanSubmit()
      wx.hideLoading()
    } catch (error) {
      wx.hideLoading()
      wx.showToast({ title: '上传失败', icon: 'none' })
      console.error('上传图片失败:', error)
    }
  },

  deleteImage(event) {
    const { index } = event.detail
    const { fileList } = this.data
    fileList.splice(index, 1)
    this.setData({ fileList })
    this.checkCanSubmit()
  },

  // 查看协议
  viewAgreement(e) {
    const { type } = e.currentTarget.dataset
    const typeMap = {
      'user': '/pages/personalCenter/agreement/user-agreement',
      'privacy': '/pages/personalCenter/agreement/privacy-policy',
      'compliance': '/pages/personalCenter/agreement/merchant-compliance'
    }
    const url = typeMap[type] || typeMap['user']
    
    wx.navigateTo({
      url
    })
  },

  // 检查是否可以提交
  checkCanSubmit() {
    const { formData, agreedToTerms, fileList } = this.data
    const canSubmit = formData.name.trim() && 
                      formData.phone.trim() &&
                      fileList.length > 0 &&
                      agreedToTerms
    
    this.setData({
      canSubmit
    })
  },

  // 表单验证
  validateForm() {
    const { formData } = this.data
    
    if (!formData.name.trim()) {
      wx.showToast({
        title: '请输入真实姓名',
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
    
    const phoneRegex = /^1[3-9]\d{9}$/
    if (!phoneRegex.test(formData.phone)) {
      wx.showToast({
        title: '请输入正确的手机号',
        icon: 'none'
      })
      return false
    }
    
    if (this.data.fileList.length === 0) {
      wx.showToast({
        title: '请上传营业执照',
        icon: 'none'
      })
      return false
    }
    
    if (!this.data.agreedToTerms) {
      wx.showToast({
        title: '请先同意用户协议和隐私政策',
        icon: 'none'
      })
      return false
    }
    
    return true
  },

  // 提交申请
  async onSubmit() {
    if (this.data.recruitmentDisabled && (this.data.applyStatus === 'none' || this.data.applyStatus === 'rejected')) {
      wx.showModal({
        title: '暂停申请',
        content: '抱歉，系统目前暂不开放新合作意向申请，请稍后再试或联系客服。',
        showCancel: false
      })
      return
    }

    if (!this.data.canSubmit) {
      return
    }
    
    if (!this.validateForm()) {
      return
    }
    
    try {
      wx.showLoading({ title: '提交中...', mask: true })
      
      // 准备提交数据
      const submitData = {
        name: this.data.formData.name,
        phone: this.data.formData.phone,
        businessLicense: this.data.fileList[0].url,
        agreedCompliance: this.data.agreedToTerms // 借用已有的同意状态
      }
      
      // 调用成为商家接口
      const result = await userBecomeMerchant(submitData)
      
      wx.hideLoading()
      
      if (result) {
        wx.showModal({
          title: '已提交',
          content: '您的合作意向已提交，请联系客服处理。',
          showCancel: false,
          confirmText: '我知道了',
          success: () => {
            this.fetchStatus() // 重新获取状态跳转到 Pending 视图
          }
        })
      } else {
        throw new Error(result.msg || '提交失败')
      }
      
    } catch (error) {
      wx.hideLoading()
      console.error('提交申请失败:', error)
      wx.showToast({
        title: error.message || '提交失败，请重试',
        icon: 'none'
      })
    }
  },

  // 返回中心
  onBack() {
    wx.navigateBack()
  },

  // 取消操作 (表单填写时)
  onCancel() {
    if (this.data.applyStatus === 'approved' || this.data.applyStatus === 'pending') {
      wx.navigateBack()
      return
    }

    wx.showModal({
      title: '确认返回',
      content: '确定要离开吗？已填写的信息将不会保存。',
      success: (res) => {
        if (res.confirm) {
          wx.navigateBack()
        }
      }
    })
  }
})