import { request } from './index'

// 获取列表数据
export const employeeList = data => request({
  method: 'get',
  url: '/employee/list',
  data
})

// 商家添加的员工
export const employeeOwnerList = data => request({
  method: 'get',
  url: '/employee/ownerList',
  data
})


// 获取员工详情
export const employeeDetail = data => request({
  method: 'get',
  url: '/employee/detail',
  data
})

// 添加
export const employeeInsert = data => request({
  method: 'POST',
  url: '/employee/insert',
  data
})

// 更新商家已添加的员工标签信息
export const employeeUpdateAdded = data => request({
  method: 'POST',
  url: '/employee/updateAdded',
  data
})


// 更新
export const employeeUpdate = data => request({
  method: 'POST',
  url: '/employee/updateData',
  data
})

//删除
export const employeeDelete = data => request({
  method: 'POST',
  url: `/employee/delete`,
  data
})

