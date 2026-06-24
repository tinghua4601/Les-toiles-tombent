import { request } from './index'

// 获取列表数据
export const shopList = data => request({
  method: 'POST',
  url: '/shop/list',
  data
})

// 添加店铺
export const shopInsert = data => request({
  method: 'POST',
  url: '/shop/insert',
  data
})

// 更新店铺信息
export const shopUpdate = data => request({
  method: 'POST',
  url: '/shop/update',
  data
})

// 店铺详情
export const shopDetail = data => request({
  method: 'POST',
  url: `/shop/detail?id=${data.id}`,
  data
})

// 收藏店铺
export const shopFavorite = data => request({
  method: 'POST',
  url: `/shop/favorite?id=${data.id}`,
  data
})

// 获取列表数据
export const shopMyList = data => request({
  method: 'GET',
  url: '/shop/myList',
  data
})

// 任职的店铺列表
export const shopAppointmentList = data => request({
  method: 'GET',
  url: '/shop/appointmentList',
  data
})


// 收藏店铺
export const shopMyFavoriteList = data => request({
  method: 'GET',
  url: `/shop/myFavoriteList`,
  data
})



//删除店铺
export const shopDelete = data => request({
  method: 'POST',
  url: `/shop/delete`,
  data
})

