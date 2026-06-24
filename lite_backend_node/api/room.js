const RoomInfo = require('../models/RoomInfo')
const OrderInfo = require('../models/OrderInfo')
const ShopInfo = require('../models/ShopInfo')
let { origin } = require('../config/env')
const { publish, aedes, deviceEvents } = require('../config/mqttServer')
const { createJob, removeJob } = require('../config/schedule')
const { sendDeviceMessage } = require('../utils/device')
const { can, ACTIONS, isMerchant, isAdmin } = require('../utils/permissions')
aedes.subscribe('device/msg/#', (packet, done) => {
  console.log('[Bridge] 收到device/msg数据:', packet.payload.toString())
  done()
})

// 监听硬件重连，自动同步状态
deviceEvents.on('device:online', (modelNumber) => {
  syncRoomHardwareState(modelNumber);
})

// setTimeout(()=>{
// 	publish({topic: 'server/msg', payload: {id: "unmanned-ec8f12", msg: "powerOn" }})
// 	setTimeout(()=>{
// 		publish({topic: 'server/msg', payload: {id: "unmanned-ec8f12", msg: "powerOff" }})
// 	}, 5000)
// }, 5000)
// 格式错误提醒
function cleanErrorMessage(err) {
  if (err.name !== 'ValidationError') return err.message;

  const messages = Object.values(err.errors).map(e =>
    e.message.replace(/^[a-zA-Z0-9_.]+:\s*/, '')
  );

  return messages.join('；');
}

const init = async () => {

  // const result = await RoomInfo.updateMany(
  //   { images: { $elemMatch: { origin: { $ne: origin } } } },
  //   [
  //     {
  //       $set: {
  //         images: {
  //           $map: {
  //             input: "$images",
  //             as: "img",
  //             in: {
  //               $mergeObjects: [
  //                 "$$img",
  //                 {
  //                   origin,
  //                   url: {
  //                     $concat: [
  //                       origin,
  //                       "$$img.path"
  //                     ]
  //                   }
  //                 }
  //               ]
  //             }
  //           }
  //         }
  //       }
  //     }
  //   ]
  // )
  // if (result.acknowledged) {
  //   console.log(`✅ 更新room图片地址成功：共匹配 ${result.matchedCount} 条，实际修改 ${result.modifiedCount} 条`);
  // } else {
  //   console.log('❌ 更新room图片地址未被确认');
  // }

  // 二、存量数据大小写规范化 (modelNumber 强制大写)
  // 通过聚合管道或多次更新来处理数组内部的大小写（由于 deviceInfo 是数组，简单的 updateMany 不支持直接 map $toUpper）
  // 简单方案：找出所有可能包含小写 modelNumber 的房间并逐个修复
  const roomsToFix = await RoomInfo.find({ "deviceInfo.modelNumber": /[a-z]/ });
  if (roomsToFix.length > 0) {
    console.log(`🕙 [发现小写ID] 正在规范化 ${roomsToFix.length} 个房间的设备编号...`);
    for (const room of roomsToFix) {
      let modified = false;
      const newDeviceInfo = room.deviceInfo.map(d => {
        const upper = d.modelNumber.toUpperCase();
        if (d.modelNumber !== upper) {
          modified = true;
          return { ...d.toJSON(), modelNumber: upper };
        }
        return d;
      });
      if (modified) {
        await RoomInfo.updateOne({ _id: room._id }, { $set: { deviceInfo: newDeviceInfo } });
      }
    }
    console.log(`✅ [规范化完成] 存量设备 ID 已全部转为大写。`);
  }
}
/**
 * 同 async syncRoomHardwareState (当设备重连时调用)
 * @param {string} modelNumber 
 */
const syncRoomHardwareState = async (modelNumber) => {
  try {
    const upperModelNumber = modelNumber.toUpperCase();
    const now = new Date();
    
    // 查找包含该设备的房间
    const room = await RoomInfo.findOne({ "deviceInfo.modelNumber": upperModelNumber });
    if (!room) return;

    // 查找该房间当前是否有进行中的订单 (状态为 1 且未过期)
    const activeOrder = await OrderInfo.findOne({
        roomId: room._id,
        orderStatus: 1, 
        "timeInterval.1.timestamp": { $gt: now.getTime() }
    });

    if (activeOrder) {
        console.log(`🕙 [状态同步] 设备 ${upperModelNumber} 上线，检测到进行中订单 ${activeOrder.orderNo}，正在下发通电指令...`);
        const remainingSeconds = Math.max(0, Math.floor((activeOrder.timeInterval[1].timestamp - now.getTime()) / 1000));
        await sendDeviceMessage(upperModelNumber, 'powerOn', { duration: remainingSeconds });
    } else {
        console.log(`🕙 [状态同步] 设备 ${upperModelNumber} 上线，无进行中订单，保持静默。`);
    }
  } catch (err) {
    console.error('[Sync Error] 状态同步失败:', err.message);
  }
}

init()
module.exports = {
  syncRoomHardwareState,
  get: {
    // 店铺下设备列表 设备状态 信息等
    async list(ctx, next) {
      let { shopId, page = 0, size = 10, type } = ctx.query
      // 创建人id creatorId

      let queryData = []
      let total = 0

      const yesterday = new Date()
      yesterday.setDate(yesterday.getDate() - 1)
      yesterday.setHours(0, 0, 0, 0) // 设置为昨天的开始时间
      const now = new Date()

      if (type === 'clean') {
        // 直接查询待保洁状态的房间
        total = await RoomInfo.countDocuments({ shopId, cleanStatus: 1 })
        queryData = await RoomInfo.find({
          shopId,
          cleanStatus: 1
        }, { __v: false })
          .skip(page * size)
          .limit(size)
      } else {
        total = await RoomInfo.countDocuments({ shopId })
        queryData = await RoomInfo.find({ shopId }, { __v: false })
          .skip(page * size)
          .limit(size)
      }

      queryData = queryData.map((doc) => doc.toJSON())
      let content = []

      for (let i of queryData) {
        let orderList = await OrderInfo.find(
          {
            roomId: i.id,
            createdAt: {
              $gte: yesterday,
              $lte: now
            },
            orderStatus: { $ne: 4 }
          },
          { __v: false }
        )
        content.push({
          ...i,
          deviceInfo: (i.deviceInfo || []).map(d => ({
            ...d,
            id: d._id || d.id,
            // password: d.password || '',
            state: d.state || 0,
            pwr: d.pwr || 0,
            door: d.door || 0
          })),
          orderList,
          selectedTimeSlots: orderList.map((val) => {
            return [
              val.timeInterval[0],
              val.actualEndInterval[1] || val.timeInterval[1]
            ]
          })
        })
      }
      ctx.body = {
        data: {
          content,
          pagination: {
            page,
            size,
            total
          }
        },
        msg: '查询成功'
      }
    }
  },
  post: {
    // 添加信息
    async insert(ctx, next) {
      if (!await can(ctx.state.user, ACTIONS.ROOM_CREATE, ctx.request.body.shopId)) {
        return (ctx.body = { msg: '无权限新建房间' }) && (ctx.status = 403)
      }
      let { shopId, name, info, hourlyWage, deviceInfo, images, discountRate } =
        ctx.request.body
      if (deviceInfo && Array.isArray(deviceInfo)) {
        deviceInfo = deviceInfo.map(d => ({
          ...d,
          modelNumber: d.modelNumber ? d.modelNumber.trim().toUpperCase() : ''
        }))
      }
      // 创建人id creatorId
      let content = new RoomInfo({
        creatorId: ctx.state.user.id,
        shopId,
        name,
        info,
        hourlyWage,
        deviceInfo,
        images,
        discountRate
      })
      let err = content.validateSync()
      if (err) return (ctx.body = { msg: err.message }) && (ctx.status = 500)
      result = await content.save().catch((err) => console.log(err))
      // queryData = await Point.find()
      ctx.body = {
        data: {
          result
          // queryData
        },
        msg: '添加成功'
      }
    },
    // 更新店铺下 设备状态 每小时费用￥ 等
    async updateData(ctx, next) {
      let {
        shopId,
        id,
        name,
        info,
        hourlyWage,
        deviceInfo,
        images,
        discountRate,
        cleanStatus
      } = ctx.request.body
      if (deviceInfo && Array.isArray(deviceInfo)) {
        deviceInfo = deviceInfo.map(d => ({
          ...d,
          modelNumber: d.modelNumber ? d.modelNumber.trim().toUpperCase() : ''
        }))
      }
      // 创建人id creatorId
      let queryData = await RoomInfo.findOne({ _id: id })
      if (!queryData || !queryData.id)
        return (
          (ctx.body = { msg: `未找到 ID 为 ${id} 的房间` }) &&
          (ctx.status = 500)
        )
      // 权限检查
      if (!await can(ctx.state.user, ACTIONS.ROOM_UPDATE, shopId)) {
        return (ctx.body = { msg: '无权限修改该店铺的房间' }) && (ctx.status = 403)
      }

      let updatedInfo = null
      try {
        updatedInfo = await RoomInfo.updateOne(
          { _id: id },
          {
            $set: {
              name,
              info,
              hourlyWage,
              deviceInfo,
              images,
              images,
              discountRate,
              cleanStatus
            }
          },
          {
            runValidators: true,
            context: 'query'
          }
        )
      } catch (err) {
        (ctx.body = { msg: cleanErrorMessage(err) || '修改失败' }) && (ctx.status = 500)
      }

      if (updatedInfo.matchedCount || updatedInfo.upsertedCount) ctx.body = { msg: '修改成功' }
    },

    // 删除设备
    async delete(ctx, next) {
      // deleteOne
      let { modelNumber, shopId } = ctx.request.body
      let queryData = await RoomInfo.findOne({ modelNumber, shopId })
      if (!queryData.modelNumber)
        return (
          (ctx.body = { msg: `${modelNumber} 未找到该设备` }) &&
          (ctx.status = 500)
        )

      const shop = await ShopInfo.findOne({ _id: shopId })
      if (!await can(ctx.state.user, ACTIONS.ROOM_DELETE, shopId, shop)) {
        return (ctx.body = { msg: '无权限删除该店铺的房间' }) && (ctx.status = 403)
      }

      let deleteInfo = await RoomInfo.delete({ modelNumber, shopId })
      if (deleteInfo.matchedCount || deleteInfo.upsertedCount)
        ctx.body = { msg: '删除成功' }
      else (ctx.body = { msg: '删除失败' }) && (ctx.status = 500)
    },
    async detail(ctx, next) {
      let { id, refresh } = ctx.request.body
      if (!id) return (ctx.body = { msg: '请输入房间id' }) && (ctx.status = 500)
      
      let queryData = await RoomInfo.findOne({ _id: id }, { __v: false }).catch(
        (err) => (ctx.body = { msg: err.message }) && (ctx.status = 500)
      )
      if (!queryData) return (ctx.body = { msg: '未找到房间' }) && (ctx.status = 404)

      // 如果需要刷新，向所有绑定的硬件发送查询指令
      if (refresh && queryData.deviceInfo && queryData.deviceInfo.length > 0) {
        const refreshPromises = queryData.deviceInfo.map(device => 
          sendDeviceMessage(device.modelNumber, 'queryStatus')
        );
        // 并发发送查询，等待结果（或者超时）
        await Promise.all(refreshPromises);
        
        // 重新从数据库获取最新数据（因为 sendDeviceMessage 成功后，
        // 硬件的回复通常会被 mqttServer.js 处理并更新到数据库）
        queryData = await RoomInfo.findOne({ _id: id }, { __v: false })
      }

      queryData = queryData.toJSON()
      const yesterday = new Date()
      yesterday.setDate(yesterday.getDate() - 1)
      yesterday.setHours(0, 0, 0, 0)
      const now = new Date()
      let orderList = await OrderInfo.find(
        {
          roomId: queryData.id,
          // 待优化 使用timeInterval[1]中的timestamp作为筛选依据，判断是否包含从现在到未来8天的时间内的订单
          createdAt: {
            $gte: yesterday,
            $lte: now
          },
          orderStatus: { $ne: 4 }
        },
        { __v: false }
      )
      
      // 获取店铺信息以获取保洁时间
      let shopInfo = await ShopInfo.findOne({ _id: queryData.shopId }, { cleanerStartTime: 1, cleanerEndTime: 1 })
      
      ctx.body = {
        data: {
          content: {
            ...queryData,
            deviceInfo: (queryData.deviceInfo || []).map(d => ({
              ...d,
              id: d._id || d.id,
              password: d.password || '',
              state: d.state || 0,
              pwr: d.pwr || 0,
              door: d.door || 0,
              lastSeen: d.lastSeen || null
            })),
            orderList,
            selectedTimeSlots: orderList.map((val) => {
              return [
                val.timeInterval[0],
                val.actualEndInterval[1] || val.timeInterval[1]
              ]
            }),
            // 添加保洁时间
            cleanerStartTime: shopInfo?.cleanerStartTime || '08:00',
            cleanerEndTime: shopInfo?.cleanerEndTime || '18:00'
          }
        },
        msg: '查询成功'
      }
    },
    async powerOn(ctx, next) {
      let { id, orderId } = ctx.request.body
      if (!id) return (ctx.body = { msg: '请输入房间id' }) && (ctx.status = 500)
      let roomInfo = await RoomInfo.findOne({ _id: id })
      if (!roomInfo || !roomInfo.id)
        return (
          (ctx.body = { msg: `未找到该房间` }) &&
          (ctx.status = 500)
        )



      // 严格模式：检查远程开门权限或保洁提交权限（can 函数内部会自动处理商家/管理员逻辑）
      const hasStaffAccess = await can(ctx.state.user, ACTIONS.DEVICE_OPEN_DOOR, roomInfo.shopId) || 
                             await can(ctx.state.user, ACTIONS.CLEAN_SUBMIT, roomInfo.shopId);

      let orderInfo = null
      if (!hasStaffAccess) {
        // 如果没有管理权限，检查是否为当前有效的订单用户
        orderInfo = await OrderInfo.findOne(
          { _id: orderId },
          { __v: false }
        ).catch((err) => (ctx.body = { msg: err.message }) && (ctx.status = 500))
        if (!orderInfo) return (ctx.body = { msg: '未找到相关订单' }) && (ctx.status = 404)
        orderInfo = orderInfo.toJSON()
        let now = new Date().getTime()
        // 允许提前5分钟开门
        const earlyAccessTime = 5 * 60 * 1000; // 5分钟 = 300000毫秒
        if (
          !(
            orderInfo.timeInterval[1].timestamp > now &&
            orderInfo.timeInterval[0].timestamp - earlyAccessTime < now
          )
        )
          return (
            (ctx.body = { msg: '当前时间不在订单时间段内，最多可提前5分钟开门' }) && (ctx.status = 500)
          )
      }

      let deviceInfo = [...roomInfo.deviceInfo]
      for (let i of deviceInfo) {
        if (orderId && orderInfo) {
          createJob({
            orderId,
            modelNumber: i.modelNumber,
            powerOffAt: new Date(orderInfo.timeInterval[1].timestamp),
            deviceId: i._id.toString(),
            shopId: roomInfo.shopId,
            roomId: roomInfo.id
          })
        }
        let res = await sendDeviceMessage(i.modelNumber, 'powerOn')
        if (res) {
          i.state = 1;
          i.pwr = 1;
          i.door = 1;
        }
        else return (ctx.body = { msg: '失败' }) && (ctx.status = 500)
      }
      let updatedInfo = await RoomInfo.updateOne(
        { _id: id },
        {
          $set: {
            deviceInfo
          }
        }
      )
      if (updatedInfo.matchedCount || updatedInfo.upsertedCount)
        ctx.body = { msg: '成功' }
      else (ctx.body = { msg: '失败' }) && (ctx.status = 500)
    },
    async powerOff(ctx, next) {
      let { id, orderId } = ctx.request.body
      if (!id) return (ctx.body = { msg: '请输入房间id' }) && (ctx.status = 500)
      let roomInfo = await RoomInfo.findOne({ _id: id })
      if (!roomInfo || !roomInfo.id)
        return (
          (ctx.body = { msg: `未找到该房间` }) &&
          (ctx.status = 500)
        )

      const shop = await ShopInfo.findOne({ _id: roomInfo.shopId })

      // 严格模式：检查远程开门权限或保洁提交权限
      const hasStaffAccess = await can(ctx.state.user, ACTIONS.DEVICE_OPEN_DOOR, roomInfo.shopId, shop) || 
                             await can(ctx.state.user, ACTIONS.CLEAN_SUBMIT, roomInfo.shopId, shop);

      if (!hasStaffAccess) {
        let orderInfo = await OrderInfo.findOne(
          { _id: orderId },
          { __v: false }
        ).catch((err) => (ctx.body = { msg: err.message }) && (ctx.status = 500))
        if (!orderInfo) return (ctx.body = { msg: '未找到相关订单' }) && (ctx.status = 404)
        orderInfo = orderInfo.toJSON()
        let now = new Date().getTime()
        if (
          !(
            orderInfo.timeInterval[1].timestamp > now &&
            orderInfo.timeInterval[0].timestamp < now
          )
        )
          return (
            (ctx.body = { msg: '当前时间不在订单时间段内' }) && (ctx.status = 500)
          )
      }
      let deviceInfo = [...roomInfo.deviceInfo]
      for (let i of deviceInfo) {
        removeJob({
          orderId,
          deviceId: i._id.toString(),
          modelNumber: i.modelNumber
        })
        let res = await sendDeviceMessage(i.modelNumber, 'powerOff')
        if (res) {
          i.state = 0;
          i.pwr = 0;
          i.door = 0;
        }
        else return (ctx.body = { msg: '失败' }) && (ctx.status = 500)
      }
      let updatedInfo = await RoomInfo.updateOne(
        { _id: id },
        {
          $set: {
            deviceInfo
          }
        }
      )
      if (updatedInfo.matchedCount || updatedInfo.upsertedCount)
        ctx.body = { msg: '成功' }
      else (ctx.body = { msg: '失败' }) && (ctx.status = 500)
    },
    async openDoor(ctx, next) {
      let { id } = ctx.request.body
      if (!id) return (ctx.body = { msg: '请输入房间id' }) && (ctx.status = 500)
      
      let roomInfo = await RoomInfo.findOne({ _id: id })
      if (!roomInfo || !roomInfo.id)
        return (
          (ctx.body = { msg: `未找到该房间` }) &&
          (ctx.status = 500)
        )

      // 越权防范校验：先检查身份权限，再检查订单
      // 严格模式：检查远程开门权限或保洁提交权限
      const hasStaffAccess = await can(ctx.state.user, ACTIONS.DEVICE_OPEN_DOOR, roomInfo.shopId) || 
                             await can(ctx.state.user, ACTIONS.CLEAN_SUBMIT, roomInfo.shopId);

      if (!hasStaffAccess) {
          let now = new Date().getTime();
          let earlyAccessTime = 5 * 60 * 1000;
          const OrderInfo = require('../models/OrderInfo');
          let activeOrder = await OrderInfo.findOne({
              userId: ctx.state.user.id,
              roomId: id,
              orderStatus: { $in: [0, 1] },
              "timeInterval.0.timestamp": { $lte: now + earlyAccessTime },
              "timeInterval.1.timestamp": { $gte: now } 
          });
          if (!activeOrder) {
              return (ctx.body = { msg: '无权限操作：当前未找到您可以进出该房间的有效订单' }) && (ctx.status = 403)
          }
      }

      let deviceInfo = roomInfo.deviceInfo || []
      let successCount = 0
      
      // 1. 判断是否为商家或管理员
      const isManager = isMerchant(ctx.state.user) || isAdmin(ctx.state.user)
      
      let actionMessage = 'openDoor'
      let extraData = {}
      let shouldPowerOn = false // 商家是否需要同时通电

      if (isManager) {
        // 商家/管理员：不仅要开门(脉冲)，还要上电
        shouldPowerOn = true
      } else {
        // 检查是否有有效订单（普通用户）
        let now = new Date().getTime()
        let earlyAccessTime = 5 * 60 * 1000
        const OrderInfo = require('../models/OrderInfo')
        let activeOrder = await OrderInfo.findOne({
            userId: ctx.state.user.id,
            roomId: id,
            orderStatus: { $in: [0, 1] },
            "timeInterval.0.timestamp": { $lte: now + earlyAccessTime },
            "timeInterval.1.timestamp": { $gte: now } 
        })

        if (activeOrder) {
          // 普通用户：上电开门，并同步订单剩余秒数
          shouldPowerOn = true
          let remainingSeconds = Math.max(0, Math.floor((activeOrder.timeInterval[1].timestamp - now) / 1000))
          extraData = { duration: remainingSeconds }
          console.log(`[User] 普通用户开门，同步订单时长: ${remainingSeconds}秒`)
        } else {
          // 既不是管理也不是用户，但通过了之前的 hasAccess 校验，说明是保洁/店员
          console.log(`[Staff] 保洁/店员开门，仅执行10秒脉冲`)
        }
      }

      for (let i of deviceInfo) {
        // 1. 先发送真实的开门指令（触发 10 秒脉冲）
        let resDoor = await sendDeviceMessage(i.modelNumber, 'openDoor')
        if (resDoor) successCount++
        
        // 2. 如果是商家或有效用户，追加发送上电指令
        if (shouldPowerOn) {
          await sendDeviceMessage(i.modelNumber, 'powerOn', extraData)
        }
      }
      
      if (successCount > 0) ctx.body = { msg: shouldPowerOn ? '开门并上电成功' : '开门成功(仅门锁)' }
      else (ctx.body = { msg: '操作失败' }) && (ctx.status = 500)
    },
    async upgrade(ctx, next) {
      let { id } = ctx.request.body
      if (!id) return (ctx.body = { msg: '请输入房间id' }) && (ctx.status = 500)
      
      let roomInfo = await RoomInfo.findOne({ _id: id })
      if (!roomInfo || !roomInfo.id) return (ctx.body = { msg: `未找到该房间` }) && (ctx.status = 500)

      // 权限检查
      const shop = await ShopInfo.findOne({ _id: roomInfo.shopId })

      // 权限检查：仅限拥有升级权限的人员（通常为商家或管理员）
      if (!await can(ctx.state.user, ACTIONS.DEVICE_UPGRADE, roomInfo.shopId, shop)) {
        return (ctx.body = { msg: '无权限升级设备' }) && (ctx.status = 403)
      }

      let deviceInfo = roomInfo.deviceInfo || []
      let successCount = 0
      
      // 固件下载地址
      const env = require('../config/env')
      let url = env.OTA_FIRMWARE_URL
      
      for (let i of deviceInfo) {
        let res = await sendDeviceMessage(i.modelNumber, 'upgrade', { url })
        if (res) successCount++
      }
      
      if (successCount > 0) ctx.body = { msg: '升级指令已下发' }
      else (ctx.body = { msg: '设备离线或下发失败' }) && (ctx.status = 500)
    }
    // // 店铺下设备状态
    // async status (ctx, next) {
    //   let { shopId } = ctx.request.body
    //   // 创建人id creatorId
    //   let content = new RoomInfo.find({ shopId })

    //   if (err) return (ctx.body = { msg: err.message }) && (ctx.status = 500)
    //   ctx.body = {
    //     data: {
    //       content
    //     },
    //     msg: '查询成功',
    //   }
    // },
    // // 更新店铺下设备状态
    // async updateStatus (ctx, next) {
    //   let { modelNumber, state } = ctx.request.body
    //   // 创建人id creatorId
    //   let updatedInfo = await RoomInfo.updateOne({ modelNumber }, {
    //     $set: { state }
    //   },{ upsert:true })
    //   if (updatedInfo.matchedCount || updatedInfo.upsertedCount) ctx.body = { msg: '修改成功' }
    //   else (ctx.body = { msg: '修改失败' }) && (ctx.status = 500)
    // },
  }
}
