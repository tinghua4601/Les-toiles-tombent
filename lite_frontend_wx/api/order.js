import { request, wechatpay } from './index'

// 获取列表数据
export const orderList = data => request({
  method: 'get',
  url: '/order/list',
  data
})
// 商家获取店铺列表数据
export const orderShopList = data => request({
  method: 'get',
  url: '/order/shopList',
  data
})
// orderDetail
export const orderDetail = data => request({
  method: 'POST',
  url: '/order/detail',
  data
})

// 创建订单
export const orderCreate = async data => {
  // await wechatpay()
  return request({
    method: 'POST',
    url: '/order/create',
    data
  })
}

// 续费订单
export const orderRenew = async data => {
  // await wechatpay()
  return request({
    method: 'POST',
    url: '/order/renew',
    data
  })
}

// 开始订单
export const orderStart = async data => {
  // await wechatpay()
  return request({
    method: 'POST',
    url: '/order/start',
    data
  })
}

// 结束订单
export const orderEnd = async data => {
  // await wechatpay()
  return request({
    method: 'POST',
    url: '/order/end',
    data
  })
}

// 取消订单
export const orderCancel = async data => {
  // await wechatpay()
  return request({
    method: 'POST',
    url: '/order/cancel',
    data
  })
}

// 查询支付状态
export const orderCheckPayStatus = data => request({
  method: 'POST',
  url: '/order/checkPayStatus',
  data
})

// 商家强制退款
export const orderShopRefund = data => request({
  method: 'POST',
  url: '/order/shopRefund',
  data
})

// 重新获取支付参数并支付
export const orderRepay = data => request({
  method: 'POST',
  url: '/order/repay',
  data
})


