import { orderList, orderRenew, orderStart, orderEnd, orderCancel, orderRepay, orderCheckPayStatus } from '../../../api/order.js'
import { wechatpay } from '../../../api/index.js'
// import { roomPowerOn, roomPowerOff } from '../../../api/room.js'
import { startAutoRefresh, stopAutoRefresh } from '../../../utils/index.js'
Page({

  /**
   * 页面的初始数据
   */
  data: {
    infoData: {},
    image: 'https://gimg2.baidu.com/image_search/src=http%3A%2F%2Fsafe-img.xhscdn.com%2Fbw%2Feb491b00-2913-41d5-af37-b08cf6bb8926%3FimageView2%2F2%2Fw%2F1080%2Fformat%2Fjpg&refer=http%3A%2F%2Fsafe-img.xhscdn.com&app=2002&size=f9999,10000&q=a80&n=0&g=0n&fmt=auto?sec=1703234715&t=5b14d1690d9c9d8e2e134c1601b0cf8f',
    cardGroupBox: [
      {
        image: '../../../assests/images/personalCenter/收藏店铺.png',
        name: '收藏店铺',
        url: ''
      },
      {
        image: '../../../assests/images/personalCenter/我的订单.png',
        name: '我的订单',
        url: ''
      },
      {
        image: '../../../assests/images/personalCenter/我的店铺.png',
        name: '我的店铺',
        url: '/pages/shop/list/index?active=0'
      },
    ],
    page: 0,
    currentData: [],
    allData: [], // 存储所有订单数据
    searchKeyword: '', // 搜索关键词
    isEndFlag: false,
    currentTimestamp: 0,
    statusFilter: -1,
    statusOptions: [
        { text: '全部状态', value: -2 },
        { text: '待支付', value: -1 },
        { text: '待开始', value: 0 },
        { text: '进行中', value: 1 },
        { text: '已结束', value: 2 },
        { text: '已取消', value: 4 },
        { text: '超时未到', value: 5 },
      ],

    popupShow: false,
    minDate: '',
    maxDate: '',
    currentDate: '',
    filter(type, options) {
      if (type === 'minute') {
        return options.filter((option) => option % 30 === 0);
      }
      return options;
    },
    columns: [
      '半小时',
      '1小时',
      '1.5小时',
      '2小时',
      '2.5小时',
      '3小时',
      '3.5小时',
      '4小时',
      '4.5小时',
      '5小时',
      '5.5小时',
      '6小时',
    ],
    currentItem: {},
    isRefreshing: false,
    total: 0,
    navHeight: 0,
    rulesPopupShow: false
  },

  onNavHeight(e) {
    this.setData({ navHeight: e.detail.height })
  },

  onShow() {
    this.setData({
      page: 0,
      currentData: [],
      allData: [],
      searchKeyword: '',
      statusFilter: -2,
      currentTimestamp: new Date().getTime(),
      isEndFlag: false
    })
    this.show()
  },
  onLoad(options) {
    this.firstShow()
    startAutoRefresh(this);
  },
  onUnload() {
    // 页面卸载时停止自动刷新
    stopAutoRefresh(this);
  },
  async onRefresh() {
    this.setData({
      page: 0,
      currentData: [],
      allData: [],
      searchKeyword: '',
      statusFilter: -2,
      isEndFlag: false,
      currentTimestamp: new Date().getTime()
    })
    await this.show();
    this.setData({
      isRefreshing: false
    })
  },

  firstShow() {
    let infoData = wx.getStorageSync('infoData') || '{}'
    this.setData({
      infoData: JSON.parse(infoData)
    })
  },
  async show() {
    console.log('触发上拉加载，当前页码:', this.data.page, '是否已结束:', this.data.isEndFlag);

    // 如果已经到底，不再加载
    if (this.data.isEndFlag) {
      console.log('已经到底，不再加载');
      return;
    }

    let req = {
      page: this.data.page,
      size: 10,
    }
    wx.showLoading({ title: '加载中', mask: true })
    let res = await orderList(req)
    if (!res) {
      wx.hideLoading();
      return;
    }
    wx.hideLoading()
    let content = res.data.content
    console.log('订单查询成功，数据详情:', content.map(i => ({
      orderNo: i.orderNo,
      status: i.orderStatus,
      startTime: i.timeInterval[0]?.timestamp,
      now: new Date().getTime(),
      deviceState: i.roomInfo?.deviceInfo?.[0]?.state
    })));

    // date: 4 hour: 14 minute: 0 month: 6 year: 2025
    content.forEach(item => {
      if (item.timeInterval[0]) {
        let { year, month, date, hour, minute } = item.timeInterval[0]
        item['startTime'] = `${year}/${month}/${date} ${hour}:${String(minute).padStart(2, '0')}`
      }
      if (item.timeInterval[1]) {
        let { year, month, date, hour, minute } = item.timeInterval[1]
        item['endTime'] = `${year}/${month}/${date} ${hour}:${String(minute).padStart(2, '0')}`
      }
    })

    const newData = [...this.data.currentData, ...content];
    const allNewData = [...this.data.allData, ...content];
    this.setData({
      page: this.data.page + 1,
      currentData: newData,
      allData: allNewData,
      total: res.data.total
    })

    // 如果返回的数据少于请求的数量，说明已经到底了
    if (!content.length || content.length < 10) {
      console.log('已经到底，设置isEndFlag为true');
      this.setData({
        isEndFlag: true
      })
    }
  },
  async onClose() {
    this.setData({
      popupShow: false
    })
  },

  async handleClick(e) {
    let { name, item, index, sonitem } = e.currentTarget.dataset
    let data = null, req = null, res = null, res1 = null, that = this, currentData = []
    switch (name) {
      case '登录':
        if (!this.data.infoData.userId) return wx.redirectTo({
          url: `/pages/personalCenter/login/index`,
        })
        break
      case '退出登录':
        res = await wx.showModal({
          title: '提示',
          content: '是否退出登录'
        })
        if (!res.confirm) return
        wx.clearStorage()
        wx.navigateTo({ url: '/pages/personalCenter/login/index' })
        break
      case 'cardGroupBox':
        wx.navigateTo({ url: item.url })
        break
      case '开门':
        wx.showLoading({ title: '正在开门...', mask: true })
        try {
          res = await orderStart({
            roomId: item.roomId,
            orderId: item.id
          })
        } catch (error) {
          console.error(error)
        }
        wx.hideLoading()

        if (!res) return

        wx.vibrateShort({ type: 'medium' })
        wx.showToast({
          title: '开门成功',
          icon: 'success',
          duration: 2000
        })

        this.setData({
          page: 0,
          currentData: [],
          allData: [],
          searchKeyword: '',
          isEndFlag: false
        })
        this.show()
        break
      case '取消订单':
        let nowTimeList = Date.now();
        let startTimeList = item.timeInterval[0].timestamp;
        let cancelContentList = '确定要取消该订单吗？';
        
        if (item.orderStatus == -1) {
          cancelContentList = '订单尚未支付，确定要取消吗？';
        } else if (nowTimeList > startTimeList) {
          cancelContentList = '订单使用时间已开始，此时取消将扣除前半小时的起始期费用作为违约金，差价后续退回。\n\n如算后可退金额为0则无法取消，建议您入店使用。确定要强退吗？';
        }
        res = await wx.showModal({
          title: '温馨提示',
          content: cancelContentList
        })
        if (!res.confirm) return

        wx.showLoading({ title: '正在取消...', mask: true })
        try {
          res = await orderCancel({ roomId: item.roomId, orderId: item.id })
        } catch (error) {
          console.error(error)
        }
        wx.hideLoading()

        if (!res) return

        wx.showToast({
          title: '取消成功',
          icon: 'success'
        })

        this.setData({
          page: 0,
          currentData: [],
          allData: [],
          searchKeyword: '',
          isEndFlag: false
        })
        this.show()
        break
      case '结束并结算':
        // 小于三十分钟不让提前结算
        if (item.timeInterval[1].timestamp - item.timeInterval[0].timestamp <= 1000 * 60 * 30) return wx.showToast({
          title: '小于三十分钟不让提前结束',
          icon: 'none'
        })

        // 计算预估退款
        let now = Date.now();
        let start = item.timeInterval[0].timestamp;
        let end = item.timeInterval[1].timestamp;
        let totalMinutes = item.totalMinutes || (end - start) / (1000 * 60);
        let usedMinutes = Math.ceil((now - start) / (1000 * 60));
        let remainingMinutes = Math.max(0, totalMinutes - usedMinutes);
        let refundEstimate = 0;
        if (remainingMinutes > 0 && item.payableAmount > 0) {
          refundEstimate = (item.payableAmount * (remainingMinutes / totalMinutes)).toFixed(2);
        }

        res = await wx.showModal({
          title: '提前结束确认',
          content: `确定要提前结束并结算吗？\n\n当前已使用约 ${usedMinutes} 分钟，预估可退还金额为 ¥${refundEstimate}。退款将原路返回您的支付账户。`,
          confirmColor: '#0073f4'
        })
        if (!res.confirm) return

        wx.showLoading({ title: '正在结算...', mask: true })
        try {
          res = await orderEnd({ roomId: item.roomId, orderId: item.id })
        } catch (error) {
          console.error(error)
        }
        wx.hideLoading()

        if (!res) return

        wx.showToast({
          title: '结算成功',
          icon: 'success'
        })

        this.setData({
          page: 0,
          currentData: [],
          allData: [],
          searchKeyword: '',
          isEndFlag: false
        })
        this.show()
        break
      case '续单':
        // 动态生成带有具体结束时间的选项
        let endTimeStr = item.timeInterval[1].timestamp;
        let newColumns = this.data.columns.map((colText, i) => {
          let endMs = new Date(endTimeStr + (i + 1) * 1800000);
          let h = endMs.getHours();
          let m = String(endMs.getMinutes()).padStart(2, '0');
          return `${colText} (至 ${h}:${m})`;
        });

        this.setData({
          currentItem: item,
          dynamicColumns: newColumns,
          popupShow: true
        })
        // wx.navigateTo({
        //   url: `/pages/room/detail/index?id=${item.roomId}&orderId=${item.id}`
        // })
        break
      case '查看详情':
        wx.navigateTo({ url: '/pages/order/detail/index?id=' + item.id })
        break
      case '去支付':
        wx.showLoading({ title: '正在调起支付...', mask: true })
        try {
          const res = await orderRepay({ orderId: item.id })
          if (res && res.data && res.data.paymentParams) {
            const payRes = await wechatpay(res.data.paymentParams)
            if (payRes) {
              wx.showLoading({ title: '确认支付结果...' })
              try {
                await orderCheckPayStatus({ orderId: item.id })
              } catch (e) {
                console.error('查询支付状态失败:', e)
              }
              wx.hideLoading()
              wx.showToast({ title: '支付成功', icon: 'success' })
              // 刷新列表
              this.setData({
                page: 0,
                currentData: [],
                allData: [],
                isEndFlag: false
              })
              this.show()
            }
          } else if (res && res.data && res.data.paid) {
            wx.showToast({ title: '订单已支付', icon: 'success' })
            this.onRefresh()
          }
        } catch (error) {
          console.error(error)
        }
        wx.hideLoading()
        break
    }

  },
  async onConfirm(event) {
    const { picker, value, index } = event.detail;
    let addedMinutes = (index + 1) * 30; // 每次索引增加半小时

    wx.showLoading({ title: '正在续单...', mask: true })
    let res = null
    try {
      res = await orderRenew({
        addedMinutes,
        roomId: this.data.currentItem.roomId,
        orderId: this.data.currentItem.id,
      })
    } catch (error) {
      console.error(error)
    }
    wx.hideLoading()

    if (!res) return

    // 如果返回支付参数，则需要支付
    if (res.data && res.data.paymentParams) {
      wx.showLoading({ title: '正在调起支付...', mask: true })
      try {
        const payRes = await wechatpay(res.data.paymentParams)
        wx.hideLoading()
        if (payRes) {
          wx.showLoading({ title: '确认支付结果...' })
          try {
            await orderCheckPayStatus({ orderNo: res.data.orderNo })
          } catch (e) {
            console.error('查询支付状态失败:', e)
          }
          wx.hideLoading()
          wx.showToast({ title: '续费支付成功', icon: 'success' })
        } else {
          // 支付取消或失败
          return
        }
      } catch (err) {
        wx.hideLoading()
        console.error('续费支付失败:', err)
        return
      }
    } else {
      // 免费续订成功
      wx.showToast({
        title: `续订成功`,
        icon: "success",
        duration: 2000,
      })
    }

    this.setData({
      popupShow: false,
      isEndFlag: false
    })
    
    setTimeout(() => {
      this.setData({
        currentData: [],
        allData: [],
        searchKeyword: '',
        statusFilter: -2,
        page: 0,
      })
      this.show()
    }, 800)
  },
  onCancel() {
    this.setData({
      popupShow: false
    })
  },
  toggleRules() {
    this.setData({
      rulesPopupShow: !this.data.rulesPopupShow
    });
  },
  getPhoneNumber(e) {
    console.log(e.detail.code)  // 动态令牌
    console.log(e.detail.errMsg) // 回调信息（成功失败都会返回）
    console.log(e.detail.errno)  // 错误码（失败时返回）
  },

  // 搜索输入处理
  onSearchInput(e) {
    const keyword = e.detail.value.trim();
    this.setData({
      searchKeyword: keyword
    });
    this.filterOrders();
  },

  // 状态过滤处理
  onStatusChange(e) {
    this.setData({
      statusFilter: e.detail
    });
    this.filterOrders();
  },

  // 过滤订单
  filterOrders() {
    const { allData, searchKeyword, statusFilter } = this.data;
    if (!searchKeyword && statusFilter === -2) {
      this.setData({
        currentData: allData
      });
      return;
    }

    const filteredData = allData.filter(item => {
      const orderNo = String(item.orderNo || '');
      const shopName = item.shopInfo && item.shopInfo.shopName ? String(item.shopInfo.shopName) : '';
      const matchesKeyword = !searchKeyword || orderNo.includes(searchKeyword) || shopName.includes(searchKeyword);

      let matchesStatus = true;
      if (statusFilter !== -2) {
        if (statusFilter === 2) {
          matchesStatus = item.orderStatus === 2 || item.orderStatus === 3;
        } else {
          matchesStatus = item.orderStatus === statusFilter;
        }
      }

      return matchesKeyword && matchesStatus;
    });

    this.setData({
      currentData: filteredData
    });
  }
})