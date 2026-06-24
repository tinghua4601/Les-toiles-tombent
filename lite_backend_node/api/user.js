
const User = require('../models/User')
const EmployeeShopIds = require('../models/EmployeeShopIds')
const EmployeeInfo = require('../models/EmployeeInfo')
const ShopInfo = require('../models/ShopInfo')
const ShopRole = require('../models/ShopRole')
const axios = require('axios')

const svgCaptcha = require('svg-captcha')
const jwt = require('jsonwebtoken')
const { secret, origin, ADMIN_PHONES, EXPIRES_IN } = require('../config/env')
const { isMerchant } = require('../utils/permissions')

let captchaData = {}
let captchaVerify = (key, value) => {
  if (!value) return false
  let currentTimestamp = new Date().getTime()
  for (let i in captchaData) if (currentTimestamp - captchaData[i].createTimestamp > 300000) delete captchaData[i]
  if (captchaData[key] && captchaData[key].text == value.toLowerCase()) return true && delete captchaData[key]
  return false
}

const ADJECTIVES = [
  '快乐', '阳光', '勇敢', '温柔', '智慧', '自由', '幸运', '可爱', '潇洒', '浪漫',
  '聪慧', '风趣', '优雅', '开朗', '暖心', '帅气', '甜美', '酷炫', '清新', '温暖',
  '灵动', '纯真', '坦率', '幽默', '活力', '知性', '率真', '豪爽', '睿智', '淡然'
]

const NOUNS = [
  '小达人', '探险家', '梦想家', '旅行者', '美食家', '追光者', '小太阳', '开心果',
  '追风者', '夜猫子', '小精灵', '守望者', '漫步者', '生活家', '行动派', '思想家',
  '艺术家', '音乐家', '小宇宙', '北极星', '小月亮', '彩虹糖', '柠檬茶', '薄荷糖',
  '小海豚', '小熊猫', '小袋鼠', '小松鼠', '小狐狸', '猫头鹰'
]

const generateNickName = () => {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)]
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)]
  return `${adj}${noun}`
}

const generateAvatarUrl = (seed) => {
  const bgColors = ['FF6B6B', '4ECDC4', '45B7D1', '96CEB4', 'FFEAA7', 'DDA0DD', '98D8C8', 'F7DC6F', 'BB8FCE', '85C1E9', 'F8C471', '82E0AA', 'F1948A', '73C6B6', 'A3E4D7']
  const color = bgColors[Math.floor(Math.random() * bgColors.length)]
  const name = encodeURIComponent(seed || 'User')
  return `https://ui-avatars.com/api/?name=${name}&background=${color}&color=fff&size=256&bold=true&format=png`
}

const generateUserNo = async () => {
  let isUnique = false
  let userNo
  while (!isUnique) {
    userNo = Math.floor(100000 + Math.random() * 98999999)
    const existingUser = await User.findOne({ userNo })
    if (!existingUser) isUnique = true
  }
  return userNo
}

const init = async () => {
  const publicPrefix = '/public'
  await User.updateMany(
    {
      $and: [
        {
          $or: [
            { avatarUrl: { $not: new RegExp(origin, 'i') } },
            { frontImage: { $not: new RegExp(origin, 'i') } },
            { backImage: { $not: new RegExp(origin, 'i') } }
          ]
        },
        {
          avatarUrl: { $type: 'string', $ne: '' },
          frontImage: { $type: 'string', $ne: '' },
          backImage: { $type: 'string', $ne: '' }
        }
      ]
    },
    [
      {
        $set: {
          'avatarUrl': {
            $concat: [
              origin,
              publicPrefix,
              { $arrayElemAt: [{ $split: ['$avatarUrl', publicPrefix] }, 1] }
            ]
          },
          'frontImage': {
            $concat: [
              origin,
              publicPrefix,
              { $arrayElemAt: [{ $split: ['$frontImage', publicPrefix] }, 1] }
            ]
          },
          'backImage': {
            $concat: [
              origin,
              publicPrefix,
              { $arrayElemAt: [{ $split: ['$backImage', publicPrefix] }, 1] }
            ]
          }
        }
      }
    ]
  );

  const usersWithoutNo = await User.find({ userNo: { $exists: false } })
  if (usersWithoutNo.length > 0) {
    for (let user of usersWithoutNo) {
      const userNo = await generateUserNo()
      await User.updateOne({ _id: user._id }, { $set: { userNo } })
    }
  }
}
init()

/**
 * 核心助手函数：获取并填充用户的雇员相关数据
 * 通过手机号查找 EmployeeInfo，确保即使 userId 未同步也能找到关联
 */
async function populateEmployeeData(userId, phone) {
  try {
    // 1. 通过手机号找到员工基础信息
    const employeeInfo = await EmployeeInfo.findOne({ phone })
    if (!employeeInfo) return { rels: [], ownerId: null }

    const ownerId = employeeInfo.ownerId

    // 2. 如果 userId 还没同步到 EmployeeInfo，同步一下
    if (!employeeInfo.userId && userId) {
      await EmployeeInfo.updateOne({ _id: employeeInfo._id }, { $set: { userId } })
    }

    console.log(`[Debug] populateEmployeeData: Found employeeInfo _id=${employeeInfo._id} for phone=${phone}`)

    // 3. 查找该员工关联的所有店铺记录 (兼容 ObjectId 和 String 格式)
    let rels = await EmployeeShopIds.find({ 
      $or: [
        { employeeId: employeeInfo._id },
        { employeeId: employeeInfo._id.toString() }
      ]
    })
    console.log(`[Debug] populateEmployeeData: Found ${rels.length} relationships`)
    rels = rels.map(doc => doc.toJSON())

    // 4. 填充店铺和角色详情
    for (let item of rels) {
      // 确保 userId 正确
      if (!item.userId && userId) {
        await EmployeeShopIds.updateOne({ _id: item._id }, { $set: { userId } })
        item.userId = userId
      }

      if (item.shopId) {
        const shop = await ShopInfo.findOne({ _id: item.shopId })
        item.shopName = shop ? shop.shopName : '未知店铺'
      }
      
      if (item.roleId) {
        const role = await ShopRole.findById(item.roleId)
        if (role) {
          item.roleName = role.name
          item.roleColor = role.color
          item.permissions = role.permissions || []
        } else {
          item.roleName = '未知角色'
          item.roleColor = '#999'
          item.permissions = []
        }
      } else {
        item.roleName = item.identity || '普通员工'
        item.roleColor = '#94A3B8'
        item.permissions = []
      }
    }
    return { rels, ownerId }
  } catch (error) {
    console.error('[Error] populateEmployeeData:', error)
    return { rels: [], ownerId: null }
  }
}

module.exports = {
  get: {
    async captcha(ctx, next) {
      let c = svgCaptcha.create({ ignoreChars: '0oO1ilI', width: 200 })
      let captchaKey = parseInt(Math.random() * 1000000000)
      captchaData[captchaKey] = {
        text: c.text.toLowerCase(),
        createTimestamp: new Date().getTime()
      }
      ctx.append('captchaKey', captchaKey)
      ctx.type = 'image/svg+xml'
      ctx.body = c.data
    },
    async profile(ctx, next) {
      // console.log('[Debug] Profile request - ctx.state.user:', ctx.state.user)
      const userId = ctx.state.user.id || ctx.state.user._id
      if (!userId) {
        // console.error('[Error] userId missing in ctx.state.user')
        ctx.status = 401
        ctx.body = { msg: 'Token信息不完整' }
        return
      }
      const user = await User.findById(userId).select('-password')
      if (!user) {
        console.warn(`[Warn] User not found for ID: ${userId}. User may have been deleted or database mismatch.`)
        ctx.status = 404
        ctx.body = { msg: '用户未找到' }
        return
      }
      const userData = user.toJSON()
      userData.userId = userData.id 
      
      // 使用统一助手函数获取雇员数据
      const { rels, ownerId } = await populateEmployeeData(userData.id, userData.phone)
      userData.employeeData = rels
      
      // 核心修复：动态注入店员身份标签 (staff:shopId)
      const staffIdentities = rels.map(r => `staff:${r.shopId}`)
      userData.identity = Array.from(new Set([...(userData.identity || []), ...staffIdentities]))
      
      userData.ownerId = userData.identity.includes('merchant') ? userData.id : (ownerId || userData.id)
      
      ctx.body = { data: userData, msg: '获取成功' }
    }
  },
  post: {
    async updateData(ctx, next) {
      let { phone, avatarUrl, username, nickName, password, info } = ctx.request.body
      let queryData = await User.findOne({ _id: ctx.state.user.id })
      if (!queryData.phone) return (ctx.body = { msg: `${phone} 未找到该用户` }) && (ctx.status = 400)

      try {
        let updatedInfo = await User.updateOne({ _id: ctx.state.user.id }, {
          $set: {
            phone: phone || queryData.phone || '',
            avatarUrl: avatarUrl || queryData.avatarUrl || 'https://mmbiz.qpic.cn/mmbiz/icTdbqWNOwNRna42FI242Lcia07jQodd2FJGIYQfG0LAJGFxM4FbnQP6yfMxBgJ0F3YRqJCJ1aPAK2dQagdusBZg/0',
            nickName: nickName || queryData.nickName || '',
            username: username || queryData.username || '',
            password: password || queryData.password || '123456',
            info: info || queryData.info || {},
          }
        }, { runValidators: true, context: 'query' })
        if (updatedInfo.matchedCount) ctx.body = { msg: '修改成功' }
        else (ctx.body = { msg: '修改失败' }) && (ctx.status = 400)
      } catch (error) {
        if (error.name === 'ValidationError') {
          ctx.body = { msg: Object.values(error.errors).map(err => err.message).join(', ') }
          ctx.status = 400
        } else {
          ctx.body = { msg: '系统错误' }; ctx.status = 500
        }
      }
    },
    async register(ctx, next) {
      let { username, phone, password, captcha, captchaKey, info } = ctx.request.body
      if (!captchaVerify(captchaKey, captcha)) return (ctx.body = { msg: '验证码有误' }) && (ctx.status = 400)
      let queryData = await User.find({ phone })
      if (queryData.length) return (ctx.body = { msg: `${phone} 该用户已存在` }) && (ctx.status = 400)
      let nickName = username || generateNickName()
      let avatarUrl = generateAvatarUrl(nickName)
      let user = new User({ username: nickName, nickName, avatarUrl, phone, password, info, userNo: await generateUserNo() })
      const result = await user.save()
      ctx.body = { data: result, msg: '注册成功' }
    },
    async login(ctx, next) {
      let { phone, password, info, source } = ctx.request.body
      let queryData = await User.findOne({ phone })
      if (!queryData) return (ctx.body = { msg: '用户未找到' }) && (ctx.status = 400)
      queryData = queryData.toJSON()
      if (queryData.isBanned) return (ctx.body = { msg: '该账号涉嫌违规' }) && (ctx.status = 403)
      if (queryData.password !== password) return (ctx.body = { msg: '账号或密码有误' }) && (ctx.status = 400)
      
      let identity = queryData.identity || [];
      if (ADMIN_PHONES.includes(phone) && !identity.includes('admin')) {
        identity.push('admin');
        await User.updateOne({ _id: queryData.id }, { identity });
        queryData.identity = identity;
      }

      if (source !== 'wx') {
        const isAllowed = queryData.identity.includes('admin') || queryData.identity.includes('merchant')
        if (!isAllowed) return (ctx.body = { msg: '权限不足' }) && (ctx.status = 403)
      }
      
      const { rels, ownerId } = await populateEmployeeData(queryData.id, queryData.phone)
      
      // 核心修复：动态注入店员身份标签
      const staffIdentities = rels.map(r => `staff:${r.shopId}`)
      const finalIdentity = Array.from(new Set([...(queryData.identity || []), ...staffIdentities]))
      console.log(`[Debug] Login: Final Identity for ${phone}: ${JSON.stringify(finalIdentity)}`)
      
      const finalOwnerId = queryData.identity.includes('merchant') ? queryData.id : (ownerId || queryData.id)
      
      let token = jwt.sign({ id: queryData.id, phone: queryData.phone, identity: finalIdentity, ownerId: finalOwnerId }, secret, { expiresIn: EXPIRES_IN })
      ctx.body = { data: { userId: queryData.id, token, info, username: queryData.username, avatarUrl: queryData.avatarUrl, identity: finalIdentity, userNo: queryData.userNo, employeeData: rels, ownerId: finalOwnerId }, msg: '登录成功' }
    },
    async loginByPhone(ctx, next) {
      let { phone, smsCode, captcha, info, source, jsCode, appId } = ctx.request.body
      const code = smsCode || captcha
      if (!phone || !code) return (ctx.body = { msg: '缺少参数' }) && (ctx.status = 400)
      if (!captchaVerify(phone, code)) return (ctx.body = { msg: '验证码错误' }) && (ctx.status = 400)

      let queryData = await User.findOne({ phone })
      if (!queryData) {
        const nickName = generateNickName()
        const avatarUrl = generateAvatarUrl(nickName)
        queryData = await new User({ username: nickName, nickName, avatarUrl, phone, password: '123456', info, userNo: await generateUserNo() }).save()
      }
      queryData = queryData.toJSON ? queryData.toJSON() : queryData;
      if (queryData.isBanned) return (ctx.body = { msg: '已封号' }) && (ctx.status = 403)
      
      // --- 关键重构：登录时同步 OpenID ---
      if (source === 'wx' && jsCode) {
        try {
          const { code2Session } = require('../config/wechat')
          const sessionData = await code2Session(jsCode)
          if (sessionData && sessionData.openid) {
            await User.updateOne({ _id: queryData.id || queryData._id }, { $set: { openid: sessionData.openid } })
            queryData.openid = sessionData.openid // 同步到当前返回对象中
            console.log(`[Debug] Login: Auto-synced openid ${sessionData.openid} for user ${phone}`)
          }
        } catch (e) {
          console.error('[Error] Login: Failed to sync openid during login', e.message)
        }
      }
      // -------------------------------
      // -------------------------------

      let identity = queryData.identity || [];
      if (ADMIN_PHONES.includes(phone) && !identity.includes('admin')) {
        identity.push('admin');
        await User.updateOne({ _id: queryData.id || queryData._id }, { identity });
        queryData.identity = identity;
      }
      if (source !== 'wx') {
        const isAllowed = queryData.identity && (queryData.identity.includes('admin') || queryData.identity.includes('merchant'))
        if (!isAllowed) return (ctx.body = { msg: '权限不足' }) && (ctx.status = 403)
      }
      
      const { rels, ownerId } = await populateEmployeeData(queryData.id || queryData._id, queryData.phone)
      
      // 核心修复：动态注入店员身份标签
      const staffIdentities = rels.map(r => `staff:${r.shopId}`)
      const finalIdentity = Array.from(new Set([...(queryData.identity || []), ...staffIdentities]))
      console.log(`[Debug] LoginByPhone: Final Identity for ${phone}: ${JSON.stringify(finalIdentity)}`)

      const finalOwnerId = finalIdentity.includes('merchant') ? (queryData.id || queryData._id) : (ownerId || queryData.id || queryData._id)
      
      let token = jwt.sign({ id: queryData.id || queryData._id, phone: queryData.phone, identity: finalIdentity, ownerId: finalOwnerId }, secret, { expiresIn: EXPIRES_IN })
      ctx.body = { data: { userId: queryData.id || queryData._id, token, info, username: queryData.username, nickName: queryData.nickName, avatarUrl: queryData.avatarUrl, identity: finalIdentity, userNo: queryData.userNo, employeeData: rels, ownerId: finalOwnerId, openid: queryData.openid }, msg: '登录成功' }
    },
    async forget(ctx, next) {
      let { phone, smsCode, captcha, newPassword } = ctx.request.body
      const code = smsCode || captcha
      if (!phone || !code || !newPassword) return (ctx.body = { msg: '缺少参数' }) && (ctx.status = 400)
      if (!captchaVerify(phone, code)) return (ctx.body = { msg: '验证码错误' }) && (ctx.status = 400)
      let queryData = await User.findOne({ phone })
      if (!queryData) return (ctx.body = { msg: '用户不存在' }) && (ctx.status = 400)
      await User.findOneAndUpdate({ phone }, { password: newPassword })
      ctx.body = { code: 200, msg: '成功' }
    },
    async sendSms(ctx, next) {
      let { phone, type } = ctx.request.body
      if (!phone || !type) return (ctx.body = { msg: '缺少参数' }) && (ctx.status = 400)
      
      let smsCode = Math.floor(100000 + Math.random() * 900000).toString()
      captchaData[phone] = { text: smsCode, createTimestamp: new Date().getTime() }
      try {
        console.log(process.env.NODE_ENV)
        if (process.env.NODE_ENV !== 'development') {
          const { sendSmsRequest } = require('../utils/sms')
          const result = await sendSmsRequest(phone, smsCode)
          if (result.error_code !== 0) return (ctx.body = { msg: result.reason || '发送失败' }) && (ctx.status = 400)
        }
        console.log(smsCode)
        ctx.body = { code: 200, msg: '验证码已发送', smsCode: process.env.NODE_ENV === 'development' ? smsCode : undefined }
      } catch (error) {
        ctx.body = { msg: '系统错误' }; ctx.status = 500
      }
    },
    async becomeMerchant(ctx, next) {
      if (isMerchant(ctx.state.user)) return (ctx.body = { msg: '已是商家' }) && (ctx.status = 400)
      let { name, phone, agreedCompliance, businessLicense } = ctx.request.body
      if (!agreedCompliance) return (ctx.body = { msg: '请先同意协议' }) && (ctx.status = 400)
      try {
        await User.updateOne({ _id: ctx.state.user.id }, { $set: { name, phone, businessLicense, applyStatus: 'pending', applyTime: new Date(), complianceAgreedAt: new Date() } })
        ctx.body = { msg: '提交成功' }
      } catch (error) {
        ctx.body = { msg: '提交失败' }; ctx.status = 500
      }
    },
    async saveOpenid(ctx, next) {
      const { jsCode, appId } = ctx.request.body;
      if (!jsCode) return (ctx.body = { msg: '缺少 jsCode' }) && (ctx.status = 400)
      
      const userId = ctx.state.user ? (ctx.state.user.id || ctx.state.user._id) : null;
      if (!userId) {
        console.error('[Error] saveOpenid: ctx.state.user is missing or incomplete', ctx.state.user);
        return (ctx.body = { msg: '未授权或登录状态丢失' }) && (ctx.status = 401);
      }

      // 根据前端传来的 appId 动态查找配置，彻底解耦硬编码的 mchid
      let config = null;
      try {
        const { code2Session } = require('../config/wechat')
        console.log(`[Debug] saveOpenid: Calling WeChat API for userId ${userId}`);
        const sessionData = await code2Session(jsCode);

        if (!sessionData || !sessionData.openid) {
          return (ctx.body = { msg: '微信授权失败，请重试' }) && (ctx.status = 400);
        }

        const openid = sessionData.openid;
        console.log(`[Debug] saveOpenid: Successfully got openid ${openid} for user ${userId}`);
        await User.updateOne({ _id: userId }, { $set: { openid } });
        
        ctx.body = { msg: '同步成功', data: { openid } };
      } catch (err) {
        console.error('[Error] saveOpenid exception:', err.message);
        ctx.status = 500;
        ctx.body = { msg: '系统错误' };
      }
    },
  }
}
