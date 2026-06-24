Component({
  properties: {
    // 已经被选择的时间段，数组类型
    selectedTimeSlots: {
      type: Array,
      value: []
    },
    // 时间间隔，单位分钟
    interval: {
      type: Number,
      value: 60
    },
    chooseDate: {
      type: Object,
      value: {},
      observer: function (newVal, oldVal) {
        this.setData({
          nowDate: newVal.date
        })
      }
    },
    chooseTime: {
      type: String,
      value: ''
    },
    maxStep: {
      type: Number,
      value: 0
    },
    status: {
      type: Object,
      value: {}
    },
    // 保洁上班时间
    cleanerStartTime: {
      type: String,
      value: '08:00'
    },
    // 保洁下班时间
    cleanerEndTime: {
      type: String,
      value: '18:00'
    }
  },

  data: {
    popupShow: false,
    popupData: {},
    popupDataStatus: {},
    nowDate: new Date().getDate(),
    // 选中时间 距离最近的时间
    theClosestMinute: null
  },
  methods: {
    generateHalfHourSegments() {
      const nowDate = new Date()
      
      const segments = []
      const nowD = nowDate.getDate()
      const nowH = nowDate.getHours()
      const nowM = nowDate.getMinutes()
      for (let hour = 0; hour < 24; hour++) {
        for (let minute = 0; minute < 60; minute += 30) {
          if (nowD == this.data.chooseDate.date && nowH > hour) continue
          const timeString = `${String(hour).padStart(2, '0')}:${String(
            minute
          ).padStart(2, '0')}`
          segments.push(timeString)
        }
      }
      if (nowD == this.data.chooseDate.date && nowM > 30) segments.shift()
      if (nowD == this.data.chooseDate.date && nowM != 30 && nowM != 0) {
        segments[0] = `${String(nowH).padStart(2, '0')}:${String(nowM).padStart(
          2,
          '0'
        )}`
      }
      let obj = {}
      for (let i of segments) {
        obj[i] = this.selected(
          this.data.nowDate,
          this.data.selectedTimeSlots,
          i
        )
      }

      this.setData({
        popupDataStatus: obj
      })
      return segments
    },
    selected(nowDate, selectedTimeSlots, val) {
      let that = this
      const chooseDate = that.data.chooseDate
      // 将当前格子时间转为当天完整 timestamp
      function valToTimestamp(timeStr, date) {
        const [h, m] = timeStr.split(':').map(Number)
        return new Date(`${date.year}/${date.month}/${date.date} ${h}:${m}:00`).getTime()
      }
      function timeToMinutes(timeStr) {
        var arr = timeStr.split(':').map(function (v) { return parseInt(v) })
        return arr[0] * 60 + arr[1]
      }
      selectedTimeSlots = selectedTimeSlots.sort((a, b) => a[0].timestamp - b[0].timestamp)

      //  空闲0 已售1 预留保洁2 时间临近 3
      var status = 0
      var currentTs = valToTimestamp(val, chooseDate)
      var currentTime = timeToMinutes(val)

      // 获取当前真实时间（用于判断是否临近订单）
      const now = new Date()
      const realCurrentTime = now.getHours() * 60 + now.getMinutes()
      const isToday = nowDate == now.getDate()

      selectedTimeSlots.map(function (slot) {
        var slotStart = slot[0].timestamp
        var slotEnd = slot[1].timestamp

        // 判断是否已售：当前格子的时间落在订单区间内（左闭右开，结束点本身可以选）
        if (slotStart <= currentTs && currentTs < slotEnd) {
          status = 1
        }

        // 判断是否需要保洁时间（订单结束后30分钟内，且保洁时段内）
        if (
          status == 0 &&
          currentTs >= slotEnd &&
          currentTs < slotEnd + 30 * 60 * 1000 &&
          timeToMinutes(that.data.cleanerStartTime) < currentTime &&
          timeToMinutes(that.data.cleanerEndTime) > currentTime
        ) status = 2

        // 判断是否时间临近（距离订单开始不足30分钟）
        if (
          isToday &&
          status == 0 &&
          currentTs < slotStart &&
          (slotStart - now.getTime()) < 30 * 60 * 1000
        ) status = 3
      })

      return status
    },
    init(item) {
      let arr = this.data.selectedTimeSlots.flat().sort((a, b) => {
        let aa = new Date(
          `${a.year}/${a.month}/${a.date} ${a.hour}:${a.minute}:00`
        ).getTime()
        let bb = new Date(
          `${b.year}/${b.month}/${b.date} ${b.hour}:${b.minute}:00`
        ).getTime()
        return aa - bb
      })
      const now = new Date()
      const year = now.getFullYear()
      for (let i of arr) {
        let timestamps = new Date(
          `${i.year}/${i.month}/${i.date} ${i.hour}:${i.minute}:00`
        ).getTime()
        let chooseTimestamps = new Date(
          `${year}/${this.data.chooseDate.month}/${this.data.chooseDate.date} ${item}:00`
        ).getTime()
        if (timestamps > chooseTimestamps) {
          this.setData({
            theClosestMinute: (timestamps - chooseTimestamps) / (1000 * 60),
            maxStep: (timestamps - chooseTimestamps) / (1000 * 60) / 30
          })
          break
        } else {
          this.setData({
            theClosestMinute: null,
            maxStep: 47
          })
        }
      }
    },
    async handleClick(e) {
      let { name, item, index, sonitem, status } = e.currentTarget.dataset
      let data = null,
        req = null,
        res = null,
        that = this,
        currentData = []
      switch (name) {
        case 'openTimePopup':
          this.setData({
            popupShow: true,
            popupData: this.generateHalfHourSegments()
          })
          break
        case 'chooseTime':
          if (status !== 0 && status !== undefined) break  // 保洁/已售/临近 不可选
          this.init(item)
          this.setData({
            chooseTime: item,
            popupShow: false
          })
          break
      }
    },
    onClose() {
      this.setData({
        popupShow: false
      })
      setTimeout(() => {
        this.setData({
          popupData: []
        })
      }, 500)
    }
  },
  lifetimes: {
    async attached() {
    }
  }
})
