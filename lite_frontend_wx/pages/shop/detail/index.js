import { shopDetail, shopFavorite } from '../../../api/shop'
import { roomList, roomDetail, roomUpgrade } from '../../../api/room'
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
    navHeight: 0,
    isRefreshing: false,
    authFlags: {}

  },
  onLoad(options) {
    let infoData = JSON.parse(wx.getStorageSync('infoData') || "{}")
    this.setData({
      currentQuery: options,
      infoData,
    })
  },
  onShow() {
    this.setData({
      page: 0,
      roomList: []
    })
    this.show()
    this.firstShow()
    this.init()
  },
  async firstShow() {
    let res = await shopDetail(this.data.currentQuery)
    if (!res) return
    
    const shop = res.data.content || {};
    
    this.setData({
      currentData: res.data,
      authFlags: {
        isOwner: this.data.infoData.userId == shop.userId,
        canEditShop: hasPermission('shop:update', shop),
        canAddRoom: hasPermission('room:create', shop),
        canEditRoom: hasPermission('room:update', shop),
        canDeleteRoom: hasPermission('room:delete', shop),
        canManageRole: hasPermission('role:create', shop) || hasPermission('role:update', shop),
        canViewOrders: hasPermission('shop:viewOrders', shop),
        canOTA: hasPermission('room:update', shop)
      }
    })
  },
  async show() {
    let req = {
      page: this.data.page,
      size: 10,
      shopId: this.data.currentQuery.id
    }
    wx.showLoading({ title: '加载中', mask: true })
    let res = await roomList(req)
    wx.hideLoading()
    if (!res) return
    const now = new Date().getTime()
    const processedRooms = res.data.content.map(room => {
      const devices = room.deviceInfo || []
      const deviceCount = devices.length;
      const onlineCount = devices.filter(d => d.online === 1).length;
      return { 
        ...room, 
        deviceCount, 
        onlineCount,
        isOnline: deviceCount > 0 && onlineCount > 0 
      }
    })
    this.setData({
      page: ++this.data.page,
      roomList: [...this.data.roomList, ...processedRooms]
    })
    if (!res.data.content.length) this.setData({
      isEndFlag: true
    })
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
        let favRes = await shopFavorite({ id: this.data.currentQuery.id })
        if (!favRes) return
        // wx.showToast({ icon: 'none', title: favRes.msg || '操作成功' })
        
        // 乐观更新：直接手动切换本地状态，不再调用 firstShow 同步，防止闪回
        this.setData({
          ['currentData.isFavorite']: !this.data.currentData.isFavorite
        })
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
        const now = new Date().getTime()
        const devices = (item.deviceInfo || []).map(d => {
          return { ...d, isOnline: d.online === 1 }
        })
        this.setData({
          popupShow: true,
          popupData: { ...item, deviceInfo: devices }
        })
        break
      case '刷新设备':
        if (this.data.isRefreshing) return
        this.setData({ isRefreshing: true })
        try {
          const res = await roomDetail({ id: this.data.popupData.id, refresh: true })
          if (res && res.data && res.data.content) {
            const item = res.data.content
            const devices = (item.deviceInfo || []).map(d => {
              return { ...d, isOnline: d.online === 1 }
            })
            const deviceCount = devices.length;
            const onlineCount = devices.filter(d => d.isOnline).length;

            // 更新弹窗内部数据
            this.setData({
              popupData: { ...item, deviceInfo: devices, deviceCount, onlineCount }
            })

            // 同步更新列表中的该房间数据，确保关闭弹窗后页面状态一致
            const updatedRoomList = this.data.roomList.map(room => {
              if (room.id === item.id) {
                return {
                  ...room,
                  ...item,
                  deviceCount,
                  onlineCount,
                  isOnline: deviceCount > 0 && onlineCount > 0
                }
              }
              return room
            })
            this.setData({ roomList: updatedRoomList })

            wx.showToast({ title: '已更新状态', icon: 'none' })
          }
        } catch (err) {
          console.error(err)
        }
        setTimeout(() => {
          this.setData({ isRefreshing: false })
        }, 800) // 动画至少持续一下
        break
      case 'OTA升级':
        wx.showModal({
          title: 'OTA升级',
          content: `确认向 ${item.name} 的所有绑定设备下发 OTA 升级指令吗？设备将自动下载最新固件并重启。`,
          success: async (res) => {
            if (res.confirm) {
              wx.showLoading({ title: '下发中' })
              try {
                let response = await roomUpgrade({ id: item.id })
                wx.hideLoading()
                if (response) {
                  wx.showToast({ title: response.msg || '指令已下发', icon: 'success' })
                }
              } catch (err) {
                wx.hideLoading()
              }
            }
          }
        })
        break
      case '预订':
        console.log(item, 'item')
        wx.navigateTo({
          url: `/pages/room/detail/index?id=${item.id}`
        })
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
      case '角色管理':
        wx.navigateTo({
          url: `/pages/role/list/index?shopId=${content.id}&shopName=${content.shopName}`
        })
        break
      case '举报':
        wx.navigateTo({
          url: `/pages/personalCenter/complaint/index?shopId=${content.id}&shopName=${content.shopName}`
        })
        break
    }
  },
  onClose() {
    this.setData({ popupShow: false, popupData: {} });
  },
  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  }

})