
import { uploadImage } from '../../../api/common'
import { shopInsert, shopUpdate, shopDetail } from '../../../api/shop'
import { employeeList } from '../../../api/employee'

Page({
  data: {
    formModel: {
      cleanerStartTime: '08:00', // 默认保洁上班时间
      cleanerEndTime: '18:00' // 默认保洁下班时间
    },
    minDate: new Date().toLocaleDateString().replace('/', '-'),
    maxDate: new Date('2030/12/31').toLocaleDateString().replace('/', '-'),
    infoData: {},
    currentQuery: {},
    navHeight: 0
  },
  onNavHeight(e) {
    this.setData({ navHeight: e.detail.height })
  },
  onLoad(options) {
    let infoData = JSON.parse(wx.getStorageSync('infoData') || "{}")
    this.setData({
      currentQuery: options,
      infoData,
    })
    if (this.data.currentQuery.id) this.firstShow()
  },

  async firstShow () {
    let res = await shopDetail(this.data.currentQuery)
    if (!res) return
    let itemList = ['营业中', '即将开业', '筹备中']
    let data = res?.data?.content || {}
    
    // 设置表单数据
    this.setData({
      formModel: {
        ...data,
        businessStatusName: itemList[data.businessStatus],
        location: {
          name: data.address,
          ...data.location
        }
      }
    })
  },
  bindinput (e) {
    const { name } = e.currentTarget.dataset
    this.setData({
      [`formModel.${name}`]: e.detail.value
    })
  },
  bindDateChange (e) {
    this.setData({ 'formModel.openingTime': e.detail.value })
  },
  bindCleanerStartTimeChange (e) {
    const newStartTime = e.detail.value
    this.setData({ 'formModel.cleanerStartTime': newStartTime })
    
    // 如果已经选择了下班时间，检查是否需要重置
    if (this.data.formModel.cleanerEndTime) {
      const timeToMinutes = (timeStr) => {
        const [hours, minutes] = timeStr.split(':').map(Number)
        return hours * 60 + minutes
      }
      
      const startMinutes = timeToMinutes(newStartTime)
      const endMinutes = timeToMinutes(this.data.formModel.cleanerEndTime)
      
      // 如果下班时间早于或等于新的上班时间，清空下班时间
      if (endMinutes <= startMinutes) {
        this.setData({ 'formModel.cleanerEndTime': '' })
        wx.showToast({ 
          icon: 'none', 
          title: '下班时间已重置，请重新选择',
          duration: 2000
        })
      }
    }
  },
  bindCleanerEndTimeChange (e) {
    this.setData({ 'formModel.cleanerEndTime': e.detail.value })
  },
  
  async handleClick (e) {
    let { name, item, index, sonitem } = e.currentTarget.dataset
    let data = null, req = null, res = null, that = this, currentData = []
    switch (name) {
      case '查看身份证正面':
        if (this.data.formModel.frontImage) {
          wx.previewImage({
            current: this.data.formModel.frontImage,
            urls: [this.data.formModel.frontImage, this.data.formModel.backImage]
          });
        }
        break;
      case '查看身份证反面':
        if (this.data.formModel.backImage) {
          wx.previewImage({
            current: this.data.formModel.backImage,
            urls: [this.data.formModel.frontImage, this.data.formModel.backImage]
          });
        }
        break;
      case '选择背景图':
      case '选择身份证正面':
      case '选择身份证反面':
        data = await wx.chooseMedia({
          count: 1,
          mediaType: ['image'],
          sourceType: ['album', 'camera'],
          camera: 'back',
          sizeType: ['compressed', 'original']
        }).catch(() => false)
        if (!data) return
        if (data.tempFiles[0].size > 1024 * 1024 * 10) return wx.showToast({ title: '图片大小不能超过10MB', icon: 'none' })
        // req = await wx.compressImage({
        //   src: data.tempFiles[0].tempFilePath, // 图片路径
        //   quality: 80 // 压缩质量 0-100
        // })
        // console.log(req)

        wx.showLoading({ title: '加载中', mask: true, })
        res = await uploadImage(data.tempFiles[0].tempFilePath, {path: 'shop', ...data})
        wx.hideLoading()
        if (!res) return
        switch (name) {
          case '选择背景图':
            this.setData({
              'formModel.backgroundImage': res.url,
            })
            break
          case '选择身份证正面':
            this.setData({
              'formModel.frontImage': res.url,
            })
            break
          case '选择身份证反面':
            this.setData({
              'formModel.backImage': res.url,
            })
            break
        }
        wx.hideLoading()
        break
      case '删除背景图':
      case '删除身份证正面':
      case '删除身份证反面':
        switch (name) {
          case '删除背景图':
            this.setData({
              'formModel.backgroundImage': ''
            })
            break
          case '删除身份证正面':
            this.setData({
              'formModel.frontImage': ''
            })
            break
          case '删除身份证反面':
            this.setData({
              'formModel.backImage': ''
            })
            break
        }
        break
      case '选择位置':
        res = await wx.chooseLocation().catch(err => false)
        if (!res) return
        this.setData({
          'formModel.address': res.address,
          'formModel.location': {
            type: 'Point',
            // ...res,
            name: res.name,
            address: res.address,
            coordinates: [res.longitude, res.latitude],
          }
        })
        break
      case '选择营业状态':
        // 0 营业中, 1 即将开业 , 2 筹备中
        let itemList = ['营业中', '即将开业', '筹备中']
        let action = await wx.showActionSheet({ itemList }).catch(() => false)
        this.data.formModel.businessStatus = action.tapIndex
        this.data.formModel.businessStatusName = itemList[action.tapIndex]
        this.setData({
          formModel: this.data.formModel
        })
        break
    }
  },
  async handleSubmit () {
    console.log(this.data.formModel, 'this.data.formModel')
    
    // 基础验证规则
    let corresponding = {
      shopName: '店铺名字不能为空',
      businessStatus: '营业状态不能为空',
      location: '位置不能为空',
      openingTime: {
        target: 'businessStatus',
        value: '1,2',
        text: '预计开业时间不能为空'
      },
      address: '附近地址不能为空',
      detailedLocation: '详细地址不能为空',
      describe: '描述不能为空',
      backgroundImage: '背景图不能为空'
    }

    // 验证保洁时间：下班时间不能早于上班时间
    if (this.data.formModel.cleanerStartTime && this.data.formModel.cleanerEndTime) {
      const timeToMinutes = (timeStr) => {
        const [hours, minutes] = timeStr.split(':').map(Number)
        return hours * 60 + minutes
      }
      
      const startMinutes = timeToMinutes(this.data.formModel.cleanerStartTime)
      const endMinutes = timeToMinutes(this.data.formModel.cleanerEndTime)
      
      if (endMinutes <= startMinutes) {
        return wx.showToast({ icon: 'none', title: '保洁下班时间不能早于或等于上班时间' })
      }
    }

    // 执行验证
    for (let i in corresponding) {
      if (this.data.formModel[i] === undefined || this.data.formModel[i] === '') {
        if (typeof(corresponding[i]) == 'string') {
          return wx.showToast({ icon: 'none', title: corresponding[i] })
        } else if (corresponding[i].value.includes(String(this.data.formModel[corresponding[i].target]))) {
          return wx.showToast({ icon: 'none', title: corresponding[i].text })
        }
      }
    }

    // 准备提交数据
    let submitData = { ...this.data.formModel }

    wx.showLoading({ title: '正在提交...', mask: true, })
    let res = null
    try {
      if (this.data.currentQuery.id) {
        res = await shopUpdate(submitData)
      } else {
        res = await shopInsert(submitData)
      }

      wx.hideLoading()
      if (!res) return
      
      wx.showToast({ title: '保存成功', icon: 'success' })
      setTimeout(() => {
        wx.navigateBack()
      }, 1500)
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: '提交失败，请重试', icon: 'none' })
    }
  },
  handleCancel () {
    wx.navigateBack()
  }
})