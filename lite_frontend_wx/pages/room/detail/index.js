import { orderCreate, orderRenew, orderCheckPayStatus } from '../../../api/order'
import { roomDetail } from '../../../api/room'
import { wechatpay } from '../../../api/index'

Page({
  data: {
    currentDate: {},
    dateList: [],
    chooseDate: {},
    selectedTimeSlots: [],
    stepper: 1,
    startTime: '',
    totalTime: 0,
    todayStartTime: '',
    currentQuery: {},
    maxStep: 0,
    startTimestamp: '',
    endTimestamp: '',
    // 当前可选择的时间
    currentTime: '',
    // 保洁上班时间
    cleanerStartTime: '08:00',
    // 保洁下班时间
    cleanerEndTime: '18:00',
    currentData: {},
    isOwner: false, // 是否是商家
    infoData: {},
    navHeight: 0
  },
  onLoad(options) {
    let infoData = JSON.parse(wx.getStorageSync('infoData') || "{}")
    this.setData({ currentQuery: options, infoData })
    this.init()
    this.show()
    this.resetIdleTimer()
  },
  onUnload() {
    if (this.idleTimeout) clearTimeout(this.idleTimeout)
  },
  resetIdleTimer() {
    if (this.idleTimeout) clearTimeout(this.idleTimeout)
    this.idleTimeout = setTimeout(() => {
      console.log('1分钟无操作，自动返回上一页')
      wx.navigateBack()
    }, 60000)
  },
  daysBetween(date1, date2) {
    // 获取两个日期的毫秒数
    const timeDiff = Math.abs(date2.getTime() - date1.getTime())
    // 将毫秒数转换为天数（一天有 86,400,000 毫秒）
    const daysDiff = Math.ceil(timeDiff / (1000 * 3600 * 24))
    return daysDiff
  },

  getEndTime(val) {
    const { chooseDate } = this.data
    console.log(chooseDate, 'chooseDate')
    let year = new Date().getFullYear()
    let startTimestamp = new Date(
      `${year}/${chooseDate.month}/${chooseDate.date} ${val}:00`
    ).getTime()
    // if (val === "00:00" && new Date().getDate() == chooseDate.date) startTimestamp = startTimestamp + 86400000
    let endTimestamp = startTimestamp + 1800000 * this.data.stepper
    let endDate = new Date(endTimestamp)
    // 格式化为HH:MM
    let newDate = endDate.getDate().toString().padStart(2, '0')
    let newHours = endDate.getHours().toString().padStart(2, '0')
    let newMinutes = endDate.getMinutes().toFixed(0).toString().padStart(2, '0')
    let formattedTime = `${newHours}:${newMinutes}`
    this.setData({
      startTimestamp,
      endTimestamp
    })
    return formattedTime
  },
  // 将时间字符串转换为分钟数
  timeToMinutes(timeStr) {
    var arr = timeStr.split(':').map(function (val) {
      return parseInt(val)
    })
    return arr[0] * 60 + arr[1]
  },
  init() {
    const days = 7 // 近7天
    const week = ['日', '一', '二', '三', '四', '五', '六'] // 星期
    const dateList = Array.from({ length: days }, (v, i) => i).map((day) => {
      const date = new Date()
      date.setDate(date.getDate() + day)
      return {
        year: date.getFullYear(),
        month: date.getMonth() + 1,
        date: date.getDate(),
        week: week[date.getDay()]
      }
    })
    this.setData({
      dateList,
      chooseDate: dateList[0]
    })

    let that = this
    Object.defineProperty(this.data, 'currentTime', {
      set: function (newValue) {
        that.setData({
          endTime: that.getEndTime(newValue),
          startTime: newValue,
          stepper: 1
        })
        setTimeout(() => {
          that.setData({
            totalTime: that.getHoursAndMinutes(
              that.data.startTime,
              that.data.endTime
            )
          })
          that.resetIdleTimer()
        }, 100)
      },
      configurable: true,
      enumerable: true
    })
  },
  init1(autoSwitch = true) {
    let { year, month, date } = this.data.chooseDate
    const nowDate = new Date()
    nowDate.setFullYear(year)
    nowDate.setMonth(month - 1)
    nowDate.setDate(date)
    if (date != new Date().getDate()) nowDate.setHours(0, 0, 0)
    const nowEndDate = new Date(`${year}/${month}/${date} 23:59:59`)
    // endTimestamp 第一次赋值
    let endTimestamp = null
    for (let i of this.data.selectedTimeSlots) {
      let aa = i[0].timestamp
      let bb = i[1].timestamp
      if (nowDate.getTime() >= aa && nowDate.getTime() <= bb) {
        endTimestamp = bb
        break
      }
    }
    // 判断是否当前时间是否有连续 连续的话使用最后一个时间段的结束时间
    // 以开始时间在今天为准（含跨天订单，如23:30~次日00:00）
    let timeSegments = []
    for (let i of this.data.selectedTimeSlots) if (i[0].timestamp >= nowDate.getTime() && i[0].timestamp < nowEndDate.getTime()) timeSegments.push(i)
    timeSegments = timeSegments.sort((a, b) => {
      let aa = new Date(
        `${a[0].year}/${a[0].month}/${a[0].date} ${a[0].hour}:${a[0].minute}:00`
      ).getTime()
      let bb = new Date(
        `${b[0].year}/${b[0].month}/${b[0].date} ${b[0].hour}:${b[0].minute}:00`
      ).getTime()
      return aa - bb
    })

    // 统一的"计算下一个可用时间"函数，考虑保洁缓冲和30分钟取整
    const calcNextAvailable = (endTs) => {
      const endDate = new Date(endTs)
      const endTotalM = endDate.getHours() * 60 + endDate.getMinutes()
      const cleanerStart = this.timeToMinutes(this.data.cleanerStartTime)
      const cleanerEnd = this.timeToMinutes(this.data.cleanerEndTime)
      const needClean = cleanerStart < endTotalM && cleanerEnd > endTotalM
      let nextTs = endTs + (needClean ? 30 * 60 * 1000 : 0)
      const m = new Date(nextTs).getMinutes()
      if (m !== 0 && m !== 30) nextTs += (m < 30 ? 30 - m : 60 - m) * 60 * 1000
      return new Date(nextTs)
    }

    let currentDate = nowDate

    // 判断当前时间与最近订单的关系，确保预订时间合理
    if (timeSegments[0]) {
      const firstOrderStart = timeSegments[0][0].timestamp
      const firstOrderEnd = timeSegments[0][1].timestamp
      const currentTimestamp = currentDate.getTime()

      // 情况1: 当前时间在订单进行中
      if (currentTimestamp >= firstOrderStart && currentTimestamp < firstOrderEnd) {
        currentDate = calcNextAvailable(firstOrderEnd)
      }
      // 情况2: 当前时间距离订单开始不足30分钟
      else if (firstOrderStart - currentTimestamp < 30 * 60 * 1000 && currentTimestamp < firstOrderStart) {
        currentDate = calcNextAvailable(firstOrderEnd)
      }
    }
    if (timeSegments.length > 0) {
      for (let i = 0; i < timeSegments.length - 1; i++) {
        const currentSegment = timeSegments[i]
        const nextSegment = timeSegments[i + 1]
        const timeDiff = nextSegment[0].timestamp - currentSegment[1].timestamp
        if (timeDiff <= 3600000) endTimestamp = nextSegment[1].timestamp
        if (endTimestamp && timeDiff > 3600000) break
      }
    }

    if (endTimestamp) {
      currentDate = calcNextAvailable(endTimestamp)
    }

    // 循环检查：确保 currentDate 不落在任何已有订单的占用区间或保洁区间内
    // 例如 Order A 结束后 = 11:30，但 Order B 从 11:30 开始，需要继续跨过 Order B
    {
      const cleanerStart = this.timeToMinutes(this.data.cleanerStartTime)
      const cleanerEnd = this.timeToMinutes(this.data.cleanerEndTime)
      let changed = true
      while (changed) {
        changed = false
        for (let slot of this.data.selectedTimeSlots) {
          const slotStart = slot[0].timestamp
          const slotEnd = slot[1].timestamp
          const ts = currentDate.getTime()
          const slotEndTotalM = new Date(slotEnd).getHours() * 60 + new Date(slotEnd).getMinutes()
          const needClean = cleanerStart < slotEndTotalM && cleanerEnd > slotEndTotalM
          const cleanEnd = slotEnd + (needClean ? 30 * 60 * 1000 : 0)
          // 如果 currentDate 落在订单占用区间 [start, end) 或保洁区间 [end, end+30min)
          if (ts >= slotStart && ts < cleanEnd) {
            currentDate = calcNextAvailable(slotEnd)
            changed = true
            break
          }
        }
      }
    }


    const targetDate = currentDate.getDate()
    const targetMonth = currentDate.getMonth() + 1
    const targetYear = currentDate.getFullYear()
    const isCrossDay = targetDate !== date || targetMonth !== month || targetYear !== year

    // 当日期跨天时：自动加载(autoSwitch=true)则切到明天，手动点日期(autoSwitch=false)则置空
    if (isCrossDay && !autoSwitch) {
      this.setData({
        currentTime: '',
        todayStartTime: '',
        startTime: '',
        endTime: '',
        totalTime: { totalMinutes: 0, hours: 0, minutes: 0 }
      })
      return
    }

    const hour = currentDate.getHours()
    const minute = currentDate.getMinutes()
    let todayStartTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`

    if (isCrossDay && autoSwitch) {
      // 自动切换：从 dateList 找到明天那条（含 week 字段）
      const matchedDate = this.data.dateList.find(d => d.date === targetDate && d.month === targetMonth && d.year === targetYear)
      const newChooseDate = matchedDate || { year: targetYear, month: targetMonth, date: targetDate }
      this.setData({
        currentTime: todayStartTime,
        todayStartTime,
        chooseDate: newChooseDate
      })
    } else {
      this.setData({
        currentTime: todayStartTime,
        todayStartTime
      })
    }
  },
  init2() {
    // if (this.data.todayStartTime == '00:00') {
    //   this.setData({
    //     chooseDate: this.data.dateList[1]
    //   })
    // }
  },
  async show() {
    let res = await roomDetail({ id: this.data.currentQuery.id })
    if (!res) return
    
    // 从 API 响应中获取保洁时间
    const cleanerStartTime = res?.data?.content?.cleanerStartTime || '08:00'
    const cleanerEndTime = res?.data?.content?.cleanerEndTime || '18:00'
    
    this.setData({
      selectedTimeSlots: res?.data?.content?.selectedTimeSlots,
      currentData: res?.data?.content,
      // 设置保洁时间
      cleanerStartTime,
      cleanerEndTime
    })
    // 判断是否是商家
    const { infoData, currentData } = this.data
    if (infoData.userId && currentData) {
      if (infoData.userId === currentData.creatorId) {
        this.setData({ isOwner: true })
      }
    }
    this.init1()
    this.init2()
    const childComponent = this.selectComponent('#child')
    childComponent.init(`${this.data.todayStartTime}`)
  },
  calculateTimeDifference(startHour, startMinute, endHour, endMinute) {
    // 创建开始时间的 Date 对象
    const startDate = new Date()
    startDate.setHours(startHour, startMinute, 0)
    // 创建结束时间的 Date 对
    const endDate = new Date()
    endDate.setHours(endHour, endMinute, 0)
    let isCrossDay = false
    if (startDate > endDate) {
      // 如果跨天，将结束时间加一天（24小时）
      endDate.setDate(endDate.getDate() + 1)
      isCrossDay = true
    }

    // 计算时间差（以毫秒为单位）
    const timeDifferenceMs = endDate - startDate
    // 将时间差转换为分钟
    const timeDifferenceMinutes = timeDifferenceMs / (1000 * 60)
    return timeDifferenceMinutes
  },
  getHoursAndMinutes(start, end) {
    const totalMinutes = (this.data.endTimestamp - this.data.startTimestamp) / 60000;
    const hours = Math.floor(totalMinutes / 60);
    const minutes = parseInt(totalMinutes % 60);
    return {
      totalMinutes,
      hours,
      minutes
    }
  },
  async handleClick(e) {
    let { name, item, index, sonitem } = e.currentTarget.dataset
    let data = null,
      req = null,
      res = null,
      that = this,
      currentData = []
    switch (name) {
      case '选择日期':
        this.resetIdleTimer()
        this.setData({
          stepper: 1,
          chooseDate: item
        })
        this.init1(false)  // 手动切日期：不自动跳转，全满则置空
        break
      case '选择时间':
        break
    }
  },
  onChange(event) {
    this.resetIdleTimer()
    this.setData({
      stepper: event.detail
    })
    setTimeout(() => {
      this.setData({
        endTime: this.getEndTime(this.data.startTime)
      })
      setTimeout(() => {
        this.setData({
          totalTime: this.getHoursAndMinutes(
            this.data.startTime,
            this.data.endTime
          )
        })
      }, 100)
    }, 100)
  },
  async handleSubmit() {
    this.resetIdleTimer()
    if (!this.data.startTime) return  // 没有可用时段，禁止提交
    const { startTimestamp, endTimestamp, totalTime, chooseDate } = this.data
    let start = new Date(startTimestamp)
    console.log(start.toLocaleString(), 'start')
    let end = new Date(endTimestamp)
    let year = new Date(startTimestamp).getFullYear()

    let timeInterval = [
      {
        year,
        month: start.getMonth() + 1,
        date: start.getDate(),
        hour: start.getHours(),
        minute: start.getMinutes(),
        timestamp: startTimestamp
      },
      {
        year: end.getFullYear(),
        month: end.getMonth() + 1,
        date: end.getDate(),
        hour: end.getHours(),
        minute: end.getMinutes(),
        timestamp: endTimestamp
      }
    ]
    for (let i of timeInterval)
      i.time = `${i.year}/${i.month}/${i.date} ${i.hour}:${String(
        i.minute
      ).padStart(2, '0')}`
    let res = null
    // 这样做有不合理
    // if (this.data.currentQuery.orderId) res = await orderRenew({
    //   timeInterval,
    //   roomId: this.data.currentQuery.id,
    //   orderId: this.data.currentQuery.orderId,
    // })
    // else
    res = await orderCreate({
      timeInterval,
      roomId: this.data.currentQuery.id
    })

    if (!res) {
      setTimeout(() => { 
        wx.redirectTo({
          url: `/pages/room/detail/index?id=${this.data.currentQuery.id}`
        })
      }, 1500)
      return
    }

    // 调用微信支付 (如果后端返回了支付参数)
  if (res.data && res.data.paymentParams) {
  wx.showLoading({ title: '准备支付...' })
  try {
  const payRes = await wechatpay(res.data.paymentParams)
  if (!payRes) {
  wx.showToast({ title: '支付未完成', icon: 'none' })
  setTimeout(() => {
  wx.redirectTo({ url: '/pages/order/list/index' })
  }, 1500)
  return
  }
  // 支付成功后主动查询后端确认支付状态
  wx.showLoading({ title: '确认支付结果...' })
  try {
  await orderCheckPayStatus({ orderId: res.data.result.id || res.data.result._id })
  } catch (e) {
  console.error('查询支付状态失败:', e)
  }
  wx.hideLoading()
  wx.showToast({ title: '支付成功', icon: 'success' })
  } catch (err) {
  wx.showToast({ title: '支付异常', icon: 'none' })
  setTimeout(() => {
  wx.redirectTo({ url: '/pages/order/list/index' })
  }, 1500)
  return
  } finally {
  wx.hideLoading()
  }
  } else {
  wx.showToast({
  title: `预订成功`,
  icon: 'success',
  duration: 2000
  })
  }

    this.show()
    setTimeout(() => {
      wx.redirectTo({
        url: '/pages/order/list/index'
      })
    }, 1500)
  },
  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  }
})
