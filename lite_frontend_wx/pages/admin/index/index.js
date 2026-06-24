import { adminDashboardStats } from '../../../api/admin'

Page({
  data: {
    stats: {
      userCount: 0,
      shopCount: 0,
      orderCount: 0
    },
    loading: false,
    navHeight: 64,
    menus: [
      { name: '商家审核', icon: 'passed', url: '/pages/admin/audit/index', color: '#f59e0b' },
      { name: '平台商家', icon: 'shop-o', url: '/pages/admin/merchant/index', color: '#0d9488' },
      { name: '举报受理', icon: 'warning-o', url: '/pages/admin/complaint/index', color: '#e11d48' },
      { name: '用户管理', icon: 'friends-o', url: '/pages/admin/user/index', color: '#6366f1' },
      { name: '店铺大盘', icon: 'wap-home-o', url: '/pages/admin/shop/index', color: '#8b5cf6' },
      { name: '订单监控', icon: 'orders-o', url: '/pages/admin/order/index', color: '#4f46e5' }
    ]
  },

  onLoad() {
    this.fetchDashboardStats()
  },

  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  },

  onShow() {
    this.fetchDashboardStats()
  },

  async fetchDashboardStats() {
    if (this.data.loading) return
    this.setData({ loading: true })
    
    try {
      const res = await adminDashboardStats()
      if (res && res.data) {
        this.setData({ stats: res.data })
      }
    } catch (e) {
      console.error('Fetch stats failed:', e)
    } finally {
      this.setData({ loading: false })
      wx.stopPullDownRefresh()
    }
  },

  onPullDownRefresh() {
    this.fetchDashboardStats()
  },

  navigateTo(e) {
    const { url } = e.currentTarget.dataset
    if (url) {
      wx.navigateTo({ url })
    }
  },

  navigateToSettings() {
    wx.navigateTo({
      url: '/pages/admin/settings/index'
    })
  },

  onUnderConstruction() {
    wx.showToast({
      title: '功能建设中...',
      icon: 'loading',
      duration: 1500
    })
  }
})
