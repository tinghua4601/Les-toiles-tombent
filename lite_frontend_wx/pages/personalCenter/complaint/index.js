import { submitComplaint } from '../../../api/complaint'
import { uploadImage } from '../../../api/common'

Page({
  data: {
    shopId: '',
    shopName: '',
    typeIndex: -1,
    types: [
      { label: '违法赌博/博彩', value: 'illegal_activity' },
      { label: '设施故障/损坏', value: 'facility_damage' },
      { label: '卫生环境恶劣', value: 'hygiene_issue' },
      { label: '服务态度恶劣', value: 'service_attitude' },
      { label: '其他描述', value: 'other' }
    ],
    content: '',
    fileList: [],
    canSubmit: false,
    navHeight: 0
  },

  onLoad(options) {
    if (options.shopId) {
      this.setData({
        shopId: options.shopId,
        shopName: options.shopName || '未知店铺'
      })
    }
  },

  onNavHeight(e) {
    this.setData({ navHeight: e.detail.height })
  },

  onTypeChange(e) {
    this.setData({
      typeIndex: e.detail.value
    })
    this.checkCanSubmit()
  },

  onContentInput(e) {
    this.setData({
      content: e.detail.value
    })
    this.checkCanSubmit()
  },

  checkCanSubmit() {
    const { typeIndex, content } = this.data
    this.setData({
      canSubmit: typeIndex !== -1 && content.trim().length >= 5
    })
  },

  async afterRead(event) {
    const { file } = event.detail
    const { fileList } = this.data
    
    wx.showLoading({ title: '上传中...' })
    
    try {
      const result = await uploadImage(file.url)
      this.setData({
        fileList: [...fileList, { ...file, url: result.url }]
      })
      wx.hideLoading()
    } catch (error) {
      wx.hideLoading()
      wx.showToast({ title: '上传失败', icon: 'none' })
      console.error('上传图片失败:', error)
    }
  },

  deleteImage(event) {
    const { index } = event.detail
    const { fileList } = this.data
    fileList.splice(index, 1)
    this.setData({ fileList })
  },

  async onSubmit() {
    if (!this.data.canSubmit) return

    const { shopId, types, typeIndex, content, fileList } = this.data

    try {
      wx.showLoading({ title: '提交中...', mask: true })
      
      const images = fileList.map(item => item.url)
      const submitData = {
        shopId,
        type: types[typeIndex].value,
        content,
        images
      }

      await submitComplaint(submitData)
      
      wx.hideLoading()
      wx.showModal({
        title: '提交成功',
        content: '感谢您的举报，我们将尽快核实并处理。',
        showCancel: false,
        success: () => {
          wx.navigateBack()
        }
      })
    } catch (error) {
      wx.hideLoading()
      wx.showToast({
        title: error.message || '提交失败',
        icon: 'none'
      })
    }
  }
})
