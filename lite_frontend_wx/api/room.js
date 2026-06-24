import { request } from './index'

// 获取列表数据
export const roomList = data => request({
  method: 'get',
  url: '/room/list',
  data
})

// 设备详情
export const roomDetail = data => request({
  method: 'POST',
  url: `/room/detail`,
  data
})

// 添加房间
export const roomInsert = data => request({
  method: 'POST',
  url: '/room/insert',
  data
})

// 更新房间
export const roomUpdate = data => request({
  method: 'POST',
  url: '/room/updateData',
  data
})

// 通电
export const roomPowerOn = data => request({
  method: 'POST',
  url: '/room/powerOn',
  data
})

// 断电
export const roomPowerOff = data => request({
  method: 'POST',
  url: '/room/powerOff',
  data
})

// 开门
export const roomOpenDoor = data => request({
  method: 'POST',
  url: '/room/openDoor',
  data
})

// OTA 升级
export const roomUpgrade = data => request({
  method: 'POST',
  url: '/room/upgrade',
  data
})