const mongoose = require('mongoose');
const path = require('path');

// 数据库连接字符串（根据你的环境调整，通常是 localhost）
const DB_URL = 'mongodb://localhost:27017/jiacheng-402';

// 导入模型
require('../models/ShopRole');
require('../models/EmployeeShopIds');
require('../models/ShopInfo');

const ShopRole = mongoose.model('ShopRole');
const EmployeeShopIds = mongoose.model('EmployeeShopIds');
const ShopInfo = mongoose.model('ShopInfo');

async function init() {
  try {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(DB_URL);
    }
    console.log('✅ 数据库连接成功');

    // 1. 找到一个测试店铺
    const shop = await ShopInfo.findOne();
    if (!shop) {
      console.log('❌ 未找到任何店铺，请先创建店铺');
      process.exit();
    }
    const shopId = shop._id;
    console.log(`📍 目标店铺: ${shop.shopName} (${shopId})`);

    // 2. 清空旧数据
    console.log('🧹 正在清空旧的角色和绑定数据...');
    await ShopRole.deleteMany({ shopId });
    await EmployeeShopIds.deleteMany({ shopId });
    console.log('✅ 旧数据已清空');

    // 3. 创建新角色
    const testRoles = [
      {
        name: '店长',
        color: '#FF9500',
        permissions: [
          'shop:viewOrders',
          'device:openDoor',
          'clean:submit',
          'clean:viewAll',
          'room:update',
          'employee:assign',
          'employee:update',
          'employee:remove'
        ]
      },
      {
        name: '保洁主管',
        color: '#34C759',
        permissions: [
          'device:openDoor',
          'clean:submit',
          'clean:viewAll'
        ]
      },
      {
        name: '客服人员',
        color: '#0A84FF',
        permissions: [
          'shop:viewOrders',
          'order:refund'
        ]
      }
    ];

    console.log('🚀 正在创建新角色...');
    for (const roleData of testRoles) {
      const role = new ShopRole({
        ...roleData,
        shopId: shopId,
        creatorId: shop.userId // 默认设为店铺所有者
      });
      await role.save();
      console.log(`   - 已创建角色: ${roleData.name}`);
    }

    console.log('\n✨ 初始化完成！');
    console.log('现在你可以前往「店员管理」为员工分配这些新角色了。');
    
    process.exit();
  } catch (err) {
    console.error('❌ 初始化失败:', err);
    process.exit(1);
  }
}

init();
