import { adminListUsers, adminBanMerchant } from '../../../api/admin'
import { formatTime } from '../../../utils/index'

Page({
  data: {
    userList: [],
    userTotal: 0,
    userKeyword: '',
    userPage: 1,
    loading: false,
    navHeight: 0
  },

  onLoad() {
    this.fetchMerchantList()
  },

  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  },

  async fetchMerchantList(isLoadMore = false) {
    if (this.data.loading) return
    this.setData({ loading: true })
    
    try {
      const page = isLoadMore ? this.data.userPage : 1
      const params = { 
        page, 
        limit: 20, 
        identity: 'merchant',
        keyword: this.data.userKeyword ? this.data.userKeyword.trim() : ''
      }

      const res = await adminListUsers(params)
      if (res && res.data) {
        const list = res.data.map(item => ({
          ...item,
          _createdAt: item.createdAt ? formatTime(new Date(item.createdAt), '{y}/{m}/{d} {h}:{i}') : '未知时间',
          _updatedAt: item.updatedAt ? formatTime(new Date(item.updatedAt), '{y}/{m}/{d} {h}:{i}') : ''
        }))
        this.setData({
          userList: isLoadMore ? [...this.data.userList, ...list] : list,
          userTotal: res.total || 0,
          userPage: page + 1
        })
      }
    } finally {
      this.setData({ loading: false })
      wx.stopPullDownRefresh()
    }
  },

  onSearchChange(e) {
    this.setData({ userKeyword: e.detail })
  },

  onSearch() {
    this.setData({ userPage: 1 })
    this.fetchMerchantList()
  },

  onPullDownRefresh() {
    this.setData({ userPage: 1 })
    this.fetchMerchantList()
  },

  onReachBottom() {
    if (this.data.userList.length < this.data.userTotal) {
      this.fetchMerchantList(true)
    }
  }
})