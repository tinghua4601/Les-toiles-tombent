const mongoose = require('../config/mongoose');
const EmployeeShopIds = require('../models/EmployeeShopIds');

async function check() {
  const shopId = '69eb2e926b4c1e7326ef87c4';
  const userId = '69f1a51f916a71c09e9336be';
  
  // 查全部
  const all = await EmployeeShopIds.find({ shopId });
  console.log('All rels for this shop:', JSON.stringify(all.map(r => ({
    id: r._id,
    shopId: r.shopId,
    userId: r.userId,
    employeeId: r.employeeId,
    roleId: r.roleId
  })), null, 2));

  // 查 can() 会怎么查
  const byUserId = await EmployeeShopIds.findOne({
    shopId,
    $or: [
      { userId },
      { userId: userId.toString() }
    ]
  });
  console.log('\ncan() query result:', byUserId ? 'FOUND' : 'NOT FOUND - this is the bug!');
  
  process.exit(0);
}

check();
