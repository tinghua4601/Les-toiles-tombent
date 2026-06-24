
const User = require('../models/User')
const RoomInfo = require('../models/RoomInfo')
const OrderInfo = require('../models/OrderInfo')
const ShopInfo = require('../models/ShopInfo')
const { createJob, removeJob, refreshJobs, createPaymentTimeoutJob, cancelPaymentTimeoutJob } = require('../config/schedule')
const { publish, aedes } = require('../config/mqttServer')
const { sendDeviceMessage } = require('../utils/device')
const wechatpay = require('../config/wechatpay')
const log = require('../config/logger').createLogger('OrderAPI')
let calculateTimeDifference = (start, end) => {
  let startMs = start.timestamp || new Date(start.year, start.month - 1, start.date, start.hour || 0, start.minute || 0).getTime();
  let endMs = end.timestamp || new Date(end.year, end.month - 1, end.date, end.hour || 0, end.minute || 0).getTime();
  let diffMs = endMs - startMs;
  if (diffMs < 0) {
    // 仅当只有时间没有日期时，跨天逻辑才有意义
    if (!start.timestamp && !end.timestamp) {
        diffMs += 24 * 60 * 60 * 1000;
    }
  }
  return Math.ceil(diffMs / (1000 * 60));
}

async function processMultiRefund(orderInfo, shopInfo, totalRefundAmount, reason) {
  let totalRenewalsFee = 0;
  let transactions = [];
  if (orderInfo.renewals && orderInfo.renewals.length > 0) {
    orderInfo.renewals.forEach(r => {
      if (r.addedFee > 0 && r.transactionId) {
        transactions.push({ outTradeNo: r.orderNo, total: r.addedFee });
        totalRenewalsFee += r.addedFee;
      }
    });
  }
  
  let originalPaidAmount = Number((orderInfo.payableAmount - totalRenewalsFee).toFixed(2));
  if (originalPaidAmount > 0 && orderInfo.transactionId) {
    transactions.unshift({ outTradeNo: orderInfo.orderNo, total: originalPaidAmount });
  }

  let pastRefund = orderInfo.refundAmount || 0;
  for (let t of transactions) {
    if (pastRefund >= t.total) {
      t.available = 0;
      pastRefund = Number((pastRefund - t.total).toFixed(2));
    } else {
      t.available = Number((t.total - pastRefund).toFixed(2));
      pastRefund = 0;
    }
  }

  let amountToRefund = totalRefundAmount;
  let lastRefundResult = null;
  
  for (let t of transactions) {
    if (amountToRefund <= 0) break;
    if (t.available <= 0) continue;

    let currentRefund = Number(Math.min(amountToRefund, t.available).toFixed(2));
    
    lastRefundResult = await wechatpay.createRefund(
      shopInfo.mchId,
      t.outTradeNo,
      currentRefund,
      t.total,
      undefined,
      reason
    );
    
    amountToRefund = Number((amountToRefund - currentRefund).toFixed(2));
  }

  if (!lastRefundResult && totalRefundAmount > 0) {
    throw new Error('可退款金额不足或找不到对应的支付交易记录');
  }

  return lastRefundResult;
}

let getOrderNo = () => {
  let timestamp = Date.now().toString()
  let randomNum = Math.floor(Math.random() * 1000)
  return timestamp.slice(-9) + randomNum.toString().padStart(3, '0')
}
let timeIntervalStructure = date => {
  let obj = {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    date: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
    timestamp: date.getTime(),
  }
  obj['time'] = `${obj.year}/${obj.month}/${obj.date} ${obj.hour}:${String(obj.minute).padStart(2, '0')}`
  return obj
}

class Mutex {
  constructor() { this.queue = []; this.locked = false; }
  lock() { return new Promise(resolve => { if (this.locked) this.queue.push(resolve); else { this.locked = true; resolve(); } }); }
  unlock() { if (this.queue.length > 0) this.queue.shift()(); else this.locked = false; }
}
const roomLocks = new Map();
const acquireLock = async (roomId) => { if (!roomLocks.has(roomId)) roomLocks.set(roomId, new Mutex()); await roomLocks.get(roomId).lock(); }
const releaseLock = (roomId) => { if (roomLocks.has(roomId)) { roomLocks.get(roomId).unlock(); if (!roomLocks.get(roomId).locked) roomLocks.delete(roomId); } }

module.exports = {
  get: {
    async list(ctx, next) {
      // await OrderInfo.deleteMany({});
      let { page = 0, size = 10 } = ctx.query
      page = parseInt(page) || 0
      size = parseInt(size) || 10
      
      const total = await OrderInfo.countDocuments({ userId: ctx.state.user.id });
      let queryData = await OrderInfo.find({ userId: ctx.state.user.id }, { __v: false }).sort({ createdAt: -1 }).skip(page * size).limit(size) || []
      let content = []
      for (let i of queryData) {
        try {
          i = i.toJSON()
          if (!i.roomId) continue
          let now = new Date().getTime()
          // 待支付订单：主动查微信支付状态做兜底
          if (i.orderStatus == -1 && i.orderNo && i.shopId) {
            try {
              let shop = await ShopInfo.findOne({ _id: i.shopId })
              if (shop && shop.mchId) {
                const payResult = await wechatpay.queryOrder(shop.mchId, i.orderNo)
                if (payResult && payResult.trade_state === 'SUCCESS') {
                  await OrderInfo.updateOne({ _id: i.id, orderStatus: -1 }, {
                    $set: {
                      orderStatus: 0,
                      transactionId: payResult.transaction_id,
                      paidAt: payResult.success_time ? new Date(payResult.success_time) : new Date(),
                    }
                  })
                  i.orderStatus = 0
                  cancelPaymentTimeoutJob(i.id)
                } else if (payResult && (payResult.trade_state === 'CLOSED' || payResult.trade_state === 'PAYERROR')) {
                  await OrderInfo.updateOne({ _id: i.id, orderStatus: -1 }, {
                    $set: { orderStatus: 4, cancelReason: '支付失败或已关闭' }
                  })
                  i.orderStatus = 4
                  cancelPaymentTimeoutJob(i.id)
                }
              }
            } catch (err) {
              log.warn(`查询订单 ${i.orderNo} 支付状态失败:`, err.message)
            }
          }
          // 检查 pendingRenewals 是否已支付做兜底
          if (i.pendingRenewals && i.pendingRenewals.length > 0 && i.shopId) {
            let shop = await ShopInfo.findOne({ _id: i.shopId })
            if (shop && shop.mchId) {
              for (const pr of i.pendingRenewals) {
                try {
                  const payResult = await wechatpay.queryOrder(shop.mchId, pr.orderNo)
                  if (payResult && payResult.trade_state === 'SUCCESS') {
                    // 处理续费支付成功
                    const currentEndTime = pr.timeInterval[1].timestamp;
                    const newEndTime = Math.max(i.timeInterval[1].timestamp, currentEndTime);
                    const endInterval = currentEndTime === newEndTime ? pr.timeInterval[1] : i.timeInterval[1];
                    const newTimeInterval = [i.timeInterval[0], endInterval];
                    pr.paidAt = payResult.success_time ? new Date(payResult.success_time) : new Date();
                    pr.transactionId = payResult.transaction_id;

                    await OrderInfo.updateOne({ _id: i.id }, {
                      $set: { timeInterval: newTimeInterval },
                      $pull: { pendingRenewals: { orderNo: pr.orderNo } },
                      $push: { renewals: pr },
                      $inc: { totalMinutes: pr.addedMinutes, payableAmount: pr.addedFee }
                    });
                    refreshJobs(i.roomId, i.id, new Date(newEndTime));
                    
                    if (i.orderStatus === 1) {
                      const remainingSeconds = Math.max(0, Math.floor((newEndTime - now) / 1000));
                      let room = await RoomInfo.findOne({ _id: i.roomId })
                      if (room && room.deviceInfo) {
                        for (const d of room.deviceInfo) {
                          await sendDeviceMessage(d.modelNumber, 'powerOn', { duration: remainingSeconds });
                        }
                      }
                    }
                    i.timeInterval = newTimeInterval;
                  }
                } catch (err) {
                  log.warn(`查询续费单 ${pr.orderNo} 支付状态失败:`, err.message)
                }
              }
            }
          }
          // 5 超时未到 (如果是待开始且结束时间已过)
          if (i.orderStatus == 0 && Array.isArray(i.timeInterval) && i.timeInterval.length >= 2 && i.timeInterval[1].timestamp < now) {
            await OrderInfo.updateOne({ _id: i.id, orderStatus: 0 }, { $set: { orderStatus: 5 } })
            i.orderStatus = 5
          }
          // 3 已结束 (如果是进行中且结束时间已过)
          if (i.orderStatus == 1 && Array.isArray(i.timeInterval) && i.timeInterval.length >= 2 && i.timeInterval[1].timestamp < now) {
            await OrderInfo.updateOne({ _id: i.id, orderStatus: 1 }, { $set: { orderStatus: 3 } })
            i.orderStatus = 3
            // 同时标记房间为待保洁
            await RoomInfo.updateOne({ _id: i.roomId }, { $set: { cleanStatus: 1 } })
          }
          let shopInfo = i.shopId ? await ShopInfo.findOne({ _id: i.shopId }, { __v: false }) : null
          let roomInfo = i.roomId ? await RoomInfo.findOne({ _id: i.roomId }, { __v: false }) : null
          content.push({
            ...i,
            shopInfo,
            roomInfo
          })
        } catch (itemErr) {
          log.error(`处理订单 ${i?.id} 失败:`, itemErr.message)
        }
      }
      ctx.body = {
        data: {
          content,
          total
        },
        msg: '查询成功',
      }
    },
    async shopList(ctx, next) {
      let { shopId, startDate, endDate, orderStatus, page = 0, size = 10 } = ctx.query
      if (!shopId) return (ctx.body = { msg: '请输入店铺ID' }) && (ctx.status = 400)

      // 校验权限
      let shopInfo = await ShopInfo.findOne({ _id: shopId })
      if (!shopInfo) return (ctx.body = { msg: '店铺不存在' }) && (ctx.status = 404)
      const { can, ACTIONS } = require('../utils/permissions')
      if (!await can(ctx.state.user, ACTIONS.SHOP_VIEW_ORDERS, shopId, shopInfo)) {
        return (ctx.body = { msg: '无权查看该店铺订单' }) && (ctx.status = 403)
      }

      let query = { shopId }

      // 日期过滤 (按预定开始时间)
      if (startDate || endDate) {
        query['timeInterval.0.timestamp'] = {}
        if (startDate) query['timeInterval.0.timestamp'].$gte = Number(startDate)
        if (endDate) query['timeInterval.0.timestamp'].$lte = Number(endDate)
      }

      if (orderStatus !== undefined && orderStatus !== '' && orderStatus != -1) {
        query.orderStatus = orderStatus
      }

      const total = await OrderInfo.countDocuments(query);

      // 计算过滤后的总金额和总退款金额
      const amountResult = await OrderInfo.aggregate([
        { $match: query },
        { 
          $group: { 
            _id: null, 
            totalAmount: { $sum: { $ifNull: ["$payableAmount", 0] } },
            totalRefundAmount: { $sum: { $ifNull: ["$refundAmount", 0] } }
          } 
        }
      ])
      
      const totalAmount = amountResult.length > 0 ? Number(amountResult[0].totalAmount.toFixed(2)) : 0
      const totalRefundAmount = amountResult.length > 0 ? Number(amountResult[0].totalRefundAmount.toFixed(2)) : 0

      page = parseInt(page) || 0
      size = parseInt(size) || 10
      let queryData = await OrderInfo.find(query, { __v: false }).sort({ createdAt: -1 }).skip(page * size).limit(size) || []

      let content = []
      for (let i of queryData) {
        i = i.toJSON()
        if (!i.roomId) continue
        let now = new Date().getTime()
        // 自动更新状态逻辑同步
        if (i.orderStatus == 0 && Array.isArray(i.timeInterval) && i.timeInterval.length >= 2 && i.timeInterval[1].timestamp < now) {
          await OrderInfo.updateOne({ _id: i.id, orderStatus: 0 }, { $set: { orderStatus: 5 } })
          i.orderStatus = 5
        }
        if (i.orderStatus == 1 && Array.isArray(i.timeInterval) && i.timeInterval.length >= 2 && i.timeInterval[1].timestamp < now) {
          await OrderInfo.updateOne({ _id: i.id, orderStatus: 1 }, { $set: { orderStatus: 3 } })
          i.orderStatus = 3
          await RoomInfo.updateOne({ _id: i.roomId }, { $set: { cleanStatus: 1 } })
        }

        let roomInfo = await RoomInfo.findOne({ _id: i.roomId }, { name: 1, modelNumber: 1 })
        let userInfo = await User.findOne({ _id: i.userId }, { username: 1, phone: 1, name: 1 })
        content.push({
          ...i,
          roomInfo,
          userInfo
        })
      }
      ctx.body = {
        data: {
          content,
          total,
          totalAmount,
          totalRefundAmount
        },
        msg: '查询成功',
      }
    },
  },
  post: {
    async create(ctx, next) {
      /**
       * @swagger
       * /order/creation:
       *   post:
       *     description: 订单创建
       *     tags: []
       *     produces:
       *       - application/json
       *     parameters:
       * 			- roomId: 房间ID
       *      - timeInterval: 时间段
       */
      let { timeInterval, roomId } = ctx.request.body
      await acquireLock(roomId || 'unassigned')
      try {
        let currentStart = timeInterval[0].timestamp
        let currentEnd = timeInterval[1].timestamp

        // 检查时间冲突 - 标准交集算法：(已有开始 < 新结束) AND (已有结束 > 新开始)
        const conflictOrder = await OrderInfo.findOne({
          roomId,
          orderStatus: { $in: [-1, 0, 1] },
          "timeInterval.0.timestamp": { $lte: currentEnd },
          "timeInterval.1.timestamp": { $gte: currentStart }
        })

        if (conflictOrder) {
          return (ctx.body = { msg: '预定时间与已有订单冲突' }) && (ctx.status = 500)
        }
        let roomInfo = await RoomInfo.findOne({ _id: roomId }, { __v: false }).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
        let totalMinutes = calculateTimeDifference(timeInterval[0], timeInterval[1])
        let content = new OrderInfo({
          timeInterval,
          userId: ctx.state.user.id,
          shopId: roomInfo.shopId,
          roomId: roomInfo.id,
          orderNo: getOrderNo(),
          totalMinutes,

          originalAmount: Number((totalMinutes / 60 * roomInfo.hourlyWage).toFixed(2)),
          discountRate: roomInfo.discountRate,
          payableAmount: Number((totalMinutes / 60 * roomInfo.hourlyWage * (roomInfo.discountRate)).toFixed(2)),
        })

        // 商家自用免费逻辑
        let shopInfo = await ShopInfo.findOne({ _id: roomInfo.shopId })
        if (shopInfo.userId === ctx.state.user.id || roomInfo.creatorId === ctx.state.user.id) {
          content.payableAmount = 0
          content.originalAmount = 0
          content.discountRate = 0
        }
        let err = content.validateSync()
        if (err) return (ctx.body = { msg: err.message }) && (ctx.status = 500)

        // 微信支付逻辑
        let paymentParams = null;
        if (content.payableAmount > 0) {
          try {
            const user = await User.findById(ctx.state.user.id);
            const shop = await ShopInfo.findById(roomInfo.shopId);

            if (!shop.mchId) {
              log.error(`店铺 ${shop.shopName} 未配置商户号，无法发起支付`);
              // 如果没配置商户号且金额大于0，暂时允许下单但标记为待支付，或者报错
              // 这里选择报错以防资损
              return (ctx.body = { msg: '该店铺暂未开启在线支付' }) && (ctx.status = 500);
            }

            if (!user.openid) {
              log.error(`用户 ${user.phone} 缺少 openid，无法发起支付`);
              return (ctx.body = { msg: '支付失败：请重新登录以同步微信授权' }) && (ctx.status = 500);
            }

            // 设置状态为待支付
            content.orderStatus = -1;

            // 调用微信支付下单
            const payData = await wechatpay.createJSAPIOrder(
              shop.mchId,
              user.openid,
              `预定房间-${roomInfo.name}`,
              content.orderNo,
              content.payableAmount * 100 // 转为分
            );

            if (payData && payData.prepay_id) {
              content.prepayId = payData.prepay_id;
              // 生成前端调起支付参数
              paymentParams = await wechatpay.buildPayParams(shop.mchId, payData.prepay_id);
            }
          } catch (payErr) {
            log.error('微信支付下单失败:', payErr.message);
            return (ctx.body = { msg: '发起支付失败: ' + (payErr.response?.data?.message || payErr.message) }) && (ctx.status = 500);
          }
        }

        result = await content.save().catch((err) => console.log(err))

        // 如果是待支付订单，启动超时自动取消倒计时
        if (result && result.orderStatus === -1) {
          createPaymentTimeoutJob(result._id, 10 * 60 * 1000); // 10分钟超时
        }

        ctx.body = {
          data: {
            result,
            paymentParams // 将支付参数传给前端
          },
          msg: content.payableAmount > 0 ? '订单已创建，请支付' : '添加成功',
        }
      } finally { releaseLock(roomId || 'unassigned'); }
    },
    async renew(ctx, next) {
      let { orderId, roomId, addedMinutes } = ctx.request.body
      await acquireLock(roomId || 'unassigned')
      try {
        if (!orderId) return (ctx.body = { msg: '请输入订单id' }) && (ctx.status = 500)
        let orderInfo = await OrderInfo.findOne({ _id: orderId }, { __v: false }).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
        if (!orderInfo) return (ctx.body = { msg: '订单不存在' }) && (ctx.status = 404)
        
        let targetRoomId = roomId || orderInfo.roomId
        let roomInfo = await RoomInfo.findOne({ _id: targetRoomId }, { __v: false }).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
        
        if (!addedMinutes || addedMinutes <= 0) return (ctx.body = { msg: '请提供有效的续订时长' }) && (ctx.status = 400);

        // 由后端完全主导计算新的结束时间
        let currentEnd = orderInfo.timeInterval[1].timestamp
        let newEndMs = currentEnd + addedMinutes * 60 * 1000
        let newEndObj = new Date(newEndMs)
        
        let newEndInterval = {
          year: newEndObj.getFullYear(),
          month: newEndObj.getMonth() + 1,
          date: newEndObj.getDate(),
          hour: newEndObj.getHours(),
          minute: newEndObj.getMinutes(),
          timestamp: newEndMs,
        }
        newEndInterval.time = `${newEndInterval.year}/${newEndInterval.month}/${newEndInterval.date} ${newEndInterval.hour}:${String(newEndInterval.minute).padStart(2, '0')}`;
        
        // 覆盖前端传入的 timeInterval（如果有）
        timeInterval = [orderInfo.timeInterval[1], newEndInterval];

        let currentStart = orderInfo.timeInterval[0].timestamp
        let checkEnd = timeInterval[1].timestamp

        // 检查时间冲突
        const conflictOrder = await OrderInfo.findOne({
          _id: { $ne: orderId },
          roomId: targetRoomId.toString(),
          orderStatus: { $in: [0, 1] },
          "timeInterval.0.timestamp": { $lte: checkEnd },
          "timeInterval.1.timestamp": { $gte: currentStart }
        })

        if (conflictOrder) {
          return (ctx.body = { msg: '续费时间与已有订单冲突' }) && (ctx.status = 500)
        }
        
        let totalMinutes = addedMinutes
        let renewals = orderInfo.renewals || []
        let addedFee = Number((totalMinutes / 60 * roomInfo.hourlyWage * (roomInfo.discountRate)).toFixed(2))

        // 商家自用免费逻辑
        let shopInfo = await ShopInfo.findOne({ _id: roomInfo.shopId })
        let isOwner = shopInfo.userId === ctx.state.user.id || roomInfo.creatorId === ctx.state.user.id
        if (isOwner) {
          addedFee = 0
        }

        let pendingRenewals = orderInfo.pendingRenewals || []
        let maxR = 0;
        [...renewals, ...pendingRenewals].forEach(r => {
          if (r.orderNo && r.orderNo.includes('R')) {
            const num = parseInt(r.orderNo.split('R')[1]) || 0;
            if (num > maxR) maxR = num;
          }
        });
        const renewalOrderNo = `${orderInfo.orderNo}R${maxR + 1}`
        let paymentParams = null

        if (addedFee > 0) {
          try {
            const user = await User.findById(ctx.state.user.id);
            if (!shopInfo.mchId) return (ctx.body = { msg: '该店铺暂未开启在线支付' }) && (ctx.status = 500);
            if (!user.openid) return (ctx.body = { msg: '支付失败：请重新登录以同步微信授权' }) && (ctx.status = 500);

            const payData = await wechatpay.createJSAPIOrder(
              shopInfo.mchId,
              user.openid,
              `续费房间-${roomInfo.name}`,
              renewalOrderNo,
              Math.round(addedFee * 100) // 转为分
            );

            if (payData && payData.prepay_id) {
              paymentParams = await wechatpay.buildPayParams(shopInfo.mchId, payData.prepay_id);
            }
          } catch (payErr) {
            log.error('续费下单失败:', payErr.message);
            return (ctx.body = { msg: '发起支付失败: ' + (payErr.response?.data?.message || payErr.message) }) && (ctx.status = 500);
          }
        }

        const renewalItem = {
          timeInterval,
          addedMinutes: totalMinutes,
          addedFee,
          orderNo: renewalOrderNo,
          paidAt: addedFee === 0 ? new Date() : undefined
        }
        renewals.push(renewalItem)

        if (addedFee === 0) {
          // 免费或已打折至0元，直接更新订单时长
          const newEndTime = Math.max(orderInfo.timeInterval[1].timestamp, timeInterval[1].timestamp);
          const endInterval = timeInterval[1].timestamp === newEndTime ? timeInterval[1] : orderInfo.timeInterval[1];
          const newTimeInterval = [orderInfo.timeInterval[0], endInterval];

          await OrderInfo.updateOne({ _id: orderId }, {
            $set: {
              timeInterval: newTimeInterval,
              renewals,
            },
            $inc: {
              totalMinutes: totalMinutes,
              payableAmount: addedFee
            }
          })
          refreshJobs(targetRoomId, orderId, new Date(newEndTime))

          // 如果订单正在进行中，同步通知硬件更新离线断电计时器
          if (orderInfo.orderStatus === 1) {
            let now = Date.now()
            let newRemainingSeconds = Math.max(0, Math.floor((timeInterval[1].timestamp - now) / 1000))
            if (roomInfo.deviceInfo) {
              for (let i of roomInfo.deviceInfo) {
                await sendDeviceMessage(i.modelNumber, 'powerOn', { duration: newRemainingSeconds })
              }
            }
          }
          ctx.body = { msg: '续费成功' }
        } else {
          // 记录待支付续费项，存入 pendingRenewals 而不是 renewals
          await OrderInfo.updateOne({ _id: orderId }, { $push: { pendingRenewals: renewalItem } })
          ctx.body = {
            data: { paymentParams, orderNo: renewalOrderNo },
            msg: '请支付续费金额'
          }
        }
      } finally { releaseLock(roomId || 'unassigned'); }
    },
    async cancel(ctx, next) {
      /**
       * @swagger
       * /order/cancel:
       *   post:
       *     description: 订单取消
       *     tags: []
       *     produces:
       *       - application/json
       *     parameters:
       * 			- id: 订单ID
       */
      let { orderId, cancelReason } = ctx.request.body
      if (!orderId) return (ctx.body = { msg: '请输入订单id' }) && (ctx.status = 500)
      let orderInfo = await OrderInfo.findOne({ _id: orderId }, { __v: false }).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
      if (!orderInfo) return (ctx.body = { msg: '订单不存在' }) && (ctx.status = 404)
      console.log(`[Debug] Cancelling order ${orderId}, current status: ${orderInfo.orderStatus}`);
      const currentStatus = orderInfo.orderStatus;
      // 不要在这里调用 toJSON()，否则会丢失 _id
      // orderInfo = orderInfo.toJSON()

      // 校验逻辑
      // 校验逻辑：允许 0 (待开始) 和 -1 (待支付) 状态取消
      if (orderInfo.orderStatus !== 0 && orderInfo.orderStatus !== -1) {
        return (ctx.body = { msg: '当前订单状态不可取消' }) && (ctx.status = 400)
      }

      let now = Date.now()
      let startTime = orderInfo.timeInterval[0].timestamp
      // 允许开始前取消，或开始后30分钟内（且设备未开启）取消
      if (now > startTime + 1000 * 60 * 30) {
        return (ctx.body = { msg: '订单已超过开始时间30分钟，不可退单。请正常结束订单' }) && (ctx.status = 400)
      }

      let roomInfo = await RoomInfo.findOne({ _id: orderInfo.roomId })
      if (!roomInfo) return (ctx.body = { msg: '房间信息不存在' }) && (ctx.status = 404)
      if (roomInfo.deviceInfo && roomInfo.deviceInfo.length > 0 && roomInfo.deviceInfo[0].state !== 0) {
        return (ctx.body = { msg: '房间设备正在运行，不可取消。如需结束请使用"结束结算"' }) && (ctx.status = 400)
      }

      let refundAmount = orderInfo.payableAmount

      // 防黄牛退费机制：只有已支付订单才需要计算违约金
      if (currentStatus !== -1 && now > startTime) {
        // 计算最低半小时的费用作为违约起步价
        let penalty = Number((roomInfo.hourlyWage * roomInfo.discountRate * 0.5).toFixed(2));
        refundAmount = Math.max(0, orderInfo.payableAmount - penalty);
        // 如果违约款等同全款，提醒继续使用
        if (refundAmount === 0 && orderInfo.payableAmount > 0) {
          return (ctx.body = { msg: '超时取消扣除手续费后退费为0，建议进入使用' }) && (ctx.status = 400)
        }
      }
      const updatedOrderInfo = await OrderInfo.updateOne(
        { _id: orderId },
        {
          $set: {
            orderStatus: 4,
            refundAmount: currentStatus === -1 ? 0 : refundAmount,
            cancelTime: timeIntervalStructure(new Date()),
            cancelReason: currentStatus === -1 ? '支付前取消' : cancelReason
          }
        },
      ).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
      console.log(`[Debug] Update result: matched=${updatedOrderInfo.matchedCount}, modified=${updatedOrderInfo.modifiedCount}`);
      if (updatedOrderInfo.matchedCount) {
        // 调用微信退款
        if (orderInfo.payableAmount > 0 && refundAmount > 0) {
          try {
            let shop = await ShopInfo.findOne({ _id: orderInfo.shopId })
            if (shop && shop.mchId) {
              const refundResult = await processMultiRefund(orderInfo, shop, refundAmount, cancelReason || '用户取消订单')
              await OrderInfo.updateOne({ _id: orderId }, {
                $set: {
                  refundTransactionId: refundResult.refund_id,
                  refundStatus: refundResult.status,
                }
              })
              log.info(`订单 ${orderInfo.orderNo} 退款申请成功, 最后退款单号: ${refundResult.refund_id}`)
            } else {
              log.warn(`订单 ${orderInfo.orderNo} 退款失败: 商户支付配置缺失`)
            }
          } catch (refundErr) {
            log.error(`订单 ${orderInfo.orderNo} 退款申请失败:`, refundErr.message)
          }
        }
        // 关闭房间内所有设备，恢复 state 为 0，删除定时任务
        let roomInfo = await RoomInfo.findOne({ _id: orderInfo.roomId })
        if (roomInfo && roomInfo.deviceInfo && roomInfo.deviceInfo.length) {
          let deviceInfo = [...roomInfo.deviceInfo]
          console.log(deviceInfo, 'deviceInfo')
          for (let i of deviceInfo) {
            await removeJob({ roomId: roomInfo.id, deviceId: i._id.toString(), modelNumber: i.modelNumber })
            let res = await sendDeviceMessage(i.modelNumber, 'powerOff')
            if (res) i.state = 0
          }
          await RoomInfo.updateOne({ _id: roomInfo.id }, { $set: { deviceInfo } })
        }
        cancelPaymentTimeoutJob(orderId);
        ctx.body = { msg: '取消成功' }
      } else {
        ctx.body = { msg: '取消失败' }
        ctx.status = 500
      }
    },
    async start(ctx, next) {
      /**
       * @swagger
       * /order/start:
       *   post:
       *     description: 订单开始
       *     tags: []
       *     produces:
       *       - application/json
       *     parameters:
       * 			- id: 订单ID
       */
      let { roomId, orderId } = ctx.request.body
      if (!roomId) return (ctx.body = { msg: '请输入房间id' }) && (ctx.status = 500)
      if (!orderId) return (ctx.body = { msg: '请输入订单id' }) && (ctx.status = 500)
      let roomInfo = await RoomInfo.findOne({ _id: roomId })
      if (!roomInfo.id) return (ctx.body = { msg: `${modelNumber} 未找到该房间` }) && (ctx.status = 500)
      let orderInfo = await OrderInfo.findOne({ _id: orderId }, { __v: false }).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
      orderInfo = orderInfo.toJSON()
      let now = new Date().getTime()
      // 允许提前5分钟开门
      const earlyAccessTime = 5 * 60 * 1000; // 5分钟 = 300000毫秒
      
      // [开发阶段] 跳过时间校验
      // if (!(orderInfo.timeInterval[1].timestamp > now && orderInfo.timeInterval[0].timestamp - earlyAccessTime < now)) return (ctx.body = { msg: '当前时间不在订单时间段内，最多可提前5分钟开门' }) && (ctx.status = 500)
      
      let deviceInfo = [...roomInfo.deviceInfo]
      let remainingSeconds = Math.max(0, Math.floor((orderInfo.timeInterval[1].timestamp - now) / 1000))
      for (let i of deviceInfo) {
        createJob({ orderId, modelNumber: i.modelNumber, powerOffAt: new Date(orderInfo.timeInterval[1].timestamp), deviceId: i._id.toString(), shopId: roomInfo.shopId, roomId: roomInfo.id })
        // 发送开门指令
        let openRes = await sendDeviceMessage(i.modelNumber, 'openDoor')
        if (!openRes) {
          return (ctx.body = { msg: '设备开门失败或响应超时，请重试' }) && (ctx.status = 500)
        }
        // 发送供电指令，带上本地计时断电时长
        let powerRes = await sendDeviceMessage(i.modelNumber, 'powerOn', { duration: remainingSeconds })
        if (!powerRes) {
          return (ctx.body = { msg: '设备供电开启失败或响应超时，请重试' }) && (ctx.status = 500)
        }
        
        i.state = 1
      }
      const updatedDeviceInfo = await RoomInfo.updateOne(
        { _id: roomId },
        { $set: { cleanStatus: 0, deviceInfo } }, // 开始订单，标记为已保洁
      ).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
      const updatedOrderInfo = await OrderInfo.updateOne(
        { _id: orderId },
        { $set: { orderStatus: 1 } },
      ).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
      if (updatedOrderInfo.matchedCount && updatedDeviceInfo.matchedCount) ctx.body = { msg: '成功' }
      else (ctx.body = { msg: '失败' }) && (ctx.status = 500)
    },
    async end(ctx, next) {
      /**
       * @swagger
       * /order/endAndSettle:
       *   post:
       *     description: 订单结束
       *     tags: []
       *     produces:
       *       - application/json
       *     parameters:
       * 			- id: 订单ID
       */
      let { roomId, orderId } = ctx.request.body
      if (!orderId) return (ctx.body = { msg: '请输入订单id' }) && (ctx.status = 500)
      if (!roomId) return (ctx.body = { msg: '请输入房间id' }) && (ctx.status = 500)
      let roomInfo = await RoomInfo.findOne({ _id: roomId })
      if (!roomInfo.id) return (ctx.body = { msg: `${modelNumber} 未找到该房间` }) && (ctx.status = 500)
      let orderInfo = await OrderInfo.findOne({ _id: orderId }, { __v: false }).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
      orderInfo = orderInfo.toJSON()

      let now = new Date().getTime()
      if (!(orderInfo.timeInterval[1].timestamp > now && orderInfo.timeInterval[0].timestamp < now)) return (ctx.body = { msg: '当前时间不在订单时间段内' }) && (ctx.status = 500)
      let deviceInfo = [...roomInfo.deviceInfo]
      console.log(deviceInfo, 'deviceInfo')
      for (let i of deviceInfo) {
        removeJob({ roomId, deviceId: i._id.toString(), modelNumber: i.modelNumber })
        let res = await sendDeviceMessage(i.modelNumber, 'powerOff')
        if (res) i.state = 0
        else return (ctx.body = { msg: '失败' }) && (ctx.status = 500)
      }

      let updatedRoomInfo = await RoomInfo.updateOne({ _id: roomId }, {
        $set: {
          cleanStatus: 1 // 手动结束，标记为待保洁
        }
      })

      let start = orderInfo.timeInterval[0]
      let end = timeIntervalStructure(new Date())
      let actualEndTotalMinutes = calculateTimeDifference(start, end)
      let newTimeInterval = [start, end]
      let refundAmount = Number((orderInfo.payableAmount - Number((orderInfo.payableAmount * actualEndTotalMinutes / orderInfo.totalMinutes).toFixed(2))).toFixed(2))
      console.log(orderInfo.payableAmount, refundAmount)
      let updatedOrderInfo = await OrderInfo.updateOne({ _id: orderId }, {
        $set: {
          actualEndInterval: newTimeInterval,
          actualEndTotalMinutes,
          orderStatus: 2,
          refundAmount
        }
      })
      // 调用微信退款
      if (orderInfo.payableAmount > 0 && refundAmount > 0) {
        try {
          let shop = await ShopInfo.findOne({ _id: orderInfo.shopId })
          if (shop && shop.mchId) {
            const refundResult = await processMultiRefund(orderInfo, shop, refundAmount, '提前结束订单，退还剩余费用')
            await OrderInfo.updateOne({ _id: orderId }, {
              $set: {
                refundTransactionId: refundResult.refund_id,
                refundStatus: refundResult.status,
              }
            })
            log.info(`订单 ${orderInfo.orderNo} 提前结束退款成功, 最后退款单号: ${refundResult.refund_id}`)
          } else {
            log.warn(`订单 ${orderInfo.orderNo} 退款失败: 商户支付配置缺失`)
          }
        } catch (refundErr) {
          log.error(`订单 ${orderInfo.orderNo} 退款申请失败:`, refundErr.message)
        }
      }
      refreshJobs()
      if (updatedRoomInfo.matchedCount || updatedOrderInfo.matchedCount) ctx.body = { msg: '成功' }
      else (ctx.body = { msg: '失败' }) && (ctx.status = 500)
    },
    async detail(ctx, next) {
      let { id } = ctx.request.body
      if (!id) return (ctx.body = { msg: '请输入订单id' }) && (ctx.status = 500)
      let queryData = await OrderInfo.findOne({ _id: id }, { __v: false }).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
      if (!queryData) return (ctx.body = { msg: '订单不存在' }) && (ctx.status = 404)
      queryData = queryData.toJSON()
      
      let shopInfo = await ShopInfo.findOne({ _id: queryData?.shopId }, { __v: false })
      let roomInfo = await RoomInfo.findOne({ _id: queryData?.roomId }, { __v: false })
      ctx.body = {
        data: {
          content: {
            ...queryData,
            shopInfo,
            roomInfo
          }
        },
        msg: '查询成功',
      }
    },
    async checkPayStatus(ctx, next) {
      let { orderId, orderNo } = ctx.request.body
      if (!orderId && !orderNo) return (ctx.body = { msg: '请输入订单标识' }) && (ctx.status = 500)
      
      let orderInfo;
      if (orderId) {
        orderInfo = await OrderInfo.findOne({ _id: orderId }).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
      } else {
        const baseOrderNo = orderNo.split('R')[0];
        orderInfo = await OrderInfo.findOne({ orderNo: baseOrderNo }).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
      }

      if (!orderInfo) return (ctx.body = { msg: '订单不存在' }) && (ctx.status = 404)

      const targetOrderNo = orderNo || orderInfo.orderNo;
      const isRenewal = targetOrderNo.includes('R');

      // 如果主订单已经不是待支付，且不是查续费，直接返回
      if (!isRenewal && orderInfo.orderStatus !== -1) {
        return ctx.body = { data: { orderStatus: orderInfo.orderStatus }, msg: '查询成功' }
      }

      let shop = await ShopInfo.findOne({ _id: orderInfo.shopId })
      if (!shop || !shop.mchId) return (ctx.body = { msg: '商户支付配置缺失' }) && (ctx.status = 500)

      try {
        const payResult = await wechatpay.queryOrder(shop.mchId, targetOrderNo)
        if (payResult && payResult.trade_state === 'SUCCESS') {
          if (isRenewal) {
            // 处理续费支付成功
            const pendingRenewals = orderInfo.pendingRenewals || [];
            const renewalIndex = pendingRenewals.findIndex(r => r.orderNo === targetOrderNo);
            if (renewalIndex !== -1) {
              const currentRenewal = pendingRenewals[renewalIndex];
              const currentEndTime = currentRenewal.timeInterval[1].timestamp;
              
              // 确保结束时间只往后延，不往前移
              const newEndTime = Math.max(orderInfo.timeInterval[1].timestamp, currentEndTime);
              const endInterval = currentEndTime === newEndTime ? currentRenewal.timeInterval[1] : orderInfo.timeInterval[1];
              const newTimeInterval = [orderInfo.timeInterval[0], endInterval];

              // 关键操作：从未支付列表移除，加入已支付列表
              currentRenewal.paidAt = payResult.success_time ? new Date(payResult.success_time) : new Date();
              currentRenewal.transactionId = payResult.transaction_id;

              await OrderInfo.updateOne({ _id: orderInfo._id }, {
                $set: {
                  timeInterval: newTimeInterval,
                },
                $pull: { pendingRenewals: { orderNo: targetOrderNo } },
                $push: { renewals: currentRenewal },
                $inc: {
                  totalMinutes: currentRenewal.addedMinutes,
                  payableAmount: currentRenewal.addedFee
                }
              });

              refreshJobs(orderInfo.roomId, orderInfo._id, new Date(newEndTime));

              if (orderInfo.orderStatus === 1) {
                const now = Date.now();
                const remainingSeconds = Math.max(0, Math.floor((newEndTime - now) / 1000));
                const room = await RoomInfo.findById(orderInfo.roomId);
                if (room && room.deviceInfo) {
                  for (const i of room.deviceInfo) {
                    await sendDeviceMessage(i.modelNumber, 'powerOn', { duration: remainingSeconds });
                  }
                }
              }
            }
            ctx.body = { data: { paid: true }, msg: '支付成功' }
          } else {
            // 处理主订单支付成功
            await OrderInfo.updateOne({ _id: orderInfo._id, orderStatus: -1 }, {
              $set: {
                orderStatus: 0,
                transactionId: payResult.transaction_id,
                paidAt: payResult.success_time ? new Date(payResult.success_time) : new Date(),
              }
            })
            cancelPaymentTimeoutJob(orderInfo._id.toString())
            ctx.body = { data: { orderStatus: 0 }, msg: '支付成功' }
          }
        } else if (payResult && (payResult.trade_state === 'CLOSED' || payResult.trade_state === 'PAYERROR')) {
          if (!isRenewal) {
            await OrderInfo.updateOne({ _id: orderInfo._id, orderStatus: -1 }, {
              $set: { orderStatus: 4, cancelReason: '支付失败或已关闭' }
            })
            cancelPaymentTimeoutJob(orderInfo._id.toString())
          }
          ctx.body = { data: { orderStatus: 4, paid: false }, msg: '支付失败' }
        } else {
          ctx.body = { data: { orderStatus: orderInfo.orderStatus, paid: false }, msg: '待支付' }
        }
      } catch (err) {
        log.warn(`主动查询订单 ${targetOrderNo} 支付状态失败:`, err.message)
        ctx.body = { data: { paid: false }, msg: '查询微信支付状态失败，请稍后重试' }
      }
    },
    async shopRefund(ctx, next) {
      let { orderId, refundAmount, reason } = ctx.request.body
      if (!orderId) return (ctx.body = { msg: '请输入订单id' }) && (ctx.status = 400)
      if (refundAmount === undefined || refundAmount === null || refundAmount <= 0) {
        return (ctx.body = { msg: '请输入正确的退款金额' }) && (ctx.status = 400)
      }
      let orderInfo = await OrderInfo.findOne({ _id: orderId }).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
      if (!orderInfo) return (ctx.body = { msg: '订单不存在' }) && (ctx.status = 404)
      orderInfo = orderInfo.toJSON()

      let shopInfo = await ShopInfo.findOne({ _id: orderInfo.shopId }).catch(err => (ctx.body = { msg: err.message }) && (ctx.status = 500))
      const { can, ACTIONS } = require('../utils/permissions')
      if (!await can(ctx.state.user, ACTIONS.ORDER_REFUND, orderInfo.shopId, shopInfo)) {
        return (ctx.body = { msg: '无权操作此订单退款' }) && (ctx.status = 403)
      }

      if (!orderInfo.transactionId) {
        return (ctx.body = { msg: '该订单未支付，无法退款' }) && (ctx.status = 400)
      }
      if (orderInfo.refundAmount !== undefined && orderInfo.refundAmount >= orderInfo.payableAmount) {
        return (ctx.body = { msg: '该订单已全额退款' }) && (ctx.status = 400)
      }

      let maxRefund = orderInfo.payableAmount - (orderInfo.refundAmount || 0)
      if (refundAmount > maxRefund) {
        return (ctx.body = { msg: `退款金额不能超过可退余额 ${maxRefund.toFixed(2)} 元` }) && (ctx.status = 400)
      }

      try {
        const refundResult = await processMultiRefund(orderInfo, shopInfo, refundAmount, reason || '商家强制退款')
        let newRefundAmount = (orderInfo.refundAmount || 0) + refundAmount
        await OrderInfo.updateOne({ _id: orderId }, {
          $set: {
            refundAmount: newRefundAmount,
            refundTransactionId: refundResult.refund_id,
            refundStatus: refundResult.status,
          }
        })
        log.info(`商家强制退款成功: 订单 ${orderInfo.orderNo}, 退款 ${refundAmount}元, 累计 ${newRefundAmount}元, 微信最后退款单号: ${refundResult.refund_id}`)
        ctx.body = {
          msg: '退款申请已提交',
          data: {
            refundId: refundResult.refund_id,
            refundStatus: refundResult.status,
            totalRefund: newRefundAmount
          }
        }
      } catch (refundErr) {
        log.error(`商家强制退款失败: 订单 ${orderInfo.orderNo}, 错误:`, refundErr.message)
        ctx.body = { msg: '退款申请失败: ' + (refundErr.response?.data?.message || refundErr.message) }
        ctx.status = 500
      }
    },
    async repay(ctx, next) {
      let { orderId } = ctx.request.body
      if (!orderId) return (ctx.body = { msg: '请输入订单id' }) && (ctx.status = 500)

      let orderInfo = await OrderInfo.findOne({ _id: orderId })
      if (!orderInfo) return (ctx.body = { msg: '订单不存在' }) && (ctx.status = 404)
      if (orderInfo.orderStatus !== -1) return (ctx.body = { msg: '该订单不是待支付状态' }) && (ctx.status = 400)

      const user = await User.findById(ctx.state.user.id)
      const shop = await ShopInfo.findById(orderInfo.shopId)
      const room = await RoomInfo.findById(orderInfo.roomId)

      if (!shop || !shop.mchId) return (ctx.body = { msg: '商户支付配置缺失' }) && (ctx.status = 500)
      if (!user.openid) return (ctx.body = { msg: '请重新登录以同步微信授权' }) && (ctx.status = 500)

      try {
        let paymentParams = null
        // 尝试查询一次微信支付状态，防止重复支付
        const payResult = await wechatpay.queryOrder(shop.mchId, orderInfo.orderNo).catch(() => null)
        if (payResult && payResult.trade_state === 'SUCCESS') {
          await OrderInfo.updateOne({ _id: orderId }, {
            $set: {
              orderStatus: 0,
              transactionId: payResult.transaction_id,
              paidAt: payResult.success_time ? new Date(payResult.success_time) : new Date(),
            }
          })
          cancelPaymentTimeoutJob(orderId.toString())
          return ctx.body = { msg: '订单已支付', data: { paid: true } }
        }

        // 重新获取或生成 prepay_id
        // 注意：prepay_id 有效期 2 小时，这里为了简单直接重新创建（微信侧对于相同 out_trade_no 会返回同一个 prepay_id 或报错已支付）
        const payData = await wechatpay.createJSAPIOrder(
          shop.mchId,
          user.openid,
          `预定房间-${room.name}`,
          orderInfo.orderNo,
          orderInfo.payableAmount * 100
        )

        if (payData && payData.prepay_id) {
          await OrderInfo.updateOne({ _id: orderId }, { $set: { prepayId: payData.prepay_id } })
          paymentParams = await wechatpay.buildPayParams(shop.mchId, payData.prepay_id)
        }

        ctx.body = {
          data: { paymentParams },
          msg: '获取支付参数成功'
        }
      } catch (err) {
        log.error('获取支付参数失败:', err.message)
        ctx.body = { msg: '获取支付参数失败: ' + (err.response?.data?.message || err.message) }
        ctx.status = 500
      }
    },
  },
}
