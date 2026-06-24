import { shopDetail, shopFavorite } from '../../../api/shop'
import { roomList, roomUpdate, roomOpenDoor } from '../../../api/room'
import { cleanAddRecord } from '../../../api/clean'
import { uploadFile } from '../../../api/index'
import { hasPermission } from '../../../utils/permissions'

Page({

  data: {
    infoData: {},
    currentQuery: {},
    currentData: {},
    roomList: [],
    popupShow: false,
    popupData: {},
    dateList: [],
    page: 0,
    isEndFlag: false,
    roomViewMode: 'all', // 'all' | 'clean'
    
    // 保洁记录相关
    cleanPopupShow: false,
    cleanContent: '',
    currentCleanItem: null,
    fileList: [],
    
    // 权限标志
    authFlags: {
      canClean: false,
      canViewHistory: false,
      canOpenDoor: false,
      canPowerOff: false,
      canViewOrders: false,
      canRefund: false,
      canEditShop: false,
      canAddRoom: false,
      canEditRoom: false,
      canDeleteRoom: false,
      canManageEmployee: false,
      canManageRole: false
    },
    // 动态功能入口
    quickActions: [],
    // 员工角色名
    staffRoleName: ''
  },
  onLoad(options) {
    let infoData = JSON.parse(wx.getStorageSync('infoData') || "{}")
    this.setData({
      currentQuery: options,
      infoData,
    })
    this.firstShow()
  },
  onShow() {
    this.setData({
      page: 0,
      roomList: []
    })
    this.show()
    this.init()
  },
  async firstShow() {
    let res = await shopDetail(this.data.currentQuery)
    if (!res || !res.data) return
    const shop = res.data.content;
    wx.setNavigationBarTitle({ title: shop.shopName })
    
    const flags = {
      canClean: hasPermission('clean:submit', shop),
      canViewHistory: hasPermission('clean:viewAll', shop),
      canOpenDoor: hasPermission('device:openDoor', shop) || hasPermission('clean:submit', shop),
      canPowerOff: hasPermission('device:openDoor', shop) || hasPermission('clean:submit', shop),
      canViewOrders: hasPermission('shop:viewOrders', shop),
      canRefund: hasPermission('order:refund', shop),
      canEditShop: hasPermission('shop:update', shop),
      canAddRoom: hasPermission('room:create', shop),
      canEditRoom: hasPermission('room:update', shop),
      canDeleteRoom: hasPermission('room:delete', shop),
      canManageEmployee: hasPermission('employee:assign', shop) || hasPermission('employee:update', shop),
      canManageRole: hasPermission('role:create', shop) || hasPermission('role:update', shop)
    }

    // 动态生成功能入口（仅日常运营级操作，经营决策级留给商家）
    const actions = []
    if (flags.canViewOrders)     actions.push({ icon: '📊', label: '订单管理', action: '订单管理' })
    if (flags.canManageEmployee) actions.push({ icon: '👥', label: '店员管理', action: '店员管理' })
    if (flags.canViewHistory)    actions.push({ icon: '📋', label: '保洁记录', action: '记录' })

    // 获取员工角色名
    const infoData = this.data.infoData
    let staffRoleName = '员工'
    if (infoData.employeeData && Array.isArray(infoData.employeeData)) {
      const shopId = shop.id || shop._id
      const empInfo = infoData.employeeData.find(e => e.shopId === shopId)
      if (empInfo && empInfo.roleName) staffRoleName = empInfo.roleName
    }

    // 如果有保洁权限，默认显示待保洁房间；否则显示全部房间
    const defaultMode = flags.canClean ? 'clean' : 'all'

    this.setData({
      currentData: res.data,
      authFlags: flags,
      quickActions: actions,
      staffRoleName,
      roomViewMode: defaultMode
    })
  },
  async show() {
    let req = {
      page: this.data.page,
      size: 10,
      shopId: this.data.currentQuery.id
    }
    // 仅在保洁模式下筛选待保洁房间
    if (this.data.roomViewMode === 'clean') {
      req.type = 'clean'
    }
    wx.showLoading({ title: '加载中', mask: true })
    let res = await roomList(req)
    wx.hideLoading()
    if (!res) return
    this.setData({
      page: ++this.data.page,
      roomList: [...this.data.roomList, ...res.data.content]
    })
    if (!res.data.content.length) this.setData({
      isEndFlag: true
    })
  },
  // 切换房间视图模式
  switchRoomView(e) {
    const mode = e.currentTarget.dataset.mode
    if (mode === this.data.roomViewMode) return
    this.setData({
      roomViewMode: mode,
      page: 0,
      roomList: [],
      isEndFlag: false
    })
    this.show()
  },
  getFuture24HoursTimestamps(interval = 60) {
    const timestamps = [];
    const now = new Date();
    // 设置当前时间为开始时间
    let currentTime = new Date(now);
    // 设置为整点开始，例如如果现在是 8:25，就从 8:30 开始
    currentTime.setMinutes(Math.ceil(currentTime.getMinutes() / 30) * 30);
    currentTime.setSeconds(0, 0);

    // 生成未来 24 小时的时间戳
    for (let i = 0; i < 24; i++) {
      const timestamp = new Date(currentTime);
      timestamps.push(timestamp.getHours());
      // 增加 30 分钟
      currentTime.setMinutes(currentTime.getMinutes() + interval);
    }
    return timestamps;
  },

  init() {
    const days = 7; // 近7天
    const week = ['日', '一', '二', '三', '四', '五', '六']; // 星期
    const dateList = Array.from({ length: days }, (v, i) => i).map(day => {
      const date = new Date();
      date.setDate(date.getDate() + day);
      return {
        month: date.getMonth() + 1,
        day: date.getDate(),
        week: week[date.getDay()],
      }
    })
    this.setData({
      dateList
    })

  },
  async handleClick(e) {
    let { name, item, index, sonitem } = e.currentTarget.dataset
    let data = null, req = null, res = null, that = this, currentData = []
    let content = this.data.currentData.content
    switch (name) {
      case '收藏':
        let res = await shopFavorite({ id: this.data.currentQuery.id })
        if (!res) return
        // wx.showToast({ icon: 'none', title: '收藏成功' })
        this.firstShow()
        this.show()
        break
      case '导航':
        wx.openLocation({
          shopName: content.shopName,
          longitude: content.location.coordinates[0],
          latitude: content.location.coordinates[1],
          scale: 18,
          success(e) {
            console.log(e, '111?')
          },
          fail(err) {
            console.log(err, '?')
          }
        })
        break
      case '电话':
        wx.makePhoneCall({
          phoneNumber: content.phone
        })
        break
      case '设备详情':
        this.setData({
          popupShow: true,
          popupData: item
        })
        break
      case '开门':
        if (!this.data.authFlags.canOpenDoor && !this.data.authFlags.canClean) {
          return wx.showToast({ title: '暂无开门权限', icon: 'none' })
        }
        wx.showLoading({ title: '正在开门...', mask: true })
        res = await roomOpenDoor({ id: item.id })
        wx.hideLoading()
        if (res) {
          wx.showToast({ title: '开门指令已发送', icon: 'success' })
        }
        break
      case '关门':
        // 只要能打扫，就能关门（断电）
        if (!this.data.authFlags.canClean && !this.data.authFlags.canOpenDoor) {
          return wx.showToast({ title: '暂无关门权限', icon: 'none' })
        }
        wx.showModal({
          title: '确认关门',
          content: '关门将同时切断房间电源，确认吗？',
          success: async (res) => {
            if (res.confirm) {
              const { roomPowerOff } = require('../../../api/room')
              wx.showLoading({ title: '正在关门...', mask: true })
              const result = await roomPowerOff({ id: item.id })
              wx.hideLoading()
              if (result) {
                wx.showToast({ title: '指令已发送', icon: 'success' })
              }
            }
          }
        })
        break
      case '打扫':
        if (!this.data.authFlags.canClean) {
          return wx.showToast({ title: '暂无打扫权限', icon: 'none' })
        }
        this.setData({
          cleanPopupShow: true,
          currentCleanItem: item,
          cleanContent: ''
        })
        break
      case '记录':
        if (item && item.id) {
          wx.navigateTo({
            url: `/pages/clean/history/index?shopId=${this.data.currentQuery.id}&roomId=${item.id}`
          })
        } else {
          wx.navigateTo({
            url: `/pages/clean/history/index?shopId=${this.data.currentQuery.id}`
          })
        }
        break
      case '编辑房间':
        wx.navigateTo({
          url: `/pages/room/addOrEdit/index?shopId=${content.id}&id=${item.id}`
        })
        break
      case '添加房间':
        wx.navigateTo({
          url: `/pages/room/addOrEdit/index?shopId=${content.id}`
        })
        break
      case '订单管理':
        wx.navigateTo({
          url: `/pages/shop/orderList/index?shopId=${this.data.currentQuery.id}`
        })
        break
      case '店员管理':
        wx.navigateTo({
          url: `/pages/employee/list/index?shopId=${this.data.currentQuery.id}`
        })
        break
      case '店铺设置':
        wx.navigateTo({
          url: `/pages/shop/addOrEdit/index?id=${this.data.currentQuery.id}`
        })
        break
      case '角色管理':
        wx.navigateTo({
          url: `/pages/role/list/index`
        })
        break
    }
  },
  onClose() {
    this.setData({ popupShow: false, popupData: {} });
  },

  // 保洁记录相关方法
  onCleanPopupClose() {
    this.setData({
      cleanPopupShow: false,
      currentCleanItem: null,
      cleanContent: '',
      fileList: []
    })
  },

  onCleanContentChange(e) {
    this.setData({
      cleanContent: e.detail
    })
  },

  async afterRead(event) {
    const { file } = event.detail
    // 当设置 mutiple 为 true 时, file 为数组格式，否则为对象格式
    wx.showLoading({ title: '上传中...' })
    
    try {
      const res = await uploadFile({
        url: '/upload/image',
        filePath: file.url,
        name: 'file',
        formData: {
          path: 'clean'
        }
      })
      
      wx.hideLoading()
      
      if (res && res.url) {
        const { fileList = [] } = this.data
        fileList.push({ ...file, path: res.path })
        this.setData({ fileList })
      } else {
        wx.showToast({ title: '上传失败', icon: 'none' })
      }
    } catch (err) {
      wx.hideLoading()
      console.error(err)
      wx.showToast({ title: '上传出错', icon: 'none' })
    }
  },

  deleteImg(event) {
    const { index } = event.detail
    const { fileList } = this.data
    fileList.splice(index, 1)
    this.setData({ fileList })
  },

  async submitCleanRecord() {
    const { cleanContent, fileList } = this.data
    
    if ((!cleanContent || !cleanContent.trim()) && (!fileList || fileList.length === 0)) {
      wx.showToast({
        title: '请填写备注或上传照片',
        icon: 'none'
      })
      return
    }

    wx.showLoading({ title: '提交中...', mask: true })
    try {
      const images = fileList.map(item => item.url)
      
      let req = {
        shopId: this.data.currentQuery.id,
        content: this.data.cleanContent,
        images
      }
      if (this.data.currentCleanItem.id) {
        req.roomId = this.data.currentCleanItem.id || ''
      }
      const res = await cleanAddRecord(req)

      wx.hideLoading()

      if (res && res.code === 200) {
        wx.showToast({
          title: '提交成功',
          icon: 'success'
        })
        this.onCleanPopupClose()
        // 刷新列表
        this.setData({ page: 0, roomList: [] })
        this.show()
      } else {
        wx.showToast({
          title: res.msg || '提交失败',
          icon: 'none'
        })
      }
    } catch (err) {
      wx.hideLoading()
      wx.showToast({
        title: '提交失败',
        icon: 'none'
      })
      console.error(err)
    }
  },

  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  },

  // 下拉刷新
  async onRefresh() {
    this.setData({
      isRefreshing: true,
      page: 0,
      roomList: [],
      isEndFlag: false
    })
    
    await this.show()
    this.setData({
      isRefreshing: false
    })
  }

})