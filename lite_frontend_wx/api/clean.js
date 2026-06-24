import { request } from './index'

// 添加保洁记录
export const cleanAddRecord = data => request({
  method: 'POST',
  url: '/clean/addRecord',
  data
})

// 获取保洁记录列表
export const cleanList = data => request({
  method: 'GET',
  url: '/clean/list',
  data
})

// 获取保洁统计
export const cleanStats = data => request({
  method: 'GET',
  url: '/clean/stats',
  data
})
