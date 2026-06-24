import { adminListUsers, adminApproveMerchant } from '../../../api/admin'
import { formatTime } from '../../../utils/index'

Page({
  data: {
    activeTab: 'pending',
    pendingList: [],
    pendingTotal: 0,
    pendingKeyword: '',
    pendingPage: 1,

    historyList: [],
    historyTotal: 0,
    historyStatus: 'approved',
    historyPage: 1,
    
    loading: false,
    navHeight: 0
  },

  onLoad() {
    this.fetchPendingList()
  },

  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  },

  onTabChange(event) {
    const tab = event.detail.name
    this.setData({ activeTab: tab })
    if (tab === 'history' && this.data.historyList.length === 0) {
      this.fetchHistoryList()
    }
  },

  async fetchPendingList(isLoadMore = false) {
    if (this.data.loading) return
    this.setData({ loading: true })
    
    try {
      const page = isLoadMore ? this.data.pendingPage : 1
      const params = { page, limit: 20, applyStatus: 'pending' }
      if (this.data.pendingKeyword && this.data.pendingKeyword.trim()) {
        params.keyword = this.data.pendingKeyword.trim()
      }

      const res = await adminListUsers(params)
      if (res && res.data) {
        const list = res.data.map(item => ({
          ...item,
          id: item.id || item._id, // 兼容处理：确保 id 字段存在
          _applyTime: item.applyTime ? formatTime(new Date(item.applyTime)) : '未知时间'
        }))
        this.setData({
          pendingList: isLoadMore ? [...this.data.pendingList, ...list] : list,
          pendingTotal: res.total || 0,
          pendingPage: page + 1
        })
      }
    } finally {
      this.setData({ loading: false })
      wx.stopPullDownRefresh()
    }
  },

  async fetchHistoryList(isLoadMore = false) {
    if (this.data.loading) return
    this.setData({ loading: true })
    
    try {
      const page = isLoadMore ? this.data.historyPage : 1
      const params = { page, limit: 20, applyStatus: this.data.historyStatus }

      const res = await adminListUsers(params)
      if (res && res.data) {
        const list = res.data.map(item => ({
          ...item,
          id: item.id || item._id, // 兼容处理
          _applyTime: item.applyTime ? formatTime(new Date(item.applyTime)) : '未知时间',
          _updatedAt: item.updatedAt ? formatTime(new Date(item.updatedAt)) : ''
        }))
        this.setData({
          historyList: isLoadMore ? [...this.data.historyList, ...list] : list,
          historyTotal: res.total || 0,
          historyPage: page + 1
        })
      }
    } finally {
      this.setData({ loading: false })
      wx.stopPullDownRefresh()
    }
  },

  onHistoryStatusChange(e) {
    const status = e.currentTarget.dataset.status
    if (status === this.data.historyStatus) return
    this.setData({ historyStatus: status, historyPage: 1, historyList: [] }, () => {
      this.fetchHistoryList()
    })
  },

  onPendingSearch(e) {
    this.setData({ pendingKeyword: e.detail, pendingPage: 1 }, () => {
      this.fetchPendingList()
    })
  },
  
  onPendingClear() {
    this.setData({ pendingKeyword: '', pendingPage: 1 }, () => {
      this.fetchPendingList()
    })
  },

  async onApprove(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '确认授权',
      content: '确定给该用户开通商家权限吗？（请确认已结清款项）',
      success: async (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '处理中...', mask: true })
          try {
            await adminApproveMerchant({ id, approved: true })
            wx.showToast({ title: '已开通', icon: 'success' })
            this.setData({ pendingPage: 1, historyPage: 1, historyList: [] })
            this.fetchPendingList()
          } finally {
            wx.hideLoading()
          }
        }
      }
    })
  },

  async onReject(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '拒绝申请',
      content: '确定驳回该用户的商家申请吗？',
      success: async (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '处理中...', mask: true })
          try {
            await adminApproveMerchant({ id, approved: false })
            wx.showToast({ title: '已拒绝' })
            this.setData({ pendingPage: 1, historyPage: 1, historyList: [] })
            this.fetchPendingList()
          } finally {
            wx.hideLoading()
          }
        }
      }
    })
  },

  onPullDownRefresh() {
    this.setData({ pendingPage: 1, historyPage: 1 })
    if (this.data.activeTab === 'pending') this.fetchPendingList()
    else if (this.data.activeTab === 'history') this.fetchHistoryList()
  },

  onReachBottom() {
    if (this.data.activeTab === 'pending') {
      if (this.data.pendingList.length < this.data.pendingTotal) this.fetchPendingList(true)
    } else if (this.data.activeTab === 'history') {
      if (this.data.historyList.length < this.data.historyTotal) this.fetchHistoryList(true)
    }
  },

  previewLicense(e) {
    const { url } = e.currentTarget.dataset
    if (!url) return
    wx.previewImage({ current: url, urls: [url] })
  }
})