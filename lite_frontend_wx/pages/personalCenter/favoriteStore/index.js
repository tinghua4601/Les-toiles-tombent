import { shopMyFavoriteList, shopFavorite } from "../../../api/shop";

Page({
  /**
   * 页面的初始数据
   */
  data: {
    infoData: {},
    page: 0,
    currentData: [],
    isEndFlag: false,
    isRefreshing: false,
    isLoading: false,
    activeFilter: 'all',
    searchKeyword: '',
    originalData: [], // 用于存储原始数据，便于搜索和筛选
    shareShopInfo: null, // 存储当前要分享的店铺信息
    navHeight: 0
  },

  onNavHeight(e) {
    this.setData({ navHeight: e.detail.height })
  },

  onShow() {
    this.resetData();
    this.firstShow();
    this.loadFavoriteStores();
  },

  resetData() {
    this.setData({
      page: 0,
      currentData: [],
      originalData: [],
      isEndFlag: false,
      isLoading: false,
      searchKeyword: '',
      activeFilter: 'all'
    });
  },

  firstShow() {
    let infoData = wx.getStorageSync("infoData") || "{}";
    this.setData({
      infoData: JSON.parse(infoData),
    });
  },

  async loadFavoriteStores() {
    if (this.data.isEndFlag || this.data.isLoading) return;

    // 设置加载状态为true
    this.setData({
      isLoading: true
    });

    let req = {
      page: this.data.page,
      size: 10,
    };

    wx.showLoading({ title: "加载中", mask: true });

    try {
      let res = await shopMyFavoriteList(req);
      if (!res) {
        this.setData({ isLoading: false });
        return;
      }

      const newData = [...this.data.currentData, ...res.data.content];
      const newOriginalData = [...this.data.originalData, ...res.data.content];

      this.setData({
        page: this.data.page + 1,
        currentData: newData,
        originalData: newOriginalData,
        isEndFlag: !res.data.content.length || res.data.content.length < 10,
        isRefreshing: false,
        isLoading: false  // 设置加载状态为false
      });

      this.applyFiltersAndSearch();
    } catch (error) {
      console.error('加载收藏店铺失败:', error);
      this.setData({ isLoading: false });  // 出错时也要重置加载状态
    } finally {
      wx.hideLoading();
    }
  },

  // 下拉刷新
  onRefresh() {
    this.resetData();
    this.loadFavoriteStores();
  },

  // 滚动到底部加载更多
  show() {
    
    if (this.data.isEndFlag) {
      console.log('已经到底，不再加载');
      return;
    }
    
    if (this.data.isLoading) {
      console.log('正在加载中，避免重复请求');
      return;
    }
    
    this.loadFavoriteStores();
  },

  // 搜索输入
  onSearchInput(e) {
    this.setData({
      searchKeyword: e.detail.value
    });

    this.applyFiltersAndSearch();
  },

  // 切换筛选条件
  changeFilter(e) {
    const filter = e.currentTarget.dataset.filter;

    this.setData({
      activeFilter: filter
    });

    this.applyFiltersAndSearch();
  },

  // 应用筛选和搜索
  applyFiltersAndSearch() {
    let filteredData = [...this.data.originalData];
    const keyword = this.data.searchKeyword.toLowerCase().trim();

    // 应用搜索
    if (keyword) {
      filteredData = filteredData.filter(item =>
        item.shopName.toLowerCase().includes(keyword) ||
        (item.address && item.address.toLowerCase().includes(keyword))
      );
    }

    // 应用筛选
    switch (this.data.activeFilter) {
      case 'nearby':
        filteredData.sort((a, b) => {
          const distanceA = a.distance || Infinity;
          const distanceB = b.distance || Infinity;
          return distanceA - distanceB;
        });
        break;
      case 'newest':
        // 假设有收藏时间字段，如果没有，可以按ID倒序排列
        filteredData.sort((a, b) => {
          const idA = a.shopId || a.id || 0;
          const idB = b.shopId || b.id || 0;
          return idB - idA;
        });
        break;
      default:
        // 默认排序，保持原顺序
        break;
    }

    this.setData({
      currentData: filteredData
    });
  },

  // 分享店铺
  shareShop(e) {
    const shop = e.currentTarget.dataset.shop;

    // 保存要分享的店铺信息
    this.setData({
      shareShopInfo: shop
    });

    // 显示自定义分享面板
    this.showSharePanel(shop);
  },

  // 显示自定义分享面板
  showSharePanel(shop) {
    wx.showActionSheet({
      itemList: ['分享给朋友', '分享到朋友圈', '查看店铺详情'],
      success: (res) => {
        switch (res.tapIndex) {
          case 0: // 分享给朋友
            // 微信会自动调用 onShareAppMessage
            wx.showShareMenu({
              withShareTicket: true,
              menus: ['shareAppMessage'],
              success: () => {
                wx.showToast({
                  title: '请点击右上角分享',
                  icon: 'none'
                });
              }
            });
            break;
          case 1: // 分享到朋友圈
            // 微信会自动调用 onShareTimeline
            wx.showShareMenu({
              withShareTicket: true,
              menus: ['shareTimeline'],
              success: () => {
                wx.showToast({
                  title: '请点击右上角分享到朋友圈',
                  icon: 'none'
                });
              }
            });
            break;
          case 2: // 查看店铺详情
            this.navigateToShopDetail(shop);
            break;
        }
      }
    });
  },

  // 跳转到店铺详情页
  navigateToShopDetail(shop) {
    wx.navigateTo({
      url: `/pages/shop/detail/index?id=${shop.shopId || shop.id}`
    });
  },

  // 分享给朋友（小程序消息卡片）
  onShareAppMessage: function () {
    const shop = this.data.shareShopInfo;

    if (!shop) {
      return {
        title: '我收藏的好店',
        path: '/pages/personalCenter/favoriteStore/index',
        imageUrl: '../../../assests/images/personalCenter/收藏店铺.png' // 修正图片路径
      };
    }

    return {
      title: `推荐好店：${shop.shopName}`,
      path: `/pages/shop/detail/index?id=${shop.shopId || shop.id}&from=share`,
      imageUrl: shop.backgroundImage || '../../../assests/images/personalCenter/收藏店铺.png',
      success: function () {
        wx.showToast({
          title: '分享成功',
          icon: 'success'
        });
      },
      fail: function () {
        wx.showToast({
          title: '分享失败',
          icon: 'none'
        });
      }
    };
  },

  // 分享到朋友圈
  onShareTimeline: function () {
    const shop = this.data.shareShopInfo;

    if (!shop) {
      return {
        title: '我收藏的好店',
        query: '',
        imageUrl: '../../../assests/images/personalCenter/收藏店铺.png' // 修正图片路径
      };
    }

    return {
      title: `推荐好店：${shop.shopName}${shop.address ? '，地址：' + shop.address : ''}`,
      query: `id=${shop.shopId || shop.id}&from=timeline`,
      imageUrl: shop.backgroundImage || '../../../assests/images/personalCenter/收藏店铺.png'
    };
  },

  // 取消收藏
  unfavoriteShop(e) {
    const shopId = e.currentTarget.dataset.id;

    wx.showModal({
      title: '取消收藏',
      content: '确定要取消收藏该店铺吗？',
      success: async (res) => {
        if (res.confirm) {
          wx.showLoading({ title: "处理中", mask: true });
          const result = await shopFavorite({ id: shopId });
          wx.hideLoading();
          this.resetData();
          this.loadFavoriteStores();
        }
      }
    });
  },

  // 跳转到发现页面
  goToDiscover() {
    wx.redirectTo({
      url: '/pages/map/index'
    });
  }
});