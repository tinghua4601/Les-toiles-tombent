import { shopMyList, shopDelete } from '../../../api/shop'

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
    filteredData: [],
    currentQuery: {},
    centerLocation: {},
    isEndFlag: false,
    isLoading: false,
    isRefreshing: false,
    page: 0,
    infoData: {},
    searchKeyword: '',
    navHeight: 0
  },
  
  async onLoad(options) {
    let infoData = JSON.parse(wx.getStorageSync('infoData') || "{}")
    this.setData({
      currentQuery: options,
      infoData,
    })
    let location = await wx.getLocation({ type: 'gcj02' }).catch(() => false)
    if (location) {
      this.setData({
        centerLocation: location,
      })
    }
  },

  onShow(){
    this.setData({
      page: 0,
      currentData: [],
      filteredData: [],
      searchKeyword: '',
      isEndFlag: false,
      isLoading: false,
      isRefreshing: false
    })
    this.show()
  },

  async show () {

    // 如果已经到底了，不再加载
    if (this.data.isEndFlag) {
      console.log('已经到底，不再加载')
      return
    }
    
    // 如果正在加载中，避免重复请求
    if (this.data.isLoading) {
      console.log('正在加载中，避免重复请求')
      return
    }
    this.setData({ isLoading: true })
    
    let req = {
      page: this.data.page,
      size: 10,
    }
    
    if (!this.data.isRefreshing) {
      wx.showLoading({ title: '加载中', mask: true })
    }
    
    try {
      let res = await shopMyList(req)
      if (!res || !res.data) {
        console.log('请求失败或无数据')
        this.setData({ isLoading: false })
        if (!this.data.isRefreshing) {
          wx.hideLoading()
        }
        return
      }
      
      if (!this.data.isRefreshing) {
        wx.hideLoading()
      }
      
      const statusMap = ['营业中', '即将开业', '筹备中']
      const enrichedNewData = res.data.content.map(item => ({
        ...item,
        businessStatusName: statusMap[item.businessStatus] || '未知'
      }))

      const newData = [...this.data.currentData, ...enrichedNewData]
      console.log('新加载数据:', res.data.content.length, '总数据:', newData.length)
      
      this.setData({
        page: this.data.page + 1,
        currentData: newData,
        isLoading: false,
        filteredData: this.data.searchKeyword ? 
          newData.filter(item => {
            return item.shopName.toLowerCase().includes(this.data.searchKeyword.toLowerCase()) ||
                   item.address.toLowerCase().includes(this.data.searchKeyword.toLowerCase())
          }) : newData
      })
      
      // 如果返回的数据少于请求的数量，说明已经到底了
      if (!res.data.content.length || res.data.content.length < 10) {
        console.log('已经到底了')
        this.setData({
          isEndFlag: true
        })
      }
    } catch (error) {
      console.error('加载数据出错:', error)
      this.setData({ isLoading: false })
      if (!this.data.isRefreshing) {
        wx.hideLoading()
      }
      wx.showToast({
        title: '加载失败',
        icon: 'none'
      })
    }
  },

  // 下拉刷新
  async onRefresh() {
    this.setData({
      isRefreshing: true,
      page: 0,
      currentData: [],
      filteredData: [],
      isEndFlag: false
    })
    
    await this.show()
    this.setData({
      isRefreshing: false
    })
  },

  // 跳转到添加店铺页面
  goToAddShop() {
    wx.navigateTo({
      url: '/pages/shop/addOrEdit/index'
    })
  },

  // 搜索输入处理
  onSearchInput(e) {
    const keyword = e.detail.value.trim()
    this.setData({
      searchKeyword: keyword
    })
    
    if (keyword === '') {
      // 如果搜索关键词为空，显示所有数据
      this.setData({
        filteredData: this.data.currentData
      })
    } else {
      // 根据关键词过滤数据
      const filtered = this.data.currentData.filter(item => {
        return item.shopName.toLowerCase().includes(keyword.toLowerCase()) ||
               item.address.toLowerCase().includes(keyword.toLowerCase())
      })
      this.setData({
        filteredData: filtered
      })
    }
  },

  async handleClick (e) {
    let { name, item, index, sonitem } = e.currentTarget.dataset
    let data = null, req = null, res = null, that = this, currentData = []
    switch (name) {
      case 'tab':
        if (this.data.control.active == index) return
        this.setData({
          currentData: [],
          filteredData: [],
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
      case '配置':
        wx.navigateTo({ url: `/pages/shop/addOrEdit/index?id=${item.id}` })
        break
      case '订单管理':
        wx.navigateTo({ url: `/pages/shop/orderList/index?shopId=${item.id}` })
        break
      case '店员管理':
        wx.navigateTo({ url: `/pages/employee/list/index?shopId=${item.id}` })
        break
      case '保洁记录':
        wx.navigateTo({ url: `/pages/clean/history/index?shopId=${item.id}` })
        break
      case '删除':
        wx.showModal({
          title: '确认删除',
          content: `确定要删除店铺"${item.shopName}"吗？此操作不可恢复。`,
          confirmColor: '#e74c3c',
          success: async (res) => {
            if (res.confirm) {
              wx.showLoading({ title: '删除中...', mask: true })
              try {
                const result = await shopDelete({ id: item.id })
                wx.hideLoading()
                
                if (result && result.msg === '店铺删除成功') {
                  wx.showToast({
                    title: '删除成功',
                    icon: 'success'
                  })
                  
                  // 从数据列表中移除已删除的店铺
                  const newCurrentData = this.data.currentData.filter(shop => shop.id !== item.id)
                  const newFilteredData = this.data.filteredData.filter(shop => shop.id !== item.id)
                  
                  this.setData({
                    currentData: newCurrentData,
                    filteredData: newFilteredData
                  })
                } else {
                  wx.showToast({
                    title: result?.msg || '删除失败',
                    icon: 'none'
                  })
                }
              } catch (error) {
                wx.hideLoading()
                wx.showToast({
                  title: '删除失败，请重试',
                  icon: 'none'
                })
                console.error('删除店铺出错:', error)
              }
            }
          }
        })
        break
      case '详情':
      case 'item':
        wx.navigateTo({ url: `/pages/shop/detail/index?id=${item.id}` })
        break
    }
  },
  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  }
})