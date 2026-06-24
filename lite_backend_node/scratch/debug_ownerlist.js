/**
 * 调试脚本：检查 EmployeeInfo 表中的 ownerId / creatorId 字段
 */
const mongoose = require('mongoose')
const { MONGODB_URI } = require('../config/env')
const EmployeeInfo = require('../models/EmployeeInfo')
const User = require('../models/User')

async function main() {
  await mongoose.connect(MONGODB_URI)
  console.log('--- 连接数据库成功 ---\n')

  // 1. 列出所有员工记录的关键字段
  const allEmployees = await EmployeeInfo.find({}, { name: 1, phone: 1, ownerId: 1, creatorId: 1, userId: 1 }).lean()
  console.log(`共 ${allEmployees.length} 条员工记录:\n`)
  allEmployees.forEach(emp => {
    console.log(`  [${emp.name}] phone=${emp.phone} ownerId=${emp.ownerId} creatorId=${emp.creatorId} userId=${emp.userId}`)
  })

  // 2. 列出所有带 merchant 身份的用户
  console.log('\n--- 商家用户 ---')
  const merchants = await User.find({ identity: /merchant/ }, { username: 1, phone: 1, identity: 1 }).lean()
  merchants.forEach(u => {
    console.log(`  [${u.username || u.phone}] id=${u._id} identity=${u.identity}`)
  })

  await mongoose.disconnect()
}

main().catch(err => { console.error(err); process.exit(1) })
