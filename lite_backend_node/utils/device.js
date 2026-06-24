const { publish, deviceEvents } = require('../config/mqttServer')

/**
 * 发送设备控制指令并等待硬件响应 (请求-响应模式)
 * @param {string} modelNumber 设备型号/ID后缀
 * @param {string} message 指令内容 (e.g., 'powerOn', 'powerOff', 'openDoor')
 * @param {object} extraData 额外参数 (e.g., { duration: 3600 })
 * @returns {Promise<boolean>} 硬件执行是否成功
 */
const sendDeviceMessage = async (modelNumber, message, extraData = {}) => {
  const requestId = `req_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  
  try {
    const payload = {
      id: `unmanned-${modelNumber}`,
      msg: message,
      requestId,
      ...extraData
    }

    // 创建等待响应的 Promise
    const waitResponse = new Promise((resolve) => {
      const timer = setTimeout(() => {
        deviceEvents.removeAllListeners(`response:${requestId}`);
        resolve({ status: 'timeout' });
      }, 5000); // 5秒延迟上限

      deviceEvents.once(`response:${requestId}`, (data) => {
        clearTimeout(timer);
        resolve(data);
      });
    });

    // 发送指令
    const published = await publish({
      topic: 'server/msg',
      payload
    })

    if (!published) return false;

    // 等待硬件反馈结果
    const response = await waitResponse;
    
    if (response.status === 'ok') {
      console.log(`[Device] ${modelNumber} 执行 ${message} 成功 (requestId: ${requestId})`);
      return true;
    } else {
      console.error(`[Device] ${modelNumber} 执行 ${message} 失败或超时:`, response.status);
      return false;
    }
  } catch (error) {
    console.error(`[Device] Failed to send message '${message}' to ${modelNumber}:`, error)
    return false;
  }
}

module.exports = {
  sendDeviceMessage
}
