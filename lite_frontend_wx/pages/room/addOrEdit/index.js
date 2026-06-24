
import { uploadImage } from '../../../api/common'
import { roomInsert, roomUpdate, roomDetail } from '../../../api/room'
Page({
  data: {
    formModel: {
      deviceInfo: [],
      discountRate: 1
    },
    minDate: new Date().toLocaleDateString().replace('/', '-'),
    maxDate: new Date('2030/12/31').toLocaleDateString().replace('/', '-'),
    infoData: {},
    currentQuery: {},
    discountPercent: 100,
    navHeight: 0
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
    let res = await roomDetail(this.data.currentQuery)
    if (!res) return
    let data = res?.data?.content || {}
    this.setData({
      formModel: {
        ...data,
      },
      discountPercent: Math.round(data.discountRate * 100)
    })
  },
  onChange(e) {
    this.data.formModel['discountRate'] = e.detail
    this.setData({
      'formModel': this.data.formModel,
      discountPercent: Math.round(e.detail * 100)
    })
  },
  bindinput (e) {
    this.data.formModel[e.target.id] = e.detail.value
    this.setData({
      'formModel': this.data.formModel
    })
  },
  bindinput1 (e) {
    this.data.formModel.deviceInfo[e.target.dataset.index][e.target.id] = e.detail.value
    this.setData({
      'formModel': this.data.formModel
    })
  },
  bindDateChange (e) {
    this.setData({ 'formModel.openingTime': e.detail.value })
  },
  async afterRead(event) {
    const { file } = event.detail
    // 当设置 mutiple 为 true 时, file 为数组格式，否则为对象格式
    wx.showLoading({ title: '加载中', mask: true, })
    let res = await uploadImage(file.tempFilePath, file)
    wx.hideLoading()
    if (!res) return
    let arr = this.data.formModel.images || []
    arr.push(res)
    this.setData({
      'formModel.images': arr
    })
  },
  handleDeleteImage (e) {

    this.data.formModel.images.splice(e.detail.index, 1)
    this.setData({
      'formModel.images': this.data.formModel.images
    })
  },
  deleteDevice(e) {
    const index = e.currentTarget.dataset.index;
    if (this.data.formModel.deviceInfo.length <= 1) {
      wx.showToast({
        title: '至少保留一个设备',
        icon: 'none'
      });
      return;
    }
    
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这个设备吗？',
      success: (res) => {
        if (res.confirm) {
          this.data.formModel.deviceInfo.splice(index, 1);
          this.setData({
            'formModel.deviceInfo': this.data.formModel.deviceInfo
          });
          wx.showToast({
            title: '删除成功',
            icon: 'success'
          });
        }
      }
    });
  },
  async handleClick (e) {
    let { name, item, index, sonitem } = e.currentTarget.dataset
    let data = null, req = null, res = null, that = this, currentData = []
    switch (name) {
      case '设备编号':
        try {
          const res = await wx.scanCode()
          console.log('扫码结果：', res)
          this.setData({
            [`formModel.deviceInfo[${index}].modelNumber`]: res.result
          })
        } catch (err) {
          console.warn('扫码取消或失败:', err)
        }
        break
      case '添加设备':
        this.data.formModel.deviceInfo.push({
          modelNumber: '',
          info: '房间主控',
          password: 'v50chikfc'
        })
        this.setData({
          'formModel.deviceInfo': this.data.formModel.deviceInfo
        })
        break
    }
  },
  async handleSubmit () {
    let corresponding = {
      name: '房间名称不能为空',
      info: '房间信息不能为空',
      hourlyWage: '费用不能为空',
      images: '图片不能为空',
      deviceInfo: '设备信息至少填写一个'
    }
    
    // 基础验证
    for (let i in corresponding) {
      const value = this.data.formModel[i];
      if (value === undefined || value === null || (Array.isArray(value) && !value.length) || (typeof value === 'string' && !value.trim())) {
        return wx.showToast({ icon: 'none', title: corresponding[i] })
      }
    }

    // 设备内部验证
    const hasEmptyDevice = this.data.formModel.deviceInfo.some(d => !d.modelNumber || !d.info || !d.password);
    if (hasEmptyDevice) {
      return wx.showToast({ icon: 'none', title: '请完善所有设备的信息（包括MQTT密码）' });
    }

    wx.showLoading({ title: '提交中...', mask: true, })
    let res = null
    try {
      if (this.data.currentQuery.id) {
        res = await roomUpdate({
          ...this.data.formModel,
          id: this.data.currentQuery.id,
          shopId: this.data.currentQuery.shopId
        })
      } else {
        res = await roomInsert({
          ...this.data.formModel,
          shopId: this.data.currentQuery.shopId
        })
      }
      
      wx.hideLoading()
      if (!res) return
      
      wx.showToast({ title: '成功', icon: 'success' })
      setTimeout(() => {
        wx.navigateBack()
      }, 1000)
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: '操作失败', icon: 'none' })
    }
  },
  handleCancel () {
    wx.navigateBack()
  },
  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  }
})