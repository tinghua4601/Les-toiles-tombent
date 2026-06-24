/**
 * 动态角色权限系统
 * 
 * 核心思路：
 * - admin: 全局通行
 * - merchant: 商家默认拥有角色管理、员工管理、店铺管理权限
 * - staff: 登录时通过中间件注入 staffData，can 方法直接内存匹配权限，性能最高
 */

// ===== 权限动作常量 =====
const ACTIONS = {
  // 店铺
  SHOP_CREATE:       'shop:create',
  SHOP_UPDATE:       'shop:update',
  SHOP_DELETE:       'shop:delete',
  SHOP_VIEW_ORDERS:  'shop:viewOrders',
  // 房间
  ROOM_CREATE:       'room:create',
  ROOM_UPDATE:       'room:update',
  ROOM_DELETE:       'room:delete',
  // 员工
  EMPLOYEE_CREATE:   'employee:create',   // 创建新员工（入人才池）
  EMPLOYEE_UPDATE:   'employee:update',   // 修改员工档案
  EMPLOYEE_DELETE:   'employee:delete',   // 彻底删除员工（出人才池）
  EMPLOYEE_ASSIGN:   'employee:assign',   // 分配员工到店铺
  EMPLOYEE_REMOVE:   'employee:remove',   // 从店铺移除员工
  EMPLOYEE_VIEW:     'employee:view',     // 查看员工列表
  // 角色
  ROLE_CREATE:       'role:create',
  ROLE_UPDATE:       'role:update',
  ROLE_DELETE:       'role:delete',
  // 设备
  DEVICE_OPEN_DOOR: 'device:openDoor',
  DEVICE_UPGRADE:   'device:upgrade',
  // 订单
  ORDER_REFUND: 'order:refund',
  // 保洁
  CLEAN_SUBMIT:      'clean:submit',
  CLEAN_VIEW_ALL:    'clean:viewAll',
}

// ===== 权限分组展示 =====
const PERMISSION_GROUPS = [
  {
    name: '订单管理',
    icon: '📊',
    desc: '查看和处理店铺订单',
    items: [
      { key: 'shop:viewOrders', label: '查看订单列表', desc: '查看店铺所有订单的详情和状态' },
      { key: 'order:refund', label: '退款操作', desc: '对已支付订单执行退款' },
    ]
  },
  {
    name: '设备操作',
    icon: '🔑',
    desc: '远程控制房间门锁和电源',
    items: [
      { key: 'device:openDoor', label: '开关门', desc: '远程开关房间门锁、控制电源' },
      { key: 'device:upgrade', label: '设备升级', desc: '执行设备固件升级操作' },
    ]
  },
  {
    name: '保洁管理',
    icon: '🧹',
    desc: '保洁任务与记录管理',
    items: [
      { key: 'clean:submit', label: '提交保洁记录', desc: '完成保洁后提交打扫记录' },
      { key: 'clean:viewAll', label: '查看保洁记录', desc: '查看全店所有保洁历史记录' },
    ]
  },
  {
    name: '房间管理',
    icon: '🚪',
    desc: '编辑房间信息（不含新建和删除）',
    items: [
      { key: 'room:update', label: '编辑房间信息', desc: '修改房间名称、价格、描述等' },
    ]
  },
  {
    name: '店员管理',
    icon: '👥',
    desc: '管理本店员工的分配和调动',
    items: [
      { key: 'employee:view', label: '查看员工', desc: '查看该店铺的员工列表' },
      { key: 'employee:assign', label: '分配员工到本店', desc: '将已有员工档案分配到当前店铺' },
      { key: 'employee:update', label: '修改员工岗位', desc: '调整员工在本店的角色和权限' },
      { key: 'employee:remove', label: '从本店移除员工', desc: '将员工从当前店铺移除' },
    ]
  },
]

/**
 * 核心鉴权函数 (优化版：优先使用预载入权限)
 * @param {Object} user - ctx.state.user
 * @param {String} action - ACTIONS
 * @param {String} shopId - 店铺ID
 * @param {Object} shop - 店铺文档
 */
const can = async (user, action, shopId = null, shop = null) => {
  if (!user || !user.identity) return false

  // 1. admin 全局通行
  const identities = Array.isArray(user.identity) ? user.identity : (user.identity || '').split(',')
  if (identities.includes('admin')) return true

  // 2. merchant 权限判断
  if (identities.includes('merchant')) {
    // 商家默认拥有全局资产管理权限
    const globalActions = [
      ACTIONS.ROLE_CREATE, ACTIONS.ROLE_UPDATE, ACTIONS.ROLE_DELETE,
      ACTIONS.EMPLOYEE_CREATE, ACTIONS.EMPLOYEE_DELETE, ACTIONS.SHOP_CREATE
    ]
    if (globalActions.includes(action)) return true

    // 如果指定了店铺，则需要验证该店是否属于该商家
    if (shopId) {
      if (shop && (shop.userId === user.id || shop.userId.toString() === user.id)) return true
      
      const ShopInfo = require('../models/ShopInfo')
      const targetShop = await ShopInfo.findById(shopId.toString())
      if (targetShop && (targetShop.userId === user.id || targetShop.userId.toString() === user.id)) return true
    } else {
      // 没指定店铺，商家在管理后台默认放行
      return true
    }
  }

  // 3. staff 权限判断 (使用内存中的 staffData)
  if (user.staffData) {
    if (shopId) {
      const sId = shopId.toString()
      const myAccess = user.staffData[sId]
      if (myAccess && myAccess.permissions && myAccess.permissions.includes(action)) return true
    } else {
      // 全局搜索：在任意一家店有权即可
      for (const sId in user.staffData) {
        if (user.staffData[sId].permissions && user.staffData[sId].permissions.includes(action)) return true
      }
    }
  }

  return false
}

const isAdmin = (user) => user && user.identity && user.identity.includes('admin')
const isMerchant = (user) => user && user.identity && user.identity.includes('merchant')

module.exports = {
  ACTIONS,
  PERMISSION_GROUPS,
  can,
  isAdmin,
  isMerchant,
}
