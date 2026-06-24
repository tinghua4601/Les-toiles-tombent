import { getComplaintList, adminProcessComplaint } from '../../../api/complaint'
import { formatTime } from '../../../utils/index'

Page({
  data: {
    complaintList: [],
    complaintTotal: 0,
    complaintPage: 1,
    keyword: '',
    loading: false,
    navHeight: 0
  },

  onLoad() {
    this.fetchComplaintList()
  },

  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  },

  async fetchComplaintList(isLoadMore = false) {
    if (this.data.loading) return
    this.setData({ loading: true })
    
    try {
      const page = isLoadMore ? (this.data.complaintPage - 1) : 0
      const params = { 
        page, 
        size: 20,
        keyword: this.data.keyword
      }

      const res = await getComplaintList(params)
      if (res && res.data) {
        const typeMap = {
          'illegal_activity': '违法赌博/博彩',
          'facility_damage': '设施故障/损坏',
          'hygiene_issue': '卫生环境恶劣',
          'service_attitude': '服务态度恶劣',
          'other': '其他'
        }

        const list = (res.data.content || []).map(item => ({
          ...item,
          _typeLabel: typeMap[item.type] || item.type,
          _createdAt: item.createdAt ? formatTime(new Date(item.createdAt), '{y}/{m}/{d} {h}:{i}') : '未知时间'
        }))
        
        this.setData({
          complaintList: isLoadMore ? [...this.data.complaintList, ...list] : list,
          complaintTotal: res.data.total || 0,
          complaintPage: (page + 1) + 1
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
    this.setData({ complaintPage: 1 })
    this.fetchComplaintList()
  },

  onPullDownRefresh() {
    this.setData({ complaintPage: 1 })
    this.fetchComplaintList()
  },

  onReachBottom() {
    if (this.data.complaintList.length < this.data.complaintTotal) {
      this.fetchComplaintList(true)
    }
  }
})