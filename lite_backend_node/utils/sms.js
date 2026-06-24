const https = require("https");

// 聚合数据 SMS API 配置
const SMS_APPKEY = "0b7c3395e652840bc2ade53e1214dec1";
const SMS_TPL_ID = "274299";

function sendSmsRequest(mobile, code) {
  const tplValue = encodeURIComponent(`#code#=${code}`);
  const path = `/sms/send?mobile=${mobile}&tpl_id=${SMS_TPL_ID}&tpl_value=${tplValue}&key=${SMS_APPKEY}`;
  return new Promise((resolve, reject) => {
    https
      .get(`https://v.juhe.cn${path}`, (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on("error", reject);
  });
}

// 内存存储验证码 { phone -> { code, expiresAt, lastSentAt } }
const smsCodeStore = new Map();

module.exports = {
  sendSmsRequest,
  smsCodeStore
};
