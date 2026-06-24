import { shopList } from '../../api/shop'
import { adminGetPublicSystemConfig } from '../../api/admin'
Page({
  data: {
    scale: 15,
    // 默认位置
    currentLocation: {
      latitude: 38.04831,
      longitude: 114.52153,
    },
    circles: [],
    controlBox: {
      flag: false
    },
    // 中心位置坐标信息
    centerLocation: null,
    mapCtx: null,
    markers: {
      content: [],
      idCorresponding: {}
    },
    currentData: {},
    // 模态框数据
    markerModal: {
      visible: false,
      data: {}
    },
    isMarkerFlag: 0,
    isMarkerFlag: 0,
    isNearbyMode: false,
    refreshing: false,
    jumpStructure: [
      {
        name: '搜索',
        image: '../../assests/images/search.png'
      },
      // {
      //   name: '列表',
      //   image: '../../assests/images/列表.png',
      //   goWhere: '/pages/shop/list/index'
      // },
      {
        name: '开门',
        image: '../../assests/images/open-the-door.png',
        goWhere: '/pages/order/list/index'
      },
      {
        name: '我的',
        image: '../../assests/images/我的.png',
        goWhere: '/pages/personalCenter/index/index'
      },

    ],
    navHeight: 0,
    navTop: 0,
    searchWidth: 0,
    sysConfig: {},
    showNotice: true
  },

  async onLoad() {
    this.initNav()
    await this.fetchSysConfig()
    await this.firstShow()
    await this.show()
  },
  initNav() {
    let menuButton = { top: 44, height: 32, left: 278 }
    try {
      menuButton = wx.getMenuButtonBoundingClientRect()
    } catch (e) {}
    
    const systemInfo = wx.getSystemInfoSync()
    const navTop = menuButton.top || 44
    const navHeight = menuButton.height || 32
    const searchWidth = (menuButton.left || 278) - 20
    
    this.setData({
      navTop,
      navHeight,
      searchWidth
    })
  },
  async fetchSysConfig() {
    try {
      const res = await adminGetPublicSystemConfig()
      if (res && res.data) {
        this.setData({ sysConfig: res.data })
        if (res.data.platformName) {
          wx.setNavigationBarTitle({ title: res.data.platformName })
        }
      }
    } catch (e) {
      console.error('Fetch sysConfig failed:', e)
    }
  },
  onCloseNotice() {
    this.setData({ showNotice: false })
  },
  async requestLocation() {
    return new Promise(resolve => {
      wx.getSetting({
        success(setting) {
          const hasLocation = setting.authSetting?.['scope.userLocation']
          wx.getLocation({
            type: 'gcj02',
            success(location) {
              resolve({ success: true, location })
            },
            fail(err) {
              console.error('wx.getLocation fail:', err, 'hasLocation=', hasLocation)
              resolve({ success: false, err, hasLocation })
            }
          })
        },
        fail(err) {
          console.error('wx.getSetting fail:', err)
          wx.getLocation({
            type: 'gcj02',
            success(location) {
              resolve({ success: true, location })
            },
            fail(err2) {
              console.error('wx.getLocation fail after getSetting fail:', err2)
              resolve({ success: false, err: err2, hasLocation: false })
            }
          })
        }
      })
    })
  },
  async firstShow() {
    let mapCtx = wx.createMapContext('map')
    this.setData({
      mapCtx: mapCtx,
      centerLocation: this.data.currentLocation
    })
  },
  async loadShops({ coordinates = [], maxDistance = 0 } = {}) {
    this.setData({ refreshing: true })
    const requestData = {
      page: 0,
      size: 9999
    }
    if (Array.isArray(coordinates) && coordinates.length === 2) {
      requestData.coordinates = coordinates
      requestData.maxDistance = maxDistance
    }
    const res = await shopList(requestData)
    this.setData({ refreshing: false })
    if (!res) return
    this.setData({
      currentData: {
        ...res,
        nearestDistance: Array.isArray(coordinates) && coordinates.length === 2 && res.data.content.length
          ? (res.data.content[0].distance / 1000).toFixed(1)
          : ''
      }
    })
    this.markerProcess(res.data.content)
  },
  async show() {
    await this.loadShops({
      coordinates: this.data.isNearbyMode ? [this.data.centerLocation.longitude, this.data.centerLocation.latitude] : [],
      maxDistance: 0
    })
  },
  async regionchange(e) {
    if (e.type == 'begin') this.setData({ 'markerModal.visible': false })
    if (e.type == 'end' && e.causedBy == 'drag') {
      let centerLocation = await this.data.mapCtx.getCenterLocation()
      this.setData({ centerLocation })
      await this.show()
    }
  },
  handleMapClick(e) {
    // Close marker modal
    this.setData({ 'markerModal.visible': false })
    // Trigger collapse of cornerJumpGroup
    this.selectComponent('.corner-jump-group')?.collapseMenu()
  },
  handleMaskClick(e) {
    // Close modal when mask is clicked
    this.setData({ 'markerModal.visible': false })
    // Trigger collapse of cornerJumpGroup
    this.selectComponent('.corner-jump-group')?.collapseMenu()
  },
  handleSuspensionClick(e) {
    this.setData({ 'markerModal.visible': false })
  },
  async handleSearch(e) {
    let { latitude, longitude } = e.detail
    console.log(latitude, longitude, '????')
    let location = {
      latitude,
      longitude
    }
    this.setData({
      centerLocation: location,
      currentLocation: location,
      isNearbyMode: true
    })
    await this.loadShops({
      nearby: true,
      coordinates: [longitude, latitude],
      maxDistance: 0
    })
  },

  markerProcess(data = []) {
    let markers = {
      content: [],
      idCorresponding: {}
    }
    let baseMarker = {
      width: 30,
      height: 30,
      joinCluster: true,
    }
    for (let i of data) {
      let id = parseInt(Math.random() * 100000000)
      markers.idCorresponding[id] = i
      markers.content.push({
        longitude: i.location.coordinates[0],
        latitude: i.location.coordinates[1],
        iconPath: `/assests/images/${['薯片', '薯条', '酸奶'][parseInt(Math.random() * 3)]}.png`,
        ...i,
        ...baseMarker,
        id,
      })
    }
    console.log(markers, 'markers')
    this.setData({ markers })
  },

  //点击merkers
  async markertap(e) {
    console.log(e, 'e')
    let data = this.data.markers.idCorresponding[e.markerId]
    // Use setTimeout to ensure this happens after handleMapClick
    setTimeout(() => {
      this.setData({
        markerModal: {
          visible: true,
          data: {
            ...data,
            distance: (data.distance / 1000).toFixed(1)
          }
        }
      })
    }, 50)
    // Collapse cornerJumpGroup when marker is tapped
    this.selectComponent('.corner-jump-group')?.collapseMenu()
  },
  async handleClick(e) {
    let { name } = e.currentTarget.dataset
    let markerModal = this.data?.markerModal?.data
    console.log(markerModal, 'markerModal')
    switch (name) {
      case '获取位置': {
        let result = await this.requestLocation()
        if (!result.success) {
          const errMsg = result.err?.errMsg || ''
          if (errMsg.includes('auth deny') || errMsg.includes('auth denied') || result.hasLocation === false) {
            return wx.showModal({
              title: '需要定位权限',
              content: '请允许微信获取位置信息，并检查手机系统定位是否已开启。',
              confirmText: '去设置',
              cancelText: '取消',
              success(res) {
                if (res.confirm) {
                  wx.openSetting()
                }
              }
            })
          }
          return wx.showToast({ icon: 'none', title: '位置未获取，请打开定位后重试' })
        }

        let location = result.location
        if (this.data.centerLocation &&
          this.data.centerLocation.latitude === location.latitude &&
          this.data.centerLocation.longitude === location.longitude) {
          return wx.showToast({ title: '当前位置和之前无变化', icon: 'none' })
        }

        this.setData({
          centerLocation: location,
          currentLocation: location,
          isNearbyMode: true
        })
        this.data.mapCtx?.moveToLocation()
        await this.loadShops({
          nearby: true,
          coordinates: [location.longitude, location.latitude],
          maxDistance: 0
        })
        break
      }

      case '导航':
        wx.openLocation({
          name: markerModal.name || '店铺',
          longitude: markerModal.location.coordinates[0],
          latitude: markerModal.location.coordinates[1],
          scale: 18,
          success(e) {
            console.log(e, '111?')
          },
          fail(err) {
            console.log(err, '?')
          }
        })
        break
      case '详情':
        // Close modal before navigation
        this.setData({ 'markerModal.visible': false })
        // wx.navigateTo({
        //   url: `/pages/shop/detail/index?id=${markerModal.shopId}`,
        // })
        break
      case '搜索':
        wx.chooseLocation({
          success: (res) => {
            this.handleSearch({ detail: res })
          }
        })
        break
      case '扫码':
        wx.scanCode({
          success: (res) => {
            // 提取房间 ID (支持直接是 ID 字符串或包含 id=xxx 的 URL)
            let roomId = res.result;
            if (res.result.includes('id=')) {
              const match = res.result.match(/id=([^&]+)/);
              if (match) roomId = match[1];
            }
            
            wx.showLoading({ title: '跳转中...' });
            wx.navigateTo({
              url: `/pages/room/detail/index?id=${roomId}`,
              complete: () => wx.hideLoading()
            });
          },
          fail: (err) => {
            if (err.errMsg !== 'scanCode:fail cancel') {
              wx.showToast({ title: '扫码失败', icon: 'none' });
            }
          }
        })
        break
    }
  },
  bindtouch(e) {
    let { offsetTop } = e.target
    console.log(offsetTop, '?')
    this.setData({
      offsetTop: `${offsetTop}rpx`
    })
    switch (e.type) {
      case 'touchstart':
        console.log(e, '?')
        break
      case 'touchmove':
        break
      case 'touchend':
        break
    }
  },
})