import { request } from './index'

// 提交投诉举报
export function submitComplaint(data) {
  return request({
    url: '/complaint/submit',
    method: 'post',
    data
  })
}

// 获取举报列表 (管理员)
export function getComplaintList(params) {
  return request({
    url: '/complaint/list',
    method: 'get',
    params
  })
}

// 处理举报 (管理员)
export function adminProcessComplaint(data) {
  return request({
    url: '/complaint/process',
    method: 'post',
    data
  })
}
