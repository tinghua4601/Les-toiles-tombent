/**
 * 通用工具函数
 * 已将权限判断逻辑迁移至 utils/permissions.js
 */

const { isAdmin, isMerchant, can, ACTIONS } = require('./permissions')

module.exports = {
  isAdmin,
  isMerchant,
  can,
  ACTIONS,
}
