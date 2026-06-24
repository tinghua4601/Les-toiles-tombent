/**
 * 动态角色权限系统 (小程序前端版)
 * 
 * 核心逻辑：
 * 1. 商家（Shop Owner）默认拥有该店铺的所有权限。
 * 2. 员工（Staff）根据登录时注入的 employeeData.permissions 数组进行判断。
 * 3. 超级管理员（Admin）拥有所有权限。
 */

/**
 * 判断当前登录用户是否有权限执行某操作
 * @param {String} permission - 权限标识字符串 (例如 'shop:update', 'clean:submit')
 * @param {Object} shop - 当前选中的店铺对象
 * @returns {Boolean}
 */
export function hasPermission(permission, shop) {
  const infoData = wx.getStorageSync('infoData');
  if (!infoData) return false;
  
  const user = typeof infoData === 'string' ? JSON.parse(infoData) : infoData;
  if (!user || !user.identity) return false;

  const userId = user.id || user._id;

  // 1. 超级管理员 (Admin) 全局通行
  if (user.identity.includes('admin')) return true;

  // 2. 商家 (Merchant) 权限
  if (user.identity.includes('merchant')) {
    // 允许商家创建店铺、全局管理员工和角色
    if (permission === 'shop:create') return true;
    if (permission.startsWith('employee:')) return true;
    if (permission.startsWith('role:')) return true;
    
    // 如果是商家的店铺（根据创建者ID或归属ID判断，增加字符串转换防止类型不匹配）
    if (shop) {
      const shopOwnerId = (shop.userId || shop.creatorId || '').toString();
      const currentUserId = userId.toString();
      if (shopOwnerId === currentUserId) return true;
    } else {
      // 全局管理（如员工库列表），商家默认拥有员工和角色管理权限
      if (permission.startsWith('employee:') || permission.startsWith('role:')) return true;
    }
  }

  // 3. 员工 (Staff) 动态权限
  if (user.employeeData && user.employeeData.length > 0 && shop) {
    const shopId = shop.id || shop._id;
    // 找到该用户在当前店铺的入职记录
    const staffInfo = user.employeeData.find(emp => emp.shopId === shopId);
    
    if (staffInfo && staffInfo.permissions) {
      // 检查权限数组中是否包含目标权限字符串
      return staffInfo.permissions.includes(permission);
    }
  }

  return false;
}
