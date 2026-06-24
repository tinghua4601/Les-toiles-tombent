import { adminListShops } from '../../../api/admin'
import { formatTime } from '../../../utils/index'

Page({
  data: {
    shopList: [],
    shopTotal: 0,
    shopPage: 1,
    loading: false,
    navHeight: 0,
    keyword: ''
  },

  onLoad() {
    this.fetchShopList()
  },

  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  },

  async fetchShopList(isLoadMore = false) {
    if (this.data.loading) return
    this.setData({ loading: true })
    
    try {
      const page = isLoadMore ? this.data.shopPage : 1
      const params = { 
        page, 
        limit: 20,
        keyword: this.data.keyword
      }

      const res = await adminListShops(params)
      if (res && res.data) {
        const list = res.data.map(item => ({
          ...item,
          _createdAt: item.createdAt ? formatTime(new Date(item.createdAt), '{y}/{m}/{d} {h}:{i}') : '未知时间'
        }))
        this.setData({
          shopList: isLoadMore ? [...this.data.shopList, ...list] : list,
          shopTotal: res.total || 0,
          shopPage: page + 1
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
    this.setData({ shopPage: 1 })
    this.fetchShopList()
  },

  onPullDownRefresh() {
    this.setData({ shopPage: 1 })
    this.fetchShopList()
  },

  onReachBottom() {
    if (this.data.shopList.length < this.data.shopTotal) {
      this.fetchShopList(true)
    }
  }
})