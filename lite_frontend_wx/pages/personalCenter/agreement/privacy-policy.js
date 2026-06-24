Page({
  data: {
    navHeight: 0
  },
  onNavHeight(e) {
    this.setData({ navHeight: e.detail.height })
  },

  onLoad: function (options) {
    // 页面加载时的逻辑
  },

  onShow: function () {
    // 页面显示时的逻辑
  },

  // 返回按钮点击事件
  goBack: function () {
    wx.navigateBack({
      delta: 1
    })
  },

  // 分享功能
  onShareAppMessage: function () {
    return {
      title: '隐私政策 - 无人麻将娱乐平台',
      path: 'pages/personalCenter/agreement/privacy-policy'
    }
  }
})