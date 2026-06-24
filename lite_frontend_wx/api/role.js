import { request } from './index'

// 获取权限分组定义
export const getPermissionGroups = data => request({
  method: 'get',
  url: '/role/permissionGroups',
  data
})

// 获取店铺下的角色列表
export const getRoleList = data => request({
  method: 'get',
  url: '/role/list',
  data
})

// 获取角色详情
export const getRoleDetail = data => request({
  method: 'get',
  url: '/role/detail',
  data
})

// 创建角色
export const createRole = data => request({
  method: 'POST',
  url: '/role/insert',
  data
})

// 更新角色
export const updateRole = data => request({
  method: 'POST',
  url: '/role/update',
  data
})

// 删除角色
export const deleteRole = data => request({
  method: 'POST',
  url: '/role/delete',
  data
})
