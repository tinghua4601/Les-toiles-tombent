const devicePowerOffJob = require('../models/PowerOffJob')
const devicePowerOffHistory = require('../models/PowerOffHistory')
const RoomInfo = require('../models/RoomInfo')
const OrderInfo = require('../models/OrderInfo')

const { publish, aedes } = require('./mqttServer')
const schedule = require('node-schedule')


// 刷新房间设备状态
async function refreshDeviceState({ roomId, deviceId }) {
  // 1. 先查出房间
    const room = await RoomInfo.findOne({ _id: roomId });
    if (!room) return false
    // 2. 找到要改的 device
    const device = room.deviceInfo.id(deviceId); // 字符串也能直接用 .id()
    if (!device) return false
    device.state = 0
    // // 4. 一次性保存
    await room.save();
}


// 把「一条记录」schedule 起来的封装
const jobMap = new Map()
const paymentJobMap = new Map()

function scheduleOne(doc) {
  const { roomId, deviceId, modelNumber, powerOffAt, orderId } = doc;
  // 若之前已存在同名任务，先取消
  if (jobMap.has(deviceId)) {
		console.log(`🚫 取消 ${modelNumber} 任务`);
    jobMap.get(deviceId).cancel();
  }
  const job = schedule.scheduleJob(powerOffAt, async () => {
    await publish({
      topic: 'server/msg',
      payload: { id: `unmanned-${modelNumber}`, msg: 'powerOff' }
    });
    
    let deviceInfo = await devicePowerOffJob.deleteOne({ deviceId })
    await refreshDeviceState({ roomId, deviceId })
    await devicePowerOffHistory.create({ deviceInfo, status: 2 })
    await refreshDeviceState({ roomId, deviceId })
    await devicePowerOffHistory.create({ deviceInfo, status: 2 })
    await OrderInfo.updateOne({ _id: orderId, orderStatus: { $ne: 2 } }, { $set: { orderStatus: 3 } })
    // 自动结束，标记房间为待保洁
    await RoomInfo.updateOne({ _id: roomId }, { $set: { cleanStatus: 1 } })
    job.cancel();
    jobMap.delete(deviceId);
    console.log(`✅ ${modelNumber} 已断电并从库+内存中移除`);
  });
  jobMap.set(deviceId, job);
  console.log(`🕙 ${modelNumber} 已排程, deviceId: ${deviceId}, orderId: ${orderId}, powerOffAt: ${powerOffAt.toLocaleString()}`);
}

/**
 * 创建支付超时自动取消任务
 * @param {string} orderId 订单ID
 * @param {number} timeoutMs 超时时间（毫秒），默认10分钟
 */
function createPaymentTimeoutJob(orderId, timeoutMs = 10 * 60 * 1000) {
  const idStr = orderId.toString();
  if (paymentJobMap.has(idStr)) {
    paymentJobMap.get(idStr).cancel();
  }

  const timeoutDate = new Date(Date.now() + timeoutMs);
  const job = schedule.scheduleJob(timeoutDate, async () => {
    try {
      const order = await OrderInfo.findById(orderId);
      if (order && order.orderStatus === -1) {
        await OrderInfo.updateOne(
          { _id: orderId, orderStatus: -1 },
          { $set: { orderStatus: 4, cancelReason: '支付超时自动取消' } }
        );
        console.log(`🕙 [支付超时] 订单 ${orderId} 已自动取消`);
      }
    } catch (err) {
      console.error(`[Payment Timeout Job Error] orderId: ${orderId}`, err);
    }
    paymentJobMap.delete(idStr);
  });

  paymentJobMap.set(idStr, job);
  console.log(`🕙 支付超时任务已排程: ${orderId}, 将在 ${timeoutDate.toLocaleString()} 检查`);
}

function cancelPaymentTimeoutJob(orderId) {
  const idStr = orderId.toString();
  if (paymentJobMap.has(idStr)) {
    paymentJobMap.get(idStr).cancel();
    paymentJobMap.delete(idStr);
    console.log(`🚫 [支付超时] 订单 ${orderId} 的超时任务已取消`);
  }
}

// 启动时一次性加载
async function refreshJobs(roomId = null, orderId = null, powerOffAt = null) {
	console.log('刷新任务');
	// await devicePowerOffJob.deleteMany({})
	// await devicePowerOffHistory.deleteMany({})
  // console.log(await devicePowerOffHistory.find({}).lean())
  // console.log(await DeviceInfo.find({}).lean())
  if (powerOffAt) {
    await devicePowerOffJob.updateOne(
      { roomId },
      { $set: { powerOffAt } },
    ).catch(err => console.error(`[Job Update Error] roomId: ${roomId}`, err.message))
  }
  
  const docs = await devicePowerOffJob.find({}).lean()
  // 删除已失效的记录
  const now = new Date();
  docs.forEach(async doc => {
    if (doc.powerOffAt < now) {
      let deviceInfo = await devicePowerOffJob.deleteOne({ deviceId: doc.deviceId })
      devicePowerOffHistory.create({ deviceInfo, status: 2 })
      await refreshDeviceState({ roomId: doc.roomId, deviceId: doc.deviceId })
      await refreshDeviceState({ roomId: doc.roomId, deviceId: doc.deviceId })
      await OrderInfo.updateOne({ _id: doc.orderId }, { orderStatus: 3 })
      // 自动结束，标记房间为待保洁
      await RoomInfo.updateOne({ _id: doc.roomId }, { $set: { cleanStatus: 1 } })
    }
    else {
      scheduleOne(doc);
    }
  })

  // 处理待支付订单的自愈/重排程
  const pendingOrders = await OrderInfo.find({ orderStatus: -1 });
  for (const order of pendingOrders) {
    const createdAt = new Date(order.createdAt).getTime();
    const expiresAt = createdAt + 10 * 60 * 1000; // 10分钟超时
    if (Date.now() > expiresAt) {
      await OrderInfo.updateOne(
        { _id: order._id, orderStatus: -1 },
        { $set: { orderStatus: 4, cancelReason: '支付超时自动取消（系统重启检测）' } }
      );
      console.log(`🕙 [系统重启] 订单 ${order._id} 支付已超时，已取消`);
    } else {
      createPaymentTimeoutJob(order._id, expiresAt - Date.now());
    }
  }

  // 启动时同步执行一次巡检自愈
  await autoSyncDeviceState();
}

// 新增记录时调用
async function createJob({modelNumber, powerOffAt, deviceId, orderId, shopId, roomId}) {
  const doc = await devicePowerOffJob.create({modelNumber, powerOffAt, deviceId, orderId, shopId, roomId}).catch(err => {
		console.log('新增记录失败，可能已存在');
    return false
  })
	if (!doc) return false;
  await devicePowerOffHistory.create({ deviceInfo: doc, status: 1 })
  scheduleOne(doc)
  return doc
}

// 删除记录时调用
async function removeJob({roomId, deviceId, modelNumber, orderId}) {
  const doc = await devicePowerOffJob.findOneAndDelete(deviceId).catch(err => {
		console.log('删除记录失败，可能不存在');
    return false
  })
  if (doc) {
    await devicePowerOffHistory.create({ deviceInfo: doc, status: 0 })
    await refreshDeviceState({ roomId, deviceId })
    const job = jobMap.get(deviceId);
    if (job) {
      job.cancel();
      jobMap.delete(deviceId);
    }
  }
}


/**
 * 自动巡检自愈逻辑
 * 检查 state:1 的设备是否有对应订单支持，无则强制关闭
 */
async function autoSyncDeviceState() {
  console.log('🕙 [巡检器] 开始执行每小时设备状态巡检...');
  const now = Date.now();
  try {
    // 找出所有标记为开启的房间
    const rooms = await RoomInfo.find({ "deviceInfo.state": 1 });
    for (const room of rooms) {
      // 检查当前房间是否有正在进行的有效订单 (补充 earlyAccessTime 5分钟防误杀容差)
      const earlyAccessTime = 5 * 60 * 1000;
      const activeOrder = await OrderInfo.findOne({
        roomId: room._id,
        orderStatus: 1,
        "timeInterval.0.timestamp": { $lte: now + earlyAccessTime },
        "timeInterval.1.timestamp": { $gt: now }
      });

      if (!activeOrder) {
        console.warn(`⚠️ [巡检自愈] 房间 "${room.name}" 无有效订单但设备处于开启状态，执行强制关机...`);
        let modified = false;
        const newDeviceInfo = room.deviceInfo.map(device => {
          if (device.state === 1) {
            modified = true;
            // 下发 MQTT 指令
            publish({
              topic: 'server/msg',
              payload: { id: `unmanned-${device.modelNumber}`, msg: 'powerOff' }
            }).catch(e => console.error(`[巡检] MQTT指令发送失败: ${device.modelNumber}`, e));
            
            // 转换为普通对象进行修改，防止 Mongoose 内部状态干扰
            const d = device.toJSON ? device.toJSON() : device;
            return { ...d, state: 0 };
          }
          return device;
        });

        if (modified) {
          await RoomInfo.updateOne(
            { _id: room._id },
            { 
              $set: { 
                deviceInfo: newDeviceInfo,
                cleanStatus: 1 // 标记待保洁
              } 
            }
          );
          console.log(`✅ [巡检自愈] 房间 "${room.name}" 已修正为关闭状态并标记待保洁。`);
        }
      }
    }
  } catch (err) {
    console.error('❌ [巡检器] 执行出错:', err);
  }
  console.log('🕙 [巡检器] 巡检任务执行结束。');
}

// 每小时的 0 分执行一次巡检
schedule.scheduleJob('0 * * * *', autoSyncDeviceState);

module.exports = { createJob, removeJob, refreshJobs, autoSyncDeviceState, createPaymentTimeoutJob, cancelPaymentTimeoutJob }
