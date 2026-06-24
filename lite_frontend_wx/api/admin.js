import { request } from './index.js'

export const adminDashboardStats = (data) => {
  return request({ url: '/admin/dashboardStats', method: 'GET', data })
}

export const adminListUsers = (data) => {
  return request({ url: '/admin/listUsers', method: 'GET', data })
}

export const adminListShops = (data) => {
  return request({ url: '/admin/listShops', method: 'GET', data })
}

export const adminListOrders = (data) => {
  return request({ url: '/admin/listOrders', method: 'GET', data })
}

export const adminApproveMerchant = (data) => {
  return request({ url: '/admin/approveMerchant', method: 'POST', data })
}

export const adminBanMerchant = (data) => {
  return request({ url: '/admin/banMerchant', method: 'POST', data })
}

export const adminGetSystemConfig = (data) => {
  return request({ url: '/admin/getSystemConfig', method: 'GET', data })
}

export const adminUpdateSystemConfig = (data) => {
  return request({ url: '/admin/updateSystemConfig', method: 'POST', data })
}

export const adminGetPublicSystemConfig = (data) => {
  return request({ url: '/admin/getPublicSystemConfig', method: 'GET', data })
}
