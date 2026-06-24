const mongoose = require('../config/mongoose');
const ShopRole = require('../models/ShopRole');

async function fix() {
  console.log('--- 开始修复店长权限 ---');
  
  try {
    // 找到所有名称包含“店长”且缺少 employee:view 权限的角色
    const query = { 
      name: { $regex: /店长/ }, 
      permissions: { $ne: 'employee:view' } 
    };

    const rolesToFix = await ShopRole.find(query);
    console.log(`发现需要修复的角色数量: ${rolesToFix.length}`);

    if (rolesToFix.length > 0) {
      const result = await ShopRole.updateMany(
        query,
        { $addToSet: { permissions: 'employee:view' } }
      );
      console.log(`成功为 ${result.modifiedCount} 个角色添加了 'employee:view' 权限。`);
    } else {
      console.log('没有发现需要修复的角色。');
    }

  } catch (err) {
    console.error('修复过程中出错:', err);
  } finally {
    mongoose.connection.close();
  }
}

fix();
