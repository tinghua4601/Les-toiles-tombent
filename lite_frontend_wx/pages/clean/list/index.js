import { shopAppointmentList, shopDelete } from '../../../api/shop'
import { hasPermission } from '../../../utils/permissions'

Page({

  data: {

    currentData: [],
    filteredData: [],
    currentQuery: {},
    centerLocation: {},
    isEndFlag: false,
    isLoading: false,
    isRefreshing: false,
    page: 0,
    infoData: {},
    searchKeyword: ''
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

  onShow() {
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

  async show() {
    try {
      let res = await shopAppointmentList()
      if (!res || !res.data) return
      const infoData = this.data.infoData
      const newData = [...this.data.currentData, ...res.data.content.map(item => {
        // 从 employeeData 中获取角色名
        let roleName = '员工'
        if (infoData.employeeData && Array.isArray(infoData.employeeData)) {
          const shopId = item.id || item._id
          const empInfo = infoData.employeeData.find(e => e.shopId === shopId)
          if (empInfo && empInfo.roleName) roleName = empInfo.roleName
        }
        return {
          ...item,
          roleName,
          canClean: hasPermission('clean:submit', item),
          canViewHistory: hasPermission('clean:viewAll', item),
          canViewOrders: hasPermission('shop:viewOrders', item),
          canManageEmployee: hasPermission('employee:assign', item)
        }
      })]

      this.setData({
        currentData: newData,
        filteredData: this.data.searchKeyword ?
          newData.filter(item => {
            return item.shopName.toLowerCase().includes(this.data.searchKeyword.toLowerCase()) ||
              item.address.toLowerCase().includes(this.data.searchKeyword.toLowerCase())
          }) : newData
      })

    } catch (error) {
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

  async handleClick(e) {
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
          success(e) {
            console.log(e, '111?')
          },
          fail(err) {
            console.log(err, '?')
          }
        })
        break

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
      case 'item':
        wx.navigateTo({ url: `/pages/clean/detail/index?id=${item.id}` })
        break
      case '打扫':
        wx.navigateTo({ url: `/pages/clean/detail/index?id=${item.id}` })
        break
      case '记录':
        wx.navigateTo({ url: `/pages/clean/history/index?shopId=${item.id}` })
        break
      case '订单':
        wx.navigateTo({ url: `/pages/shop/orderList/index?shopId=${item.id}` })
        break
    }
  }
})