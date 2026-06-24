import { cleanList, cleanStats } from '../../../api/clean'
import { roomDetail, roomList } from '../../../api/room'
import { shopAppointmentList } from '../../../api/shop'

Page({
  data: {
    records: [],
    page: 0,
    isEndFlag: false,
    isLoading: false,
    query: {},
    
    // 筛选相关
    shopOptions: [],
    currentShopId: '',
    
    roomOptions: [
      { text: '全部房间', value: '' }
    ],
    currentRoomId: '',
    roomMap: {}, // id -> name 映射
    
    // 日历相关
    showCalendar: false,
    startDate: '',
    endDate: '',
    dateRange: '请选择日期范围',
    navHeight: 0,
    
    // 统计相关
    activeTab: 'list', // list 或 stats
    statsData: [],
    totalCleans: 0,
    
    // 快速选择
    dateOptions: [
      { label: '今天', value: 'today' },
      { label: '昨天', value: 'yesterday' },
      { label: '本周', value: 'week' },
      { label: '本月', value: 'month' },
      { label: '上月', value: 'lastMonth' }
    ],
    activeDateOption: ''
  },

  onNavHeight(e) {
    this.setData({ navHeight: e.detail.height })
  },

  onLoad(options) {
    this.setData({ 
      query: options,
      currentShopId: options.shopId || '',
      currentRoomId: options.roomId || ''
    })
    
    this.loadShopList()
  },

  // 显示日历
  onShowCalendar() {
    this.setData({ showCalendar: true })
  },

  // 关闭日历
  onCloseCalendar() {
    this.setData({ showCalendar: false })
  },

  // 确认日期
  onConfirmCalendar(e) {
    const [start, end] = e.detail
    const startDate = this.formatDate(start)
    const endDate = this.formatDate(end)
    
    // 设置结束时间为当天的 23:59:59
    const endDateTime = new Date(end)
    endDateTime.setHours(23, 59, 59, 999)
    
    this.setData({
      showCalendar: false,
      startDate: start.getTime(),
      endDate: endDateTime.getTime(),
      dateRange: `${this.formatDateShort(start)} - ${this.formatDateShort(end)}`,
      activeDateOption: '', 
      page: 0,
      records: [],
      isEndFlag: false
    }, () => {
      this.loadRecords()
      this.loadStats()
    })
  },

  // 切换标签
  onTabChange(e) {
    this.setData({ activeTab: e.currentTarget.dataset.tab })
  },

  // 快速日期选择
  onDateOptionClick(e) {
    const type = e.currentTarget.dataset.value
    const now = new Date()
    let start = new Date()
    let end = new Date()

    switch (type) {
      case 'today':
        start.setHours(0, 0, 0, 0)
        end.setHours(23, 59, 59, 999)
        break
      case 'yesterday':
        start.setDate(now.getDate() - 1)
        start.setHours(0, 0, 0, 0)
        end.setDate(now.getDate() - 1)
        end.setHours(23, 59, 59, 999)
        break
      case 'week':
        const day = now.getDay() || 7
        start.setDate(now.getDate() - day + 1)
        start.setHours(0, 0, 0, 0)
        end.setHours(23, 59, 59, 999)
        break
      case 'month':
        start.setDate(1)
        start.setHours(0, 0, 0, 0)
        end.setHours(23, 59, 59, 999)
        break
      case 'lastMonth':
        start.setMonth(now.getMonth() - 1)
        start.setDate(1)
        start.setHours(0, 0, 0, 0)
        end.setMonth(now.getMonth())
        end.setDate(0)
        end.setHours(23, 59, 59, 999)
        break
    }

    const labelMap = {
      'today': '今天',
      'yesterday': '昨天',
      'week': '本周',
      'month': '本月',
      'lastMonth': '上个月'
    }

    this.setData({
      startDate: start.getTime(),
      endDate: end.getTime(),
      dateRange: labelMap[type] || `${this.formatDateShort(start)} - ${this.formatDateShort(end)}`,
      activeDateOption: type,
      page: 0,
      records: [],
      isEndFlag: false
    }, () => {
      this.loadRecords()
      this.loadStats()
    })
  },

  async loadStats() {
    if (!this.data.currentShopId || !this.data.startDate || !this.data.endDate) return

    try {
      const res = await cleanStats({
        shopId: this.data.currentShopId,
        startDate: this.data.startDate,
        endDate: this.data.endDate
      })

      if (res && res.code === 200) {
        let totalCleans = 0
        res.data.forEach(item => {
          totalCleans += item.totalCount
        })
        this.setData({
          statsData: res.data,
          totalCleans
        })
      }
    } catch (err) {
      console.error(err)
    }
  },

  formatDate(date) {
    date = new Date(date)
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
  },

  formatDateShort(date) {
    date = new Date(date)
    return `${date.getMonth() + 1}/${date.getDate()}`
  },

  // 获取店铺列表
  async loadShopList() {
    try {
      const res = await shopAppointmentList()
      if (res && res.data && res.data.content) {
        const shops = res.data.content
        const shopOptions = shops.map(item => ({ text: item.shopName, value: item.id }))
        
        // 如果没有传入 shopId，默认选中第一个店铺
        let currentShopId = this.data.currentShopId
        if (!currentShopId && shops.length > 0) {
          currentShopId = shops[0].id
        }
        
        this.setData({ 
          shopOptions,
          currentShopId
        })
        
        // 加载选中店铺的房间
        await this.loadRoomList()
        
        // 默认加载本月统计 (这会内部触发一次 loadRecords)
        this.onDateOptionClick({ currentTarget: { dataset: { value: 'month' } } })
      }
    } catch (err) {
      console.error(err)
    }
  },

  // 店铺改变
  async onShopChange(e) {
    const shopId = e.detail
    this.setData({
      currentShopId: shopId,
      currentRoomId: '', 
      page: 0,
      records: [],
      isEndFlag: false
    }, () => {
      this.loadRoomList()
      this.loadRecords()
    })
  },

  // 获取房间列表
  async loadRoomList() {
    if (!this.data.currentShopId) return
    
    try {
      const res = await roomList({ 
        shopId: this.data.currentShopId,
        page: 0,
        size: 100
      })
      
      if (res && res.data && res.data.content) {
        const rooms = res.data.content
        const roomOptions = [
          { text: '全部房间', value: '' },
          ...rooms.map(item => ({ text: item.name, value: item.id }))
        ]
        
        const roomMap = {}
        rooms.forEach(item => {
          roomMap[item.id] = item.name
        })
        
        this.setData({ 
          roomOptions,
          roomMap
        })
      }
    } catch (err) {
      console.error(err)
    }
  },

  // 筛选改变
  onRoomChange(e) {
    const roomId = e.detail
    this.setData({
      currentRoomId: roomId,
      page: 0,
      records: [],
      isEndFlag: false
    }, () => {
      this.loadRecords()
    })
  },

  async loadRecords() {
    if (this.data.isLoading || this.data.isEndFlag) return
    if (!this.data.currentShopId) return

    this.setData({ isLoading: true })

    try {
      let req = {
        shopId: this.data.currentShopId,
        page: this.data.page,
        size: 20
      }
      
      if (this.data.currentRoomId) {
        req.roomId = this.data.currentRoomId
      }
      
      if (this.data.startDate && this.data.endDate) {
        req.startDate = this.data.startDate
        req.endDate = this.data.endDate
      }
      
      const res = await cleanList(req)

      if (res && res.code === 200) {
        const newRecords = res.data.content.map(item => ({
          ...item,
          formattedTime: this.formatTime(item.createdAt),
          roomName: this.data.roomMap[item.roomId] || '未知房间'
        }))
        
        this.setData({
          records: [...this.data.records, ...newRecords],
          page: this.data.page + 1,
          isEndFlag: newRecords.length < 20
        })
      }
    } catch (err) {
      console.error(err)
      wx.showToast({ title: '加载失败', icon: 'none' })
    } finally {
      this.setData({ isLoading: false })
    }
  },

  // 格式化时间
  formatTime(timestamp) {
    const date = new Date(timestamp)
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    const hour = String(date.getHours()).padStart(2, '0')
    const minute = String(date.getMinutes()).padStart(2, '0')
    return `${year}-${month}-${day} ${hour}:${minute}`
  },

  // 预览图片
  previewImage(e) {
    const { url, urls } = e.currentTarget.dataset
    wx.previewImage({
      current: url,
      urls: urls
    })
  },

  onReachBottom() {
    this.loadRecords()
  }
})

