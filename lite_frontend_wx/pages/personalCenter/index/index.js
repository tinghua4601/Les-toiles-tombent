import { userUpdateData, statisticsInfo, userProfile } from '../../../api/personalCenter.js'
import { uploadImage } from '../../../api/common.js'
import { adminGetPublicSystemConfig } from '../../../api/admin.js'
Page({

  /**
   * 页面的初始数据
   */
  data: {
    infoData: {},
    image: 'https://gimg2.baidu.com/image_search/src=http%3A%2F%2Fsafe-img.xhscdn.com%2Fbw%2Feb491b00-2913-41d5-af37-b08cf6bb8926%3FimageView2%2F2%2Fw%2F1080%2Fformat%2Fjpg&refer=http%3A%2F%2Fsafe-img.xhscdn.com&app=2002&size=f9999,10000&q=a80&n=0&g=0n&fmt=auto?sec=1703234715&t=5b14d1690d9c9d8e2e134c1601b0cf8f',
    businessServices: [
      {
        image: '../../../assests/images/personalCenter/我的店铺.png',
        name: '成为商家',
        url: '/pages/personalCenter/becomeMerchant/index',
        desc: '申请成为商家，开启您的商业之旅',
        color: 'linear-gradient(135deg, #FF7E7E, #FF5C5C)',
        showCondition: ['consumer']
      },
      {
        image: '../../../assests/images/personalCenter/我的店铺.png',
        name: '我的店铺',
        url: '/pages/shop/list/index?active=0',
        showCondition: ['merchant']
      },
      {
        image: '../../../assests/images/personalCenter/我的员工.png',
        name: '员工管理',
        url: '/pages/employee/list/index?active=0',
        showCondition: ['merchant']
      },
      {
        image: '../../../assests/images/personalCenter/我的店铺.png',
        name: '员工工作台',
        url: '/pages/clean/list/index',
        desc: '管理您任职的店铺与业务',
        showCondition: ['cleaner', 'clean:submit', 'clean:viewAll', 'device:openDoor', 'shop:viewOrders', 'employee:assign']
      },
      {
        image: '../../../assests/images/personalCenter/我的员工.png',
        name: '角色管理',
        url: '/pages/role/list/index',
        showCondition: ['merchant']
      },
      {
        image: '../../../assests/images/personalCenter/我的订单.png',
        name: '高级管理',
        url: '/pages/admin/index/index',
        desc: '平台超级管理后台',
        color: 'linear-gradient(135deg, #10B981, #059669)',
        showCondition: ['admin']
      }
    ],
    supportServices: [
      {
        image: '../../../assests/images/personalCenter/打扫记录.png',
        name: '用户协议',
        url: '/pages/personalCenter/agreement/user-agreement',
        color: 'linear-gradient(135deg, #94A3B8, #64748B)'
      },
      {
        image: '../../../assests/images/personalCenter/打扫记录.png',
        name: '隐私政策',
        url: '/pages/personalCenter/agreement/privacy-policy',
        color: 'linear-gradient(135deg, #94A3B8, #64748B)'
      }
    ],
    filteredBusinessServices: [],
    filteredSupportServices: [],
    statisticsData: {},
    identityTags: [],
    navHeight: 0,
    sysConfig: {}
  },
  
  onLoad(options) {
    this.fetchSysConfig()
    this.show()
  },

  async show () {
    let infoData = wx.getStorageSync('infoData') || '{}'
    const parsedInfoData = JSON.parse(infoData)
    this.setData({
      infoData: parsedInfoData
    })
    
    // 异步获取最新状态以显示角标
    this.refreshUserStatus()
    
    let res = await statisticsInfo()
    this.setData({
      statisticsData: res.data
    })
    this.filterServiceItems(parsedInfoData)
  },
  
  async fetchSysConfig() {
    try {
      const res = await adminGetPublicSystemConfig()
      if (res && res.data) {
        this.setData({ sysConfig: res.data })
        // Update support services with dynamic phone info
        const support = [...this.data.supportServices]
        if (!support.find(s => s.name === '联系客服')) {
          support.push({
            image: '../../../assests/images/personalCenter/打扫记录.png', // Fallback icon
            name: '联系客服',
            action: 'callSupport',
            color: 'linear-gradient(135deg, #4F46E5, #3730A3)'
          })
          this.setData({ 
            supportServices: support,
            filteredSupportServices: support // Trigger filter refresh
          })
        }
      }
    } catch (e) {
      console.error('Fetch sysConfig failed:', e)
    }
  },

  // 根据用户身份过滤服务项目
  filterServiceItems(infoData) {
    let identities = ['consumer'] 
    let permissions = []

    // 1. 处理员工数据中的身份和权限
    if (infoData.employeeData && Array.isArray(infoData.employeeData)) {
      infoData.employeeData.forEach(emp => {
        if (emp.identity) identities.push(emp.identity)
        // 关键逻辑：如果有任职数据，即使没有任何权限，也要给一个虚拟权限让“员工工作台”显示出来
        identities.push('staff_any') 
        if (emp.permissions && Array.isArray(emp.permissions)) {
          permissions = permissions.concat(emp.permissions)
        }
      })
    }
    
    // 2. 处理用户自身的身份
    if (infoData.identity) {
      if (Array.isArray(infoData.identity)) {
        infoData.identity.forEach(id => identities.push(id))
      } else if (typeof infoData.identity === 'string') {
        identities.push(infoData.identity)
      }
    }
    
    // 剔除重复
    identities = [...new Set(identities)]
    permissions = [...new Set(permissions)]

    const filterFunc = (item) => {
      // 核心优化：如果用户已经是正式商家，则隐藏“成为商家”申请入口
      if (item.name === '成为商家' && identities.includes('merchant')) return false;

      // 如果任职店铺入口，增加兜底判断
      if (item.name === '员工工作台' && identities.includes('staff_any')) return true;

      if (!item.showCondition) return true
      
      // 检查身份匹配
      for (let id of identities) {
        if (item.showCondition.indexOf(id) > -1) return true
      }
      
      // 检查权限匹配
      for (let perm of permissions) {
        if (item.showCondition.indexOf(perm) > -1) return true
      }

      return false
    }

    const filteredBusiness = this.data.businessServices.filter(filterFunc)
    const filteredSupport = this.data.supportServices.filter(filterFunc)
    
    // 生成身份标识
    const identityTags = this.generateIdentityTags(infoData)
    
    this.setData({
      filteredBusinessServices: filteredBusiness,
      filteredSupportServices: filteredSupport,
      identityTags: identityTags
    })
  },

  // 生成身份标识
  generateIdentityTags(infoData) {
    const identity = infoData.identity
    const tags = []
    const identityMap = {
      'consumer': { name: '个人', class: 'tag-personal' },
      'merchant': { name: '商家', class: 'tag-merchant' },
      'cleaner': { name: '员工', class: 'tag-employee' },
      'staff': { name: '员工', class: 'tag-employee' },
      'admin': { name: '超管', class: 'tag-admin' }
    }

    // 处理基础身份 (merchant, admin, consumer)
    if (Array.isArray(identity)) {
      identity.forEach(id => {
        if (id.includes(':')) return 
        const trimmedId = id.trim()
        if (identityMap[trimmedId]) {
          tags.push({ ...identityMap[trimmedId] })
        }
      })
    }

    // 处理店铺特定身份 (从 employeeData 中读取)
    if (infoData.employeeData && Array.isArray(infoData.employeeData)) {
      infoData.employeeData.forEach(emp => {
        const roleName = emp.roleName || (identityMap[emp.identity] ? identityMap[emp.identity].name : '员工')
        const roleColor = emp.roleColor || (identityMap[emp.identity] ? '#0A84FF' : '#999')
        const shopName = emp.shopName || '未知店铺'
        
        tags.push({
          name: `${roleName} (${shopName})`,
          style: `background: ${roleColor}20; color: ${roleColor}; border: 1px solid ${roleColor}40;`,
          class: 'tag-dynamic'
        })
      })
    }
    
    if (tags.length === 0) {
      tags.push(identityMap['consumer'])
    }
    
    return tags
  },

  async onChooseAvatar (e) {
    const { avatarUrl } = e.detail
    wx.showLoading({ title: '加载中', mask: true, })
    let res = await uploadImage(avatarUrl)
    let uRes = await userUpdateData({ avatarUrl: res.url })
    if (!uRes) return
    this.setData({ 'infoData.avatarUrl': res.url })
    wx.setStorageSync('infoData', JSON.stringify(this.data.infoData))
    wx.showToast({ title: '修改成功', icon: 'none' })
  },

  async refreshUserStatus() {
    try {
      const res = await userProfile()
      if (res && res.data) {
        const user = res.data
        // 更新本地存储
        wx.setStorageSync('infoData', JSON.stringify({ ...this.data.infoData, ...user }))
        
        // 更新服务项目中的状态角标
        const services = this.data.filteredBusinessServices.map(item => {
          if (item.name === '成为商家') {
            const statusMap = {
              'pending': '审核中',
              'rejected': '未通过',
              'approved': '已开通'
            }
            return {
              ...item,
              statusText: statusMap[user.applyStatus] || ''
            }
          }
          return item
        })
        
        this.setData({
          infoData: user,
          filteredBusinessServices: services
        })
        
        // 核心优化：同步刷新功能模块过滤和身份标识显示
        this.filterServiceItems(user)
      }
    } catch (e) {
      console.error('刷新状态失败:', e)
    }
  },

  async handleClick (e) {
    let { name, item, index, sonitem } = e.currentTarget.dataset
    let data = null, req = null, res = null, that = this, currentData = []
    switch (name) {
      case '登录':
        if (!this.data.infoData || !this.data.infoData.userId) {
          wx.navigateTo({
            url: '/pages/personalCenter/login/index',
          })
        }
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
        case '收藏店铺':
          wx.navigateTo({ url: '/pages/personalCenter/favoriteStore/index' })
          break
          case '我的订单':
          wx.navigateTo({ url: '/pages/order/list/index' })
          break
        case 'callSupport':
          const phone = this.data.sysConfig.servicePhone
          if (phone) {
            wx.makePhoneCall({ phoneNumber: phone })
          } else {
            wx.showToast({ title: '暂未配置客服电话', icon: 'none' })
          }
          break
    }

  },
  getPhoneNumber (e) {
    console.log(e.detail.code)  // 动态令牌
    console.log(e.detail.errMsg) // 回调信息（成功失败都会返回）
    console.log(e.detail.errno)  // 错误码（失败时返回）
  },
  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  },
  copyToClipboard(e) {
    const text = e.currentTarget.dataset.text;
    if (!text || text === '未设置') return;
    wx.setClipboardData({
      data: String(text),
      success: () => {
        wx.showToast({
          title: '复制成功',
          icon: 'success'
        });
      }
    });
  }
})