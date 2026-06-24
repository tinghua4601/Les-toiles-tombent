import { adminListOrders } from '../../../api/admin'
import { formatTime } from '../../../utils/index'

Page({
  data: {
    orderList: [],
    orderTotal: 0,
    orderPage: 1,
    loading: false,
    navHeight: 0,
    keyword: '',
    status: 'all'
  },

  onLoad() {
    this.fetchOrderList()
  },

  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  },

  async fetchOrderList(isLoadMore = false) {
    if (this.data.loading) return
    this.setData({ loading: true })
    
    try {
      const page = isLoadMore ? this.data.orderPage : 1
      const params = { 
        page, 
        limit: 20,
        keyword: this.data.keyword,
        status: this.data.status
      }

      const res = await adminListOrders(params)
      if (res && res.data) {
        const list = res.data.map(item => ({
          ...item,
          _createdAt: item.createdAt ? formatTime(new Date(item.createdAt)) : '未知时间'
        }))
        this.setData({
          orderList: isLoadMore ? [...this.data.orderList, ...list] : list,
          orderTotal: res.total || 0,
          orderPage: page + 1
        })
      }
    } finally {
      this.setData({ loading: false })
      wx.stopPullDownRefresh()
    }
  },

  onSearchChange(e) {
    this.setData({ keyword: e.detail })
  },

  onSearch() {
    this.setData({ orderPage: 1 })
    this.fetchOrderList()
  },

  onTabChange(e) {
    this.setData({ 
      status: e.detail.name,
      orderPage: 1
    })
    this.fetchOrderList()
  },

  onPullDownRefresh() {
    this.setData({ orderPage: 1 })
    this.fetchOrderList()
  },

  onReachBottom() {
    if (this.data.orderList.length < this.data.orderTotal) {
      this.fetchOrderList(true)
    }
  }
})