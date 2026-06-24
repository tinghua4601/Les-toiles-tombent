const mongoose = require('../config/mongoose');
const User = require('../models/User');

async function setMerchant() {
  const phone = '19322225722';
  console.log(`--- 开始将手机号 ${phone} 设置为商家 ---`);
  
  try {
    // 查找该用户
    const user = await User.findOne({ phone });
    if (!user) {
      console.log(`未找到手机号为 ${phone} 的用户`);
      return;
    }
    
    console.log(`找到用户: nickName=${user.nickName}, username=${user.username}, identity=${JSON.stringify(user.identity)}`);
    
    // 如果 identity 中没有 merchant，则添加进去
    if (!user.identity.includes('merchant')) {
      user.identity.push('merchant');
    }
    
    // 同时也把 applyStatus 设置为 approved (如果是申请状态的话)
    user.applyStatus = 'approved';
    
    await user.save();
    console.log(`更新成功! 当前用户 identity: ${JSON.stringify(user.identity)}, applyStatus: ${user.applyStatus}`);
  } catch (err) {
    console.error('设置商家过程中出错:', err);
  } finally {
    mongoose.connection.close();
  }
}

setMerchant();
