import { shopList } from '../../../api/shop'

Page({

  data: {
    control: {
      structure: ['我的', '附近','新店开业', '筹备中'],
      active: 1
    },
    jumpStructure: [
      {
        name: '新增',
        image: '../../assests/images/加.png',
        goWhere: '/pages/shop/addOrEdit/index'
      },
      {
        name: '地图',
        image: '../../assests/images/地图.png',
        goWhere: '/pages/map/index'
      },
      {
        name: '我的',
        image: '../../assests/images/我的.png',
        goWhere: '/pages/personalCenter/index/index'
      },
    ],
    currentData: [],
    currentQuery: {},
    centerLocation: {},
    page: 0,
    infoData: {}
  },
  
  async onLoad(options) {
    let infoData = JSON.parse(wx.getStorageSync('infoData') || "{}")
    this.setData({
      currentQuery: options,
      infoData,
      'control.active': options.active
    })
    let location = await wx.getLocation({ type: 'gcj02' }).catch(() => false)
    if (location) {
      this.setData({
        centerLocation: location,
      })
    }
  },
  onShow(){
    this.show()
  },
  async show () {
    console.log(this.data.page)
    let req = {
      coordinates: [
        this.data.centerLocation.longitude,
        this.data.centerLocation.latitude,
      ],
      maxDistance: 0,
      distance: this.data.distance,
      page: this.data.page,
      size: 10,
      type: this.data.control.active
    }
    wx.showLoading({ title: '加载中', mask: true })
    let res = await shopList(req)
    if (!res) return
    wx.hideLoading()
    this.setData({
      page: ++this.data.page,
      currentData: [...this.data.currentData, ...res.data.content]
    })
    if (!res.data.content.length) this.setData({
      isEndFlag: true
    })
  },
  async handleClick (e) {
    let { name, item, index, sonitem } = e.currentTarget.dataset
    let data = null, req = null, res = null, that = this, currentData = []
    switch (name) {
      case 'tab':
        if (this.data.control.active == index) return
        this.setData({
          currentData: [],
          page: 0,
          'control.active': index
        })
        this.show()
        break
      case '导航':
        wx.openLocation({
          name: item.name,
          longitude: item.location.coordinates[0],
          latitude: item.location.coordinates[1],
          scale: 18,
          success (e) {
            console.log(e, '111?')
          },
          fail (err) {
            console.log(err, '?')
          }
        })
        break
      case 'item':
        wx.navigateTo({ url: `/pages/shop/detail/index?id=${item.id}` })
        break
    }
  }
})