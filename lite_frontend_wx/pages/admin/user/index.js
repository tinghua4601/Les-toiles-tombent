import { adminListUsers } from '../../../api/admin'
import { formatTime } from '../../../utils/index'

Page({
  data: {
    userList: [],
    userTotal: 0,
    userPage: 1,
    loading: false,
    navHeight: 64,
    userKeyword: ''
  },

  onLoad() {
    this.fetchUserList()
  },

  onNavHeight(e) {
    console.log('NavHeight received:', e.detail.height)
    this.setData({
      navHeight: e.detail.height
    })
  },

  async fetchUserList(isLoadMore = false) {
    if (this.data.loading) return
    this.setData({ loading: true })
    
    try {
      const page = isLoadMore ? this.data.userPage : 1
      const params = { 
        page, 
        limit: 20
      }
      
      if (this.data.userKeyword && this.data.userKeyword.trim()) {
        params.keyword = this.data.userKeyword.trim()
      }

      console.log('Fetching users with params:', params)
      const res = await adminListUsers(params)
      console.log('AdminListUsers response:', res)

      if (res && res.data) {
        const list = res.data.map(item => {
          const identity = item.identity || []
          return {
            ...item,
            _isAdmin: identity.indexOf('admin') !== -1,
            _isMerchant: identity.indexOf('merchant') !== -1,
            _isStaff: identity.indexOf('staff') !== -1,
            _isConsumer: identity.length === 0 || (identity.length === 1 && identity[0] === 'consumer'),
            _createdAt: item.createdAt ? formatTime(new Date(item.createdAt)) : '未知时间'
          }
        })
        this.setData({
          userList: isLoadMore ? [...this.data.userList, ...list] : list,
          userTotal: res.total || 0,
          userPage: page + 1
        })
      } else {
        console.warn('No data returned from adminListUsers')
      }
    } catch (err) {
      console.error('Fetch users failed:', err)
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
    this.fetchUserList()
  },

  onClear() {
    this.setData({ userKeyword: '', userPage: 1 })
    this.fetchUserList()
  },

  onPullDownRefresh() {
    this.setData({ userPage: 1 })
    this.fetchUserList()
  },

  onReachBottom() {
    if (this.data.userList.length < this.data.userTotal) {
      this.fetchUserList(true)
    }
  }
})