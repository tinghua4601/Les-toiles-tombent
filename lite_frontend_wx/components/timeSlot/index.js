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
      value: 60,
    },
    chooseDate: {
      type: Object,
      value: {},
      observer: function(newVal, oldVal) {
        let hoursList = this.getFuture24HoursTimestamps()
        this.setData({
          hoursList
        })
      }
    },
  },
  data: {
    hoursList: [],
    nowDate: new Date().getDate(),
  },
  methods: {
    getFuture24HoursTimestamps() {
      const timestamps = []
      let now = this.data.chooseDate
      let currentTime = new Date()
      if (now.date && now.date !== currentTime.getDate()) currentTime = new Date(`${now.year}/${now.month}/${now.date} 00:00:00`)
      // 设置为整点开始，例如如果现在是 8:25，就从 8:30 开始
      currentTime.setMinutes(Math.ceil(currentTime.getMinutes() / 30) * 30)
      currentTime.setSeconds(0, 0)
    
      // 生成未来 24 小时的时间戳
      for (let i = 0; i < 24; i++) {
        const timestamp = new Date(currentTime)
        timestamps.push([
          timestamp.getDate(),
          timestamp.getHours()
        ])
        // 增加 30 分钟
        currentTime.setMinutes(currentTime.getMinutes() + this.data.interval)
      }
      return timestamps
    },
  },
  lifetimes: {
    attached () {
      let hoursList = this.getFuture24HoursTimestamps()
      this.setData({
        hoursList
      })
    },
  },
  
})