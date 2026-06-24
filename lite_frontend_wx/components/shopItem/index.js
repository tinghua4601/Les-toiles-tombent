Component({
  properties: {
    item: {
      type: Object,
      value: {},
    },
    noRedirect: {
      type: Boolean,
      value: false,
    },
    noRadius: {
      type: Boolean,
      value: false,
    },
  },
  data: {
  },
  methods: {
    handleClick(e) {
      let { name } = e.currentTarget.dataset
      let markerModal = this.data.item
      switch (name) {
        case '详情':
          if (this.data.noRedirect) return
          wx.navigateTo({
            url: `/pages/shop/detail/index?id=${markerModal.shopId || markerModal.id}`,
          })
          break
        case '导航':
          wx.openLocation({
            name: markerModal.name || '店铺',
            longitude: markerModal.location.coordinates[0],
            latitude: markerModal.location.coordinates[1],
            scale: 18,
            success(e) {
            },
            fail(err) {
            }
          })
          break
      }
    },
  },
  lifetimes: {
    attached() { },
  },

})