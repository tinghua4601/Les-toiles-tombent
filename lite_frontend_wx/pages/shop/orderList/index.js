import { orderShopList, orderShopRefund } from '../../../api/order.js'
import { hasPermission } from '../../../utils/permissions'
import { shopDetail } from '../../../api/shop'

Page({
  data: {
    shopId: '',
    page: 0,
    size: 10,
    currentData: [],
    total: 0,
    totalAmount: 0,
    totalRefundAmount: 0,
    isEndFlag: false,
    isRefreshing: false,
    navHeight: 0,

    // 过滤相关
    statusFilter: -1,
    statusOptions: [
      { text: '全部状态', value: -1 },
      { text: '待支付', value: -2 },
      { text: '待开始', value: 0 },
      { text: '进行中', value: 1 },
      { text: '已结束', value: 3 },
      { text: '已取消', value: 4 },
      { text: '超时未到', value: 5 },
    ],
    showCalendar: false,
    startDate: null,
    endDate: null,
    dateRangeText: '',
    activeShortcut: '', // 'today', 'week', 'month'
    minDate: new Date(new Date().getFullYear() - 3, new Date().getMonth(), new Date().getDate()).getTime(),
    maxDate: new Date(new Date().getFullYear(), new Date().getMonth() + 6, new Date().getDate()).getTime(),

    // 退款弹窗相关
    refundDialogShow: false,
    refundOrderId: '',
    refundOrderNo: '',
    refundPayableAmount: 0,
    refundAlreadyRefunded: 0,
    refundMaxAmount: 0,
    refundInputAmount: '',
    refundReason: '',

    // 权限控制
    canRefund: false,
  },

  onLoad(options) {
    if (options.shopId) {
      this.setData({ shopId: options.shopId })
      this.computeAuthFlags(options.shopId)
      this.show()
    } else {
      wx.showToast({
        title: '店铺ID缺失',
        icon: 'none'
      })
      setTimeout(() => wx.navigateBack(), 1500)
    }
  },

  async computeAuthFlags(shopId) {
    try {
      const res = await shopDetail({ id: shopId })
      const shop = res?.data?.content
      if (shop) {
        this.setData({
          canRefund: hasPermission('order:refund', shop)
        })
      }
    } catch (err) {
      console.error(err)
    }
  },

  onNavHeight(e) {
    this.setData({ navHeight: e.detail.height })
  },

  async show() {
    if (this.data.isEndFlag) return

    let { shopId, page, size, statusFilter, startDate, endDate } = this.data
    let req = {
      shopId,
      page,
      size,
      orderStatus: statusFilter === -1 ? '' : (statusFilter === -2 ? -1 : statusFilter),
    }

    if (startDate) req.startDate = startDate
    if (endDate) req.endDate = endDate

    wx.showLoading({ title: '加载中', mask: true })
    try {
      let res = await orderShopList(req)
      wx.hideLoading()
      if (!res) return

      let content = res.data.content || []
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

      const newData = page === 0 ? content : [...this.data.currentData, ...content]
      this.setData({
        currentData: newData,
        total: res.data.total,
        totalAmount: res.data.totalAmount || 0,
        totalRefundAmount: res.data.totalRefundAmount || 0,
        page: page + 1,
        isEndFlag: content.length < size
      })
    } catch (e) {
      wx.hideLoading()
      console.error(e)
    }
  },

  async onRefresh() {
    this.setData({
      page: 0,
      currentData: [],
      isEndFlag: false,
      isRefreshing: true
    })
    await this.show()
    this.setData({ isRefreshing: false })
  },

  onStatusChange(e) {
    this.setData({
      statusFilter: e.detail,
      page: 0,
      currentData: [],
      isEndFlag: false
    })
    this.show()
  },

  onShowCalendar() {
    this.setData({ showCalendar: true })
  },

  onCloseCalendar() {
    this.setData({ showCalendar: false })
  },

  onConfirmCalendar(event) {
    const [start, end] = event.detail
    this.setData({
      showCalendar: false,
      startDate: start.getTime(),
      endDate: end.getTime() + 86399999, // 包含结束当天
      dateRangeText: `${this.formatDate(start)} - ${this.formatDate(end)}`,
      activeShortcut: '',
      page: 0,
      currentData: [],
      isEndFlag: false
    })
    this.show()
  },

  formatDate(date) {
    if (!(date instanceof Date)) return ''
    return `${date.getMonth() + 1}/${date.getDate()}`
  },

  onShortcut(e) {
    const type = e.currentTarget.dataset.type
    if (this.data.activeShortcut === type) return

    const now = new Date()
    let start, end

    if (type === 'today') {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59)
    } else if (type === 'week') {
      const day = now.getDay() || 7 // 1-7
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (day - 1))
      start.setHours(0, 0, 0, 0)
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59)
    } else if (type === 'month') {
      start = new Date(now.getFullYear(), now.getMonth(), 1)
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59)
    }

    this.setData({
      activeShortcut: type,
      startDate: start.getTime(),
      endDate: end.getTime(),
      dateRangeText: type === 'today' ? '今日' : (type === 'week' ? '本周' : '本月'),
      page: 0,
      currentData: [],
      isEndFlag: false
    })
    this.show()
  },

  onReset() {
    this.setData({
      statusFilter: -1,
      startDate: null,
      endDate: null,
      dateRangeText: '',
      activeShortcut: '',
      page: 0,
      currentData: [],
      isEndFlag: false
    })
    this.show()
  },

  onViewDetail(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({
      url: `/pages/order/detail/index?id=${id}`
    })
  },

  onShopRefund(e) {
    const { id, amount, refunded, orderNo } = e.currentTarget.dataset
    const maxRefund = (amount - refunded).toFixed(2)
    this.setData({
      refundDialogShow: true,
      refundOrderId: id,
      refundOrderNo: orderNo,
      refundPayableAmount: amount,
      refundAlreadyRefunded: refunded,
      refundMaxAmount: maxRefund,
      refundInputAmount: maxRefund,
      refundReason: ''
    })
  },

  onRefundAmountInput(e) {
    this.setData({ refundInputAmount: e.detail.value })
  },

  onRefundReasonInput(e) {
    this.setData({ refundReason: e.detail.value })
  },

  onCloseRefundDialog() {
    this.setData({ refundDialogShow: false })
  },

  async onConfirmRefund() {
    let { refundOrderId, refundInputAmount, refundReason, refundMaxAmount } = this.data
    let amount = parseFloat(refundInputAmount)
    if (!amount || amount <= 0) {
      wx.showToast({ title: '请输入正确的退款金额', icon: 'none' })
      return
    }
    if (amount > parseFloat(refundMaxAmount)) {
      wx.showToast({ title: `退款金额不能超过可退余额 ${refundMaxAmount}元`, icon: 'none' })
      return
    }

    wx.showLoading({ title: '提交中...', mask: true })
    try {
      let res = await orderShopRefund({
        orderId: refundOrderId,
        refundAmount: amount,
        reason: refundReason || '商家强制退款'
      })
      wx.hideLoading()
      if (res && res.msg) {
        wx.showToast({ title: res.msg, icon: res.data ? 'success' : 'none' })
        if (res.data) {
          this.setData({ refundDialogShow: false })
          this.onRefresh()
        }
      }
    } catch (e) {
      wx.hideLoading()
      wx.showToast({ title: '退款失败', icon: 'none' })
    }
  },

  onShowRefundTip(e) {
    const { item } = e.currentTarget.dataset
    let message = ''
    
    if (!item.transactionId) {
      message = '该订单尚未支付或无在线支付流水，无法进行系统退款。'
    } else if (item.refundAmount >= item.payableAmount) {
      message = '该订单已完成全额退款，无可退余额。'
    } else {
      message = '当前状态暂不支持强制退款。'
    }

    wx.showModal({
      title: '不可退款说明',
      content: message,
      showCancel: false,
      confirmText: '我知道了'
    })
  }
})
