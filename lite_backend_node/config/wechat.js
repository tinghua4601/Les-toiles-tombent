const axios = require('axios')
const env = require('../config/env')

const WECHAT_APP_ID = env.WECHAT_APP_ID
const WECHAT_APP_SECRET = env.WECHAT_APP_SECRET

let accessTokenCache = {
  token: null,
  expiresTime: 0
}

async function getAccessToken() {
  const now = Date.now()
  if (accessTokenCache.token && accessTokenCache.expiresTime > now) {
    return accessTokenCache.token
  }

  try {
    const res = await axios.get(
      `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${WECHAT_APP_ID}&secret=${WECHAT_APP_SECRET}`
    )
    
    if (res.data.access_token) {
      accessTokenCache.token = res.data.access_token
      accessTokenCache.expiresTime = now + (res.data.expires_in - 300) * 1000
      return res.data.access_token
    }
    throw new Error(res.data.errmsg || '获取access_token失败')
  } catch (err) {
    console.error('获取微信access_token失败:', err.message)
    throw err
  }
}

/**
 * 小程序登录凭证校验 (code2Session)
 * @param {string} code 登录时获取的 code
 * @param {string} appId 可选，覆盖默认 AppID
 * @param {string} appSecret 可选，覆盖默认 AppSecret
 */
async function code2Session(code, appId = WECHAT_APP_ID, appSecret = WECHAT_APP_SECRET) {
  if (!code) throw new Error('code is required')

  try {
    const res = await axios.get('https://api.weixin.qq.com/sns/jscode2session', {
      params: {
        appid: appId,
        secret: appSecret,
        js_code: code,
        grant_type: 'authorization_code'
      },
      timeout: 5000
    })
    
    if (res.data.openid) {
      return {
        openid: res.data.openid,
        session_key: res.data.session_key,
        unionid: res.data.unionid || ''
      }
    } else {
      const errMsg = `微信登录失败: ${res.data.errmsg || '未知错误'} (error: ${res.data.errcode})`
      console.error(errMsg)
      return null
    }
  } catch (err) {
    console.error('微信请求异常:', err.message)
    return null
  }
}

module.exports = {
  WECHAT_APP_ID,
  WECHAT_APP_SECRET,
  getAccessToken,
  code2Session
}