Page({
  data: {
    navHeight: 0
  },
  onNavHeight(e) {
    this.setData({ navHeight: e.detail.height })
  },
  goBack() {
    wx.navigateBack()
  }
})
