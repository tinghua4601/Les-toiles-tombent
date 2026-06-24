Component({
  properties: {
    id: String,
    structure: {
      type: Array,
      value: [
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
          name: '我的',
          image: '../../assests/images/我的.png',
          goWhere: '/pages/personalCenter/index/index'
        },
      ],
    },
  },
  data: {
    controlBox: {
      flag: false
    },
  },
  lifetimes: {
    attached () {
    },
    detached () {},
  },
  observers: {},
  methods: {
    handleClick(e) {
      let that = this
      let { name, item } = e.currentTarget.dataset
      this.setData({
        'controlBox.flag': !this.data.controlBox.flag
      })

      if (name === '展开' || name === '收起') return

      // 如果有 action 属性，触发自定义事件给父组件处理
      if (item?.action) {
        this.triggerEvent('handleAction', {
          action: item.action,
          item: item,
          name: name
        })
        return
      }
      
      switch (name) {
        case '列表':
        case '我的':
        case '地图':
        case '新增':
        case '开门':
        case '添加已有员工':
          if (item.goWhere) {
            if (this.data.id) return wx.navigateTo({ url: `${item.goWhere}?shopId=${this.data.id}`})
            wx.navigateTo({ url: item.goWhere })
          }
          break
        case '搜索':
          wx.chooseLocation({
            success: function (res) {
              that.triggerEvent('handleSearch', res)
            }
          })
          break
      }
      
    },
    // 提供给父组件调用的折叠方法
    collapseMenu() {
      this.setData({
        'controlBox.flag': false
      })
    },
  },
  
})