import { adminGetSystemConfig, adminUpdateSystemConfig } from '../../../api/admin'

Page({
  data: {
    navHeight: 64,
    config: {
      platformName: '',
      servicePhone: '',
      announcement: '',
      showAnnouncement: false,
      allowNewMerchant: true,
      aboutUs: ''
    },
    loading: false
  },

  onLoad() {
    this.fetchSettings()
  },

  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  },

  async fetchSettings() {
    wx.showLoading({ title: '加载中' })
    try {
      const res = await adminGetSystemConfig()
      if (res && res.data) {
        this.setData({ config: res.data })
      }
    } catch (e) {
      wx.showToast({ title: '获取配置失败', icon: 'none' })
    } finally {
      wx.hideLoading()
    }
  },

  onFieldChange(e) {
    const { key } = e.currentTarget.dataset
    // 兼容不同版本的 detail 取值
    const value = (typeof e.detail === 'object' && e.detail !== null) ? e.detail.value : e.detail
    console.log(`Field Change [${key}]:`, value)
    this.setData({
      [`config.${key}`]: value
    })
  },

  onSwitchChange(e) {
    const { key } = e.currentTarget.dataset
    const value = e.detail
    console.log(`Switch Change [${key}]:`, value)
    this.setData({
      [`config.${key}`]: value
    })
  },

  async saveSettings() {
    if (this.data.loading) return
    this.setData({ loading: true })
    
    wx.showLoading({ title: '正在保存', mask: true })
    try {
      // 剥离 MongoDB 内部字段，并提供默认值防止字段丢失
      const { 
        platformName = '', 
        servicePhone = '', 
        announcement = '', 
        showAnnouncement = false, 
        allowNewMerchant = true, 
        aboutUs = '' 
      } = this.data.config
      
      const submitData = { platformName, servicePhone, announcement, showAnnouncement, allowNewMerchant, aboutUs }
      
      console.log('Saving config:', submitData)
      const res = await adminUpdateSystemConfig(submitData)
      
      if (res) {
        wx.showToast({ title: '配置已生效', icon: 'success' })
        // 更新本地数据以同步最新的时间戳等信息
        if (res.data) {
          this.setData({ config: res.data })
        }
      }
    } catch (e) {
      console.error('Save settings failed:', e)
      wx.showToast({ title: '保存失败: ' + (e.msg || '网络错误'), icon: 'none' })
    } finally {
      this.setData({ loading: false })
      wx.hideLoading()
    }
  }
})
