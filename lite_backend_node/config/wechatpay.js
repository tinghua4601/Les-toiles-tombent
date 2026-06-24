const WechatPay = require('wechatpay-axios-plugin');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const axios = require('axios');
const env = require('./env');
const merchantConfigs = env.MERCHANT_CONFIGS;
const { createLogger } = require('./logger');
const log = createLogger('WechatPay');

// 用于缓存不同商户的支付客户端
const clientCache = new Map();

/**
 * 获取指定商户的支付客户端
 * 支持两种模式：
 *   - 公钥模式（新）：读取本地 wechatpay_pubkey.pem + config.publicKeyId
 *   - 平台证书模式（旧）：动态下载 /v3/certificates
 * @param {string} mchid
 */
async function getPayClient(mchid) {
  if (clientCache.has(mchid)) {
    return clientCache.get(mchid);
  }

  const config = merchantConfigs[mchid];
  if (!config) {
    throw new Error(`未找到商户号 ${mchid} 的配置信息`);
  }

  const certDir = path.join(__dirname, `./certs/${mchid}`);
  const privateKeyPath = path.join(certDir, 'apiclient_key.pem');

  if (!fs.existsSync(privateKeyPath)) {
    log.error(`商户 ${mchid} 的私钥文件不存在: ${privateKeyPath}`);
    throw new Error(`商户 ${mchid} 的私钥文件不存在`);
  }

  const privateKey = fs.readFileSync(privateKeyPath, 'utf8');

  // ── 模式一：微信支付公钥模式（新模式，优先使用）──
  const pubKeyPath = path.join(certDir, 'pub_key.pem');
  if (fs.existsSync(pubKeyPath) && config.publicKeyId) {
    const publicKey = fs.readFileSync(pubKeyPath, 'utf8');
    log.info(`商户 ${mchid} 使用微信支付公钥模式，公钥ID: ${config.publicKeyId}`);

    const pay = new WechatPay({
      mchid: mchid,
      serial: config.serialNo,
      privateKey: privateKey,
      certs: { [config.publicKeyId]: publicKey },
      apiV3Key: config.apiV3Key,
    });

    log.info(`商户 ${mchid} 支付客户端（公钥模式）初始化完成`);
    clientCache.set(mchid, pay);
    return pay;
  }

  // ── 模式二：平台证书模式（旧模式，动态下载）──
  log.info(`商户 ${mchid} 使用平台证书模式，正在下载证书...`);
  let platformCerts = {};
  try {
    const url = 'https://api.mch.weixin.qq.com/v3/certificates';
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = Math.random().toString(36).substring(2, 18);
    const message = `GET\n/v3/certificates\n${timestamp}\n${nonce}\n\n`;

    const signature = crypto.createSign('RSA-SHA256')
      .update(message)
      .sign(privateKey, 'base64');

    const auth = `WECHATPAY2-SHA256-RSA2048 mchid="${mchid}",nonce_str="${nonce}",signature="${signature}",timestamp="${timestamp}",serial_no="${config.serialNo}"`;

    const { data: body } = await axios.get(url, {
      headers: {
        'Authorization': auth,
        'Accept': 'application/json',
        'User-Agent': 'WechatPayNode/1.0',
      },
      timeout: 10000,
    });

    (body.data || []).forEach((item) => {
      try {
        const key = Buffer.from(config.apiV3Key, 'utf8');
        const nonceBuf = Buffer.from(item.encrypt_certificate.nonce, 'utf8');
        const aad = Buffer.from(item.encrypt_certificate.associated_data, 'utf8');
        const cipherBuf = Buffer.from(item.encrypt_certificate.ciphertext, 'base64');
        const tag = cipherBuf.slice(cipherBuf.length - 16);
        const ciphertext = cipherBuf.slice(0, cipherBuf.length - 16);

        const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonceBuf);
        decipher.setAuthTag(tag);
        decipher.setAAD(aad);
        const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
        platformCerts[item.serial_no] = decrypted;
        log.info(`商户 ${mchid} 平台证书解密成功, 序列号: ${item.serial_no}`);
      } catch (decErr) {
        log.error(`商户 ${mchid} 证书解密失败: ${decErr.message}`);
      }
    });
  } catch (dlErr) {
    const detail = dlErr.response ? JSON.stringify(dlErr.response.data) : dlErr.message;
    log.error(`商户 ${mchid} 平台证书下载失败: ${detail}`);
    throw new Error(`商户 ${mchid} 平台证书下载失败: ${detail}`);
  }

  if (Object.keys(platformCerts).length === 0) {
    throw new Error(`商户 ${mchid} 未能获取到任何平台证书，请确认是否需要改用公钥模式`);
  }

  const pay = new WechatPay({
    mchid: mchid,
    serial: config.serialNo,
    privateKey: privateKey,
    certs: platformCerts,
    apiV3Key: config.apiV3Key,
  });

  log.info(`商户 ${mchid} 支付客户端（证书模式）初始化完成，证书数量: ${Object.keys(platformCerts).length}`);
  clientCache.set(mchid, pay);
  return pay;
}

/**
 * 创建小程序订单（JSAPI）- 使用原生 axios 签名，绕过插件响应拦截器
 */
async function createJSAPIOrder(mchid, openid, body, outTradeNo, totalFee) {
  const config = merchantConfigs[mchid];
  const certDir = path.join(__dirname, `./certs/${mchid}`);
  const privateKey = fs.readFileSync(path.join(certDir, 'apiclient_key.pem'), 'utf8');

  const urlPath = '/v3/pay/transactions/jsapi';
  const url = `https://api.mch.weixin.qq.com${urlPath}`;
  const method = 'POST';
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = Math.random().toString(36).substring(2, 18);

  const payload = JSON.stringify({
    appid: config.appId,
    mchid: mchid,
    description: body,
    out_trade_no: outTradeNo,
    notify_url: config.notifyUrl,
    amount: { total: Math.round(totalFee), currency: 'CNY' },
    payer: { openid },
  });

  const message = `${method}\n${urlPath}\n${timestamp}\n${nonce}\n${payload}\n`;
  const signature = crypto.createSign('RSA-SHA256').update(message).sign(privateKey, 'base64');
  const auth = `WECHATPAY2-SHA256-RSA2048 mchid="${mchid}",nonce_str="${nonce}",signature="${signature}",timestamp="${timestamp}",serial_no="${config.serialNo}"`;

  log.info(`正在为商户 ${mchid} 创建 JSAPI 订单: ${outTradeNo}, 金额: ${totalFee}分`);
  const { data } = await axios.post(url, payload, {
    headers: {
      'Authorization': auth,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'User-Agent': 'WechatPayNode/1.0',
    },
    timeout: 15000,
  });

  if (data.prepay_id) {
    log.info(`商户 ${mchid} JSAPI 订单创建成功: ${data.prepay_id}`);
  } else {
    throw new Error(data.message || JSON.stringify(data));
  }
  return data;
}


/**
 * 创建调起支付参数
 * @param {string} mchid
 * @param {string} prepayId
 */
async function buildPayParams(mchid, prepayId) {
  const config = merchantConfigs[mchid];
  const certDir = path.join(__dirname, `./certs/${mchid}`);
  const privateKey = fs.readFileSync(path.join(certDir, 'apiclient_key.pem'), 'utf8');

  const timeStamp = Math.floor(Date.now() / 1000).toString();
  const nonceStr = Math.random().toString(36).substring(2, 15);
  const packageStr = `prepay_id=${prepayId}`;

  // 直接用原生 crypto 签名，不依赖插件的 pay.sign()
  const message = [config.appId, timeStamp, nonceStr, packageStr].join('\n') + '\n';
  const paySign = crypto.createSign('RSA-SHA256').update(message).sign(privateKey, 'base64');

  return {
    appId: config.appId,
    timeStamp,
    nonceStr,
    package: packageStr,
    signType: 'RSA',
    paySign,
  };
}

/**
 * 处理支付通知
 * @param {string} mchid
 * @param {object} notification 微信推送的原始报文
 */
async function handleNotify(mchid, notification) {
  const pay = await getPayClient(mchid);
  const { resource } = notification;

  return pay.decipher.gcm(
    resource.ciphertext,
    resource.associated_data,
    resource.nonce,
    pay.apiV3Key
  );
}

/**
 * 查询订单状态 - 使用原生 axios 签名，绕过插件
 * @param {string} mchid
 * @param {string} outTradeNo
 */
async function queryOrder(mchid, outTradeNo) {
  const config = merchantConfigs[mchid];
  if (!config) throw new Error(`未找到商户号 ${mchid} 的配置信息`);

  const certDir = path.join(__dirname, `./certs/${mchid}`);
  const privateKey = fs.readFileSync(path.join(certDir, 'apiclient_key.pem'), 'utf8');

  const urlPath = `/v3/pay/transactions/out-trade-no/${outTradeNo}`;
  const url = `https://api.mch.weixin.qq.com${urlPath}?mchid=${mchid}`;
  const method = 'GET';
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = Math.random().toString(36).substring(2, 18);

  // GET 请求的签名报文：方法\nPath?Query\n时间戳\n随机串\n\n
  const message = `${method}\n${urlPath}?mchid=${mchid}\n${timestamp}\n${nonce}\n\n`;
  const signature = crypto.createSign('RSA-SHA256').update(message).sign(privateKey, 'base64');
  const auth = `WECHATPAY2-SHA256-RSA2048 mchid="${mchid}",nonce_str="${nonce}",signature="${signature}",timestamp="${timestamp}",serial_no="${config.serialNo}"`;

  log.info(`正在查询商户 ${mchid} 订单状态: ${outTradeNo}`);
  try {
    const { data } = await axios.get(url, {
      headers: {
        'Authorization': auth,
        'Accept': 'application/json',
        'User-Agent': 'WechatPayNode/1.0',
      },
      timeout: 10000,
    });
    return data;
  } catch (err) {
    const detail = err.response ? JSON.stringify(err.response.data) : err.message;
    log.error(`查询订单 ${outTradeNo} 失败: ${detail}`);
    throw err;
  }
}

/**
 * 申请退款
 * @param {string} mchid 商户号
 * @param {string} outTradeNo 商户订单号
 * @param {number} refundAmount 退款金额（元）
 * @param {number} totalAmount 原订单金额（元）
 * @param {string} outRefundNo 商户退款单号（可选，不传则自动生成）
 * @param {string} reason 退款原因（可选）
 */
async function createRefund(mchid, outTradeNo, refundAmount, totalAmount, outRefundNo, reason) {
  const config = merchantConfigs[mchid];
  const certDir = path.join(__dirname, `./certs/${mchid}`);
  const privateKey = fs.readFileSync(path.join(certDir, 'apiclient_key.pem'), 'utf8');

  const urlPath = '/v3/refund/domestic/refunds';
  const url = `https://api.mch.weixin.qq.com${urlPath}`;
  const method = 'POST';
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = Math.random().toString(36).substring(2, 18);

  const refundNo = outRefundNo || `R${Date.now()}${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`;

  const payload = JSON.stringify({
    out_trade_no: outTradeNo,
    out_refund_no: refundNo,
    reason: reason || '订单退款',
    amount: {
      refund: Math.round(refundAmount * 100),
      total: Math.round(totalAmount * 100),
      currency: 'CNY',
    },
    notify_url: config.notifyUrl,
  });

  const message = `${method}\n${urlPath}\n${timestamp}\n${nonce}\n${payload}\n`;
  const signature = crypto.createSign('RSA-SHA256').update(message).sign(privateKey, 'base64');
  const auth = `WECHATPAY2-SHA256-RSA2048 mchid="${mchid}",nonce_str="${nonce}",signature="${signature}",timestamp="${timestamp}",serial_no="${config.serialNo}"`;

  log.info(`商户 ${mchid} 申请退款: 订单 ${outTradeNo}, 退款 ${refundAmount}元 / 原金额 ${totalAmount}元`);
  const { data } = await axios.post(url, payload, {
    headers: {
      'Authorization': auth,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'User-Agent': 'WechatPayNode/1.0',
    },
    timeout: 15000,
  });

  if (data.refund_id) {
    log.info(`退款申请成功: ${data.refund_id}, 状态: ${data.status}`);
  } else {
    throw new Error(data.message || JSON.stringify(data));
  }
  return data;
}

module.exports = {
  getPayClient,
  createJSAPIOrder,
  buildPayParams,
  handleNotify,
  queryOrder,
  createRefund,
};