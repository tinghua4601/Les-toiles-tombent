const mongoose = require('../config/mongoose');
const User = require('../models/User');
const EmployeeInfo = require('../models/EmployeeInfo');
const EmployeeShopIds = require('../models/EmployeeShopIds');

async function checkData() {
  const phone = '13900000001';
  console.log(`--- Checking data for phone: ${phone} ---`);

  // 1. 查 User
  const user = await User.findOne({ phone });
  console.log('User found:', user ? { id: user._id, identity: user.identity } : 'Not found');

  // 2. 查 EmployeeInfo
  const emp = await EmployeeInfo.findOne({ phone });
  console.log('EmployeeInfo found:', emp ? { id: emp._id, ownerId: emp.ownerId, userId: emp.userId } : 'Not found');

  if (emp) {
    // 3. 查店铺关联
    const rels = await EmployeeShopIds.find({ employeeId: emp._id });
    console.log(`EmployeeShopIds found (${rels.length}):`, rels.map(r => ({ shopId: r.shopId, roleId: r.roleId, identity: r.identity })));
  }

  process.exit(0);
}

checkData();
