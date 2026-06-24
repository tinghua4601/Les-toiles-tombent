import { orderDetail, orderRenew, orderStart, orderEnd, orderCancel, orderRepay, orderCheckPayStatus } from '../../../api/order.js'
import { wechatpay } from '../../../api/index.js'
import { startAutoRefresh, stopAutoRefresh } from '../../../utils/index.js'

Page({
  data: {
    infoData: {},
    currentQuery: {},
    currentData: {},
    currentTimestamp: 0,
    popupShow: false,
    currentItem: {},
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
    navHeight: 0,
  },

  onLoad(options) {
    this.setData({ currentQuery: options })
    this.firstShow()
    this.show()
    startAutoRefresh(this);
  },
  onUnload() {
    stopAutoRefresh(this);
  },
  async onRefresh() {
    await this.show();
  },
  firstShow() {
    let infoData = wx.getStorageSync('infoData') || '{}'
    this.setData({
      infoData: JSON.parse(infoData),
      currentTimestamp: new Date().getTime()
    })
  },
  async show() {
    wx.showLoading({ title: '加载中', mask: true })
    let res = await orderDetail(this.data.currentQuery)
    if (!res) return
    wx.hideLoading()
    let content = res.data.content

    // 格式化时间
    if (content.timeInterval && content.timeInterval[0]) {
      let { year, month, date, hour, minute } = content.timeInterval[0]
      content['startTime'] = `${year}/${month}/${date} ${hour}:${String(minute).padStart(2, '0')}`
    }
    if (content.timeInterval && content.timeInterval[1]) {
      let { year, month, date, hour, minute } = content.timeInterval[1]
      content['endTime'] = `${year}/${month}/${date} ${hour}:${String(minute).padStart(2, '0')}`
    }

    this.setData({
      currentData: content,
      currentTimestamp: new Date().getTime()
    })
  },
  async onClose() {
    this.setData({
      popupShow: false
    })
  },
  async handleClick(e) {
    let { name, item } = e.currentTarget.dataset
    let res = null
    switch (name) {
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

        // 延迟刷新，让用户看清提示
        setTimeout(() => {
          this.show()
        }, 1000)
        break
      case '取消订单':
        let nowTimeDetail = Date.now();
        let startTimeDetail = item.timeInterval[0].timestamp;
        let cancelContentDetail = '确定要取消该订单吗？';
        
        if (item.orderStatus == -1) {
          cancelContentDetail = '订单尚未支付，确定要取消吗？';
        } else if (nowTimeDetail > startTimeDetail) {
          cancelContentDetail = '订单使用时间已开始，此时取消将扣除前半小时的起始期费用作为违约金，差价后续退回。\n\n如算后可退金额为0则无法取消，建议您入店使用。确定要强退吗？';
        }
        
        const confirmRes = await wx.showModal({
          title: '温馨提示',
          content: cancelContentDetail
        })
        if (!confirmRes.confirm) return
        
        wx.showLoading({ title: '正在取消...', mask: true })
        try {
          res = await orderCancel({ roomId: item.roomId, orderId: item.id })
        } catch (e) {
          console.error(e)
          res = null
        }
        wx.hideLoading()

        if (!res) return
        wx.showToast({
          title: '取消成功',
          icon: 'success'
        })
        setTimeout(() => {
          wx.navigateBack()
        }, 1500)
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

        const settleRes = await wx.showModal({
          title: '提前结束确认',
          content: `确定要提前结束并结算吗？\n\n当前已使用约 ${usedMinutes} 分钟，预估可退还金额为 ¥${refundEstimate}。退款将原路返回您的支付账户。`,
          confirmColor: '#0073f4'
        })
        if (!settleRes.confirm) return

        wx.showLoading({ title: '正在提交...', mask: true })
        res = await orderEnd({ roomId: item.roomId, orderId: item.id })
        wx.hideLoading()
        if (!res) return
        wx.showToast({
          title: '结算成功',
          icon: 'success'
        })
        this.show()
        break
      case '续单':
        // 动态生成带有具体结束时间的选项
        let endTimeStr = item.timeInterval[1].timestamp;
        let newColumns = this.data.columns.map((colText, i) => {
          // colText 是 '半小时', '1小时' 等
          // columns 的基础定义没有变，我们只是在展示前加上时间
          // 但考虑到原始 columns 是固定的字符串数组，我们最好保留一个原始的 duration 列表
          let endMs = new Date(endTimeStr + (i + 1) * 1800000);
          let h = endMs.getHours();
          let m = String(endMs.getMinutes()).padStart(2, '0');
          return `${colText} (至 ${h}:${m})`;
        });
        
        this.setData({
          currentItem: item,
          dynamicColumns: newColumns, // 使用新的变量存储动态选项
          popupShow: true
        })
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
              this.show()
            }
          } else if (res && res.data && res.data.paid) {
            wx.showToast({ title: '订单已支付', icon: 'success' })
            this.show()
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

    wx.showLoading({ title: '正在提交...', mask: true })
    let res = await orderRenew({
      addedMinutes,
      roomId: this.data.currentItem.roomId,
      orderId: this.data.currentItem.id,
    })
    wx.hideLoading()

    if (!res) return

    // 如果返回了支付参数，说明需要付费续单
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
          // 用户取消支付或支付失败，不刷新页面，保留弹窗
          return
        }
      } catch (err) {
        wx.hideLoading()
        console.error('续费支付失败:', err)
        return
      }
    } else {
      // 免费续单直接成功
      wx.showToast({
        title: `续订成功`,
        icon: "success",
        duration: 2000,
      })
    }

    this.setData({
      popupShow: false
    })
    this.show()
  },
  onCancel() {
    this.setData({
      popupShow: false
    })
  },
  // 跳转到店铺详情
  goToShop() {
    if (this.data.currentData.shopId) {
      wx.navigateTo({
        url: `/pages/shop/detail/index?id=${this.data.currentData.shopId}`
      })
    }
  },
  // 跳转到房间详情
  goToRoom() {
    if (this.data.currentData.roomId) {
      wx.navigateTo({
        url: `/pages/room/detail/index?id=${this.data.currentData.roomId}`
      })
    }
  },
  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  }
})