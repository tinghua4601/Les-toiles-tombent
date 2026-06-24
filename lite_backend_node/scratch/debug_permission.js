const mongoose = require('../config/mongoose');
const User = require('../models/User');
const EmployeeInfo = require('../models/EmployeeInfo');
const EmployeeShopIds = require('../models/EmployeeShopIds');
const ShopRole = require('../models/ShopRole');

const userId = '69faa5f9f2e38f2f13a459ff';
const shopId = '69eb2e926b4c1e7326ef87c4';

async function debug() {
  console.log('--- 开始调试权限 ---');
  
  try {
    // 1. 用户信息
    const user = await User.findById(userId);
    console.log('用户信息:', user ? { id: user._id, identity: user.identity, phone: user.phone } : '未找到用户');

    // 2. 员工档案
    const emp = await EmployeeInfo.findOne({ userId });
    console.log('员工档案:', emp ? { id: emp._id, name: emp.name, phone: emp.phone } : '未找到档案');

    // 3. 店铺关联
    const relations = await EmployeeShopIds.find({ 
      $or: [{ userId }, { employeeId: emp ? emp._id : null }] 
    });
    console.log('关联店铺数量:', relations.length);
    
    const targetRel = relations.find(r => r.shopId.toString() === shopId);
    console.log('当前店铺关联:', targetRel ? { shopId: targetRel.shopId, roleId: targetRel.roleId } : '在该店铺无关联记录');

    if (targetRel) {
      // 4. 角色权限
      const role = await ShopRole.findById(targetRel.roleId);
      console.log('角色信息:', role ? { name: role.name, permissions: role.permissions } : '未找到角色');
      
      if (role) {
        console.log('是否包含 employee:view:', role.permissions.includes('employee:view'));
      }
    }
  } catch (err) {
    console.error('调试过程中出错:', err);
  } finally {
    mongoose.connection.close();
  }
}

debug();
