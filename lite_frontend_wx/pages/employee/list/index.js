import { employeeList, employeeOwnerList, employeeDelete, employeeUpdateAdded } from '../../../api/employee'
import { getRoleList } from '../../../api/role'
import { hasPermission } from '../../../utils/permissions'
import { shopDetail } from '../../../api/shop'

Page({

  data: {
    jumpStructure: [
      {
        name: '新增',
        image: '../../assests/images/加.png',
        // goWhere: '/pages/employee/addOrEdit/index',
        action: 'goToAddEmployee',
      },
      {
        name: '添加已有员工',
        image: '../../assests/images/添加员工.png',
        action: 'showExistingEmployees',
      },
      {
        name: '我的',
        image: '../../assests/images/我的.png',
        goWhere: '/pages/personalCenter/index/index'
      },
    ],
    currentData: [],
    filteredData: [],
    currentQuery: {},
    isEndFlag: false,
    isLoading: false,
    isRefreshing: false,
    page: 0,
    infoData: {},
    searchKeyword: '',
    navHeight: 0,

    // 已有员工弹窗相关数据
    showExistingModal: false,
    existingEmployees: [],
    selectedEmployeeId: '',
    selectedEmployee: null,
    existingPage: 0,
    existingIsEndFlag: false,
    existingIsLoading: false,

    // 身份选择相关数据
    showIdentityModal: false,
    selectedIdentity: '',
    identityOptions: [],
    
    // 权限标志
    authFlags: {
      canCreate: true,
      canEdit: true,
      canDelete: true
    },
    title: '员工管理'
  },

  async onLoad(options) {
    let infoData = JSON.parse(wx.getStorageSync('infoData') || "{}")
    this.setData({
      currentQuery: options,
      infoData,
      title: options.shopId ? '店员管理' : '员工管理'
    })
    
    // 计算权限
    await this.computeAuthFlags(options.shopId);
  },

  async computeAuthFlags(shopId) {
    let authFlags = {
      canCreate: true,
      canEdit: true,
      canDelete: true
    };

    if (shopId) {
      // 尝试获取店铺详情，以便正确进行权限校验
      try {
        const res = await shopDetail({ id: shopId });
        const shop = res?.data?.content;
        if (shop) {
          authFlags = {
            // 店铺级别使用 assign/remove/update 权限
            canCreate: hasPermission('employee:assign', shop),
            canEdit: hasPermission('employee:update', shop),
            canDelete: hasPermission('employee:remove', shop),
          };
        }
      } catch (err) {
        console.error('获取店铺详情失败', err);
      }
    } else {
      // 全局级别使用 create/delete/update 权限
      authFlags = {
        canCreate: hasPermission('employee:create'),
        canEdit: hasPermission('employee:update'),
        canDelete: hasPermission('employee:delete'),
      };
    }

    this.setData({ authFlags });

    // 根据权限重新过滤 jumpStructure
    let arr = [...this.data.jumpStructure];
    if (!authFlags.canCreate) {
      arr = arr.filter(item => item.action !== 'goToAddEmployee' && item.action !== 'showExistingEmployees');
    } else {
      if (!shopId) {
        arr = arr.filter(item => item.action !== 'showExistingEmployees');
      } else {
        arr = arr.filter(item => item.action !== 'goToAddEmployee');
      }
    }
    
    this.setData({ jumpStructure: arr });
  },

  onShow() {
    this.setData({
      page: 0,
      currentData: [],
      filteredData: [],
      searchKeyword: '',
      isEndFlag: false,
      isLoading: false,
      isRefreshing: false
    })
    this.show()
  },

  async show() {
    // 如果已经到底了，不再加载
    if (this.data.isEndFlag) {
      console.log('已经到底，不再加载')
      return
    }

    // 如果正在加载中，避免重复请求
    if (this.data.isLoading) {
      console.log('正在加载中，避免重复请求')
      return
    }
    this.setData({ isLoading: true })

    let req = {
      page: this.data.page,
      size: 10,
      shopId: this.data.currentQuery.shopId || '',
      ownerId: this.data.infoData.ownerId || this.data.infoData.userId
    }

    if (!this.data.isRefreshing) {
      wx.showLoading({ title: '加载中', mask: true })
    }

    try {
      let res = null
      if (this.data.currentQuery.shopId) res = await employeeList(req)
      else res = await employeeOwnerList(req)
      if (!res || !res.data) {
        console.log('请求失败或无数据')
        this.setData({ isLoading: false })
        if (!this.data.isRefreshing) {
          wx.hideLoading()
        }
        return
      }

      if (!this.data.isRefreshing) {
        wx.hideLoading()
      }

      const newData = [...this.data.currentData, ...res.data.content]
      console.log('新加载数据:', res.data.content.length, '总数据:', newData.length)

      this.setData({
        page: this.data.page + 1,
        currentData: newData,
        isLoading: false,
        filteredData: this.data.searchKeyword ?
          newData.filter(item => {
            return item.name.toLowerCase().includes(this.data.searchKeyword.toLowerCase()) ||
              item.phone.toLowerCase().includes(this.data.searchKeyword.toLowerCase())
          }) : newData
      })

      // 如果返回的数据少于请求的数量，说明已经到底了
      if (!res.data.content.length || res.data.content.length < 10) {
        console.log('已经到底了')
        this.setData({
          isEndFlag: true
        })
      }
    } catch (error) {
      console.error('加载数据出错:', error)
      this.setData({ isLoading: false })
      if (!this.data.isRefreshing) {
        wx.hideLoading()
      }
      wx.showToast({
        title: '加载失败',
        icon: 'none'
      })
    }
  },

  // 下拉刷新
  async onRefresh() {
    this.setData({
      isRefreshing: true,
      page: 0,
      currentData: [],
      filteredData: [],
      isEndFlag: false
    })

    await this.show()
    this.setData({
      isRefreshing: false
    })
  },

  // 跳转到添加员工页面
  goToAddEmployee() {
    wx.navigateTo({
      url: `/pages/employee/addOrEdit/index?shopId=${this.data.currentQuery.shopId || ''}`
    })
  },

  // 搜索输入处理
  onSearchInput(e) {
    const keyword = e.detail.value.trim()
    this.setData({
      searchKeyword: keyword
    })

    if (keyword === '') {
      // 如果搜索关键词为空，显示所有数据
      this.setData({
        filteredData: this.data.currentData
      })
    } else {
      // 根据关键词过滤数据
      const filtered = this.data.currentData.filter(item => {
        return item.name.toLowerCase().includes(keyword.toLowerCase()) ||
          item.phone.toLowerCase().includes(keyword.toLowerCase())
      })
      this.setData({
        filteredData: filtered
      })
    }
  },

  // 显示已有员工弹窗
  async showExistingEmployees() {
    if (!this.data.currentQuery.shopId) {
      wx.showToast({
        title: '请先选择店铺',
        icon: 'none'
      })
      return
    }

    this.setData({
      showExistingModal: true,
      existingEmployees: [],
      selectedEmployeeId: '',
      selectedEmployee: null,
      existingPage: 0,
      existingIsEndFlag: false,
      existingIsLoading: false
    })

    await this.loadExistingEmployees()
  },

  // 加载已有员工列表
  async loadExistingEmployees() {
    if (this.data.existingIsEndFlag || this.data.existingIsLoading) {
      return
    }

    this.setData({ existingIsLoading: true })

    try {
      const req = {
        page: this.data.existingPage,
        size: 100, // 调大单页加载量，实现“全部加载”
        ownerId: this.data.infoData?.ownerId || this.data.infoData.userId
      }

      const res = await employeeOwnerList(req)

      if (res && res.data && res.data.content) {
        let arr = []
        arr = this.data.currentData.map(val => val.id)
        const availableEmployees = res.data.content.filter(employee => {
          if (!arr.includes(employee.id)) return true
        })

        const newData = [...this.data.existingEmployees, ...availableEmployees]

        this.setData({
          existingEmployees: newData,
          existingPage: this.data.existingPage + 1,
          existingIsLoading: false
        })

        if (!res.data.content.length || res.data.content.length < 100) {
          this.setData({ existingIsEndFlag: true })
        }
      }
    } catch (error) {
      console.error('加载已有员工失败:', error)
      this.setData({ existingIsLoading: false })
      wx.showToast({
        title: '加载失败',
        icon: 'none'
      })
    }
  },

  // 选择员工
  onSelectEmployee(e) {
    const { employee } = e.currentTarget.dataset
    this.setData({
      selectedEmployeeId: employee.id,
      selectedEmployee: employee
    })
  },

  // 显示身份选择弹窗
  async showIdentitySelector() {
    if (!this.data.selectedEmployee) {
      wx.showToast({
        title: '请选择员工',
        icon: 'none'
      })
      return
    }

    await this.loadRoles()

    this.setData({
      showIdentityModal: true
    })
  },

  // 加载角色列表
  async loadRoles() {
    try {
      const res = await getRoleList({ 
        ownerId: this.data.infoData?.ownerId || this.data.infoData.userId || ''
      })
      if (res && res.data && res.data.content) {
        const roles = res.data.content.map(role => ({
          value: role.id,
          name: role.name,
          color: role.color || '#0A84FF',
          char: (role.name || '员')[0], // 提取第一个字作为图标内容
          icon: '👤'
        }))
        this.setData({
          identityOptions: roles
        })
      }
    } catch (error) {
      console.error('加载角色失败:', error)
    }
  },

  // 选择身份
  selectIdentity(e) {
    const { value } = e.currentTarget.dataset
    this.setData({
      selectedIdentity: value
    })
  },

  // 关闭身份选择弹窗
  closeIdentityModal() {
    this.setData({
      showIdentityModal: false,
      selectedIdentity: ''
    })
  },
  // 确认添加员工到店铺
  async confirmAddEmployee() {
    if (!this.data.selectedEmployee) {
      wx.showToast({
        title: '请选择员工',
        icon: 'none'
      })
      return
    }

    if (!this.data.selectedIdentity) {
      // 显示身份选择弹窗
      this.showIdentitySelector()
      return
    }

    wx.showLoading({ title: '添加中...', mask: true })

    try {
      const selectedRole = this.data.identityOptions.find(r => r.value === this.data.selectedIdentity)
      const req = {
        employeeId: this.data.selectedEmployee.id,
        userId: this.data.selectedEmployee.userId,
        shopId: this.data.currentQuery.shopId,
        identity: selectedRole ? selectedRole.name : '',
        roleId: this.data.selectedIdentity
      }

      const res = await employeeUpdateAdded(req)
      wx.hideLoading()

      if (res && res.msg) {
        wx.showToast({
          title: res.msg.includes('成功') ? '添加成功' : res.msg,
          icon: res.msg.includes('成功') ? 'success' : 'none'
        })

        if (res.msg.includes('成功')) {
          this.setData({
            showExistingModal: false,
            showIdentityModal: false,
            selectedIdentity: ''
          })
          // 刷新当前员工列表
          this.onRefresh()
        }
      }
    } catch (error) {
      wx.hideLoading()
      console.error('添加员工失败:', error)
      wx.showToast({
        title: '添加失败',
        icon: 'none'
      })
    }
  },

  // 确认身份选择
  confirmIdentitySelection() {
    if (!this.data.selectedIdentity) {
      wx.showToast({
        title: '请选择身份',
        icon: 'none'
      })
      return
    }

    this.setData({
      showIdentityModal: false
    })

    // 直接调用添加员工方法
    this.confirmAddEmployee()
  },

  // 关闭弹窗
  closeExistingModal() {
    this.setData({
      showExistingModal: false
    })
  },

  // 处理组件自定义事件
  handleComponentAction(e) {
    const { action, item, name } = e.detail

    switch (action) {
      case 'showExistingEmployees':
        this.showExistingEmployees()
        break
      case 'goToAddEmployee':
        wx.navigateTo({ url: `/pages/employee/addOrEdit/index?shopId=${this.data.currentQuery.shopId || ''}` })
        break
      default:
        console.log('未处理的action:', action)
        break
    }
  },

  async handleClick(e) {
    let { name, item, index, sonitem } = e.currentTarget.dataset
    let data = null, req = null, res = null, that = this, currentData = []
    switch (name) {
      case '编辑':
        wx.navigateTo({ url: `/pages/employee/addOrEdit/index?employeeId=${item.id}&shopId=${this.data.currentQuery.shopId || ''}` })
        break
      case '删除':
        let isShopView = !!this.data.currentQuery.shopId;
        let title = isShopView ? '确认移除' : '确认注销';
        let msg = isShopView 
          ? `确定要将员工 "${item.name}" 从本店移除吗？该操作不会删除其全局档案。` 
          : `警告：彻底注销员工 "${item.name}" 的全局档案将解除其与所有店铺的关联！此操作不可恢复。`;

        wx.showModal({
          title: title,
          content: msg,
          confirmText: isShopView ? '确认移除' : '确认注销',
          confirmColor: '#e74c3c',
          success: async (res) => {
            if (res.confirm) {
              wx.showLoading({ title: '删除中...', mask: true })
              try {
                const result = await employeeDelete({ id: item.id, shopId: this.data.currentQuery.shopId || '' })
                wx.hideLoading()

                if (!result) return wx.showToast({
                  title: result?.msg || '删除失败',
                  icon: 'none'
                })
                wx.showToast({
                  title: '删除成功',
                  icon: 'success'
                })

                console.log(this.data.currentData, item, '?')
                // 从数据列表中移除已删除的员工
                const newCurrentData = this.data.currentData.filter(employee => employee.id !== item.id)
                const newFilteredData = this.data.filteredData.filter(employee => employee.id !== item.id)
                this.setData({
                  currentData: newCurrentData,
                  filteredData: newFilteredData
                })
              } catch (error) {
                wx.hideLoading()
                wx.showToast({
                  title: '删除失败，请重试',
                  icon: 'none'
                })
                console.error('删除员工出错:', error)
              }
            }
          }
        })
        break
      case 'showExistingEmployees':
        this.showExistingEmployees()
        break
      case 'item':
        // wx.navigateTo({ url: `/pages/employee/addOrEdit/index?id=${item.id}` })
        break
    }
  },
  onNavHeight(e) {
    this.setData({
      navHeight: e.detail.height
    })
  }
})