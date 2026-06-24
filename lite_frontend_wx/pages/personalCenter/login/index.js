import { userSendSms, userLoginByPhone } from '../../../api/personalCenter'
Page({
  data: {
    url: '/pages/map/index',
    currentQuery: {},
    formModel: {
      phone: '',
      captcha: ''
    },
    countdown: 0,
    timer: null,
    navHeight: 0,
    isAgreed: false
  },
  onNavHeight(e) {
    this.setData({ navHeight: e.detail.height })
  },
  onShareAppMessage: function () {
    return {
      title: '登录',
      path: `pages/personalCenter/login/index`
    }
  },
  onLoad(options) {
    this.setData({ currentQuery: options })
    let token = wx.getStorageSync('token')
    let infoData = wx.getStorageSync('infoData')
    // 只有当具备有效 Token 且具备用户信息时，才视为已登录并跳转
    if (token && infoData) {
      try {
        const parsed = JSON.parse(infoData)
        if (parsed.userId) {
          return wx.redirectTo({ url: this.data.url })
        }
      } catch (e) {
        console.error('解析infoData失败', e)
      }
    }
  },
  onUnload() {
    if (this.data.timer) clearInterval(this.data.timer)
  },
  bindinput(e) {
    const field = e.target.id
    this.setData({
      [`formModel.${field}`]: e.detail.value
    })
  },
  
  // 发送验证码逻辑
  async sendSmsCode() {
    if (this.data.countdown > 0) return
    const phone = this.data.formModel.phone
    if (!phone) return wx.showToast({ icon: 'none', title: '请输入手机号' })
    if (!/^1[3-9]\d{9}$/.test(phone)) return wx.showToast({ icon: 'none', title: '手机号格式错误' })

    wx.showLoading({ title: '发送中...' })
    try {
      await userSendSms({ phone, type: 'login' })
      wx.hideLoading()
      wx.showToast({ title: '验证码已发送', icon: 'success' })
      
      this.setData({ countdown: 60 })
      this.data.timer = setInterval(() => {
        if (this.data.countdown <= 1) {
          clearInterval(this.data.timer)
          this.setData({ countdown: 0 })
        } else {
          this.setData({ countdown: this.data.countdown - 1 })
        }
      }, 1000)
    } catch (error) {
      wx.hideLoading()
      wx.showToast({ icon: 'none', title: '发送失败，请重试' })
    }
  },

  async submit() {
    if (!this.data.isAgreed) {
      return wx.showToast({
        icon: 'none',
        title: '请先阅读并勾选协议',
      })
    }
    const { phone, captcha } = this.data.formModel
    if (!phone) return wx.showToast({ icon: 'none', title: '手机号不能为空' })
    if (!captcha) return wx.showToast({ icon: 'none', title: '验证码不能为空' })

    wx.showLoading({ title: '登录中...' })
    try {
      // 获取微信 code 用于同步 OpenID
      const { code: jsCode } = await new Promise((resolve, reject) => {
        wx.login({ success: resolve, fail: reject })
      })
      const appId = wx.getAccountInfoSync().miniProgram.appId;

      let obj = {
        phone,
        captcha,
        source: 'wx',
        jsCode,
        appId
      }
      let res = await userLoginByPhone(obj)
      wx.hideLoading()
      
      if (!res || !res.data) return wx.showToast({ icon: 'none', title: '登录失败' })
      
      wx.setStorageSync('token', res.data.token)
      wx.setStorageSync('infoData', JSON.stringify(res.data))
      wx.showToast({ icon: 'success', title: '登录成功' })
      
      setTimeout(() => {
        if (this.data.currentQuery.isBack) wx.navigateBack()
        else wx.redirectTo({ url: this.data.url })
      }, 500)
    } catch(err) {
      wx.hideLoading()
      wx.showToast({ icon: 'none', title: '登录失败' })
    }
  },
  
  // 条款跳转
  goToAgreement() {
    wx.navigateTo({
      url: '/pages/personalCenter/agreement/user-agreement'
    })
  },
  goToPrivacy() {
    wx.navigateTo({
      url: '/pages/personalCenter/agreement/privacy-policy'
    })
  },
  
  // 切换勾选
  toggleAgree() {
    this.setData({
      isAgreed: !this.data.isAgreed
    })
  }
})
