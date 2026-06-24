// api/pay.js
const { handleNotify, queryOrder } = require('../config/wechatpay');
const OrderInfo = require('../models/OrderInfo');
const RoomInfo = require('../models/RoomInfo');
const { createLogger } = require('../config/logger');
const { cancelPaymentTimeoutJob } = require('../config/schedule');
const log = createLogger('PayNotify');

module.exports = {
  post: {
    /**
     * 微信支付异步通知接口
     * 微信支付在支付完成后会调用此接口
     */
    async notify(ctx, next) {
      const { body, headers } = ctx.request;
      log.info('收到微信支付通知:', JSON.stringify(body));

      // 1. 获取商户号（通知报文中包含 mchid）
      const { mchid } = body;
      if (!mchid) {
        log.error('通知报文中缺少 mchid');
        ctx.status = 400;
        ctx.body = { code: 'FAIL', message: 'Missing mchid' };
        return;
      }

      try {
        // 2. 解密通知报文
        // 注意：wechatpay-axios-plugin 的 decipher.gcm 需要 ciphertext, associated_data, nonce 和 key
        const result = await handleNotify(mchid, body);
        log.info('解密后的支付数据:', JSON.stringify(result));

        // 3. 业务处理
        // out_trade_no 是我们系统的订单号
        const { out_trade_no, transaction_id, trade_state, success_time } = result;

        if (trade_state === 'SUCCESS') {
          // 1. 尝试查找主订单
          let order = await OrderInfo.findOne({ orderNo: out_trade_no });
          
          if (order) {
            // 主订单支付逻辑
            if (order.orderStatus === -1) {
              await OrderInfo.updateOne(
                { _id: order._id },
                {
                  $set: {
                    orderStatus: 0, // 变更为"待开始"
                    transactionId: transaction_id,
                    paidAt: success_time ? new Date(success_time) : new Date(),
                  }
                }
              );
              cancelPaymentTimeoutJob(order._id.toString());
              log.info(`订单 ${out_trade_no} 支付成功，状态已更新`);
            }
          } else if (out_trade_no.includes('R')) {
            // 2. 续费订单支付逻辑 (格式: orderNo + 'R' + index)
            const baseOrderNo = out_trade_no.split('R')[0];
            order = await OrderInfo.findOne({ orderNo: baseOrderNo });
            
            if (order) {
              const pendingRenewals = order.pendingRenewals || [];
              const renewalIndex = pendingRenewals.findIndex(r => r.orderNo === out_trade_no);
              
              if (renewalIndex !== -1) {
                // 标记续费已支付并从 pending 移至正式列表
                const currentRenewal = pendingRenewals[renewalIndex];
                const currentEndTime = currentRenewal.timeInterval[1].timestamp;
                
                // 确保结束时间只往后延，不往前移
                const newEndTime = Math.max(order.timeInterval[1].timestamp, currentEndTime);
                const endInterval = currentEndTime === newEndTime ? currentRenewal.timeInterval[1] : order.timeInterval[1];
                const newTimeInterval = [order.timeInterval[0], endInterval];

                currentRenewal.paidAt = success_time ? new Date(success_time) : new Date();
                currentRenewal.transactionId = transaction_id;

                await OrderInfo.updateOne(
                  { _id: order._id },
                  {
                    $set: {
                      timeInterval: newTimeInterval,
                    },
                    $pull: { pendingRenewals: { orderNo: out_trade_no } },
                    $push: { renewals: currentRenewal },
                    $inc: {
                      totalMinutes: currentRenewal.addedMinutes,
                      payableAmount: currentRenewal.addedFee
                    }
                  }
                );

                // 刷新定时任务
                const { refreshJobs } = require('../config/schedule');
                const { sendDeviceMessage } = require('../utils/device');
                const RoomInfo = require('../models/RoomInfo');
                
                refreshJobs(order.roomId, order._id, new Date(newEndTime));

                // 如果正在进行中，同步硬件
                if (order.orderStatus === 1) {
                  const now = Date.now();
                  const remainingSeconds = Math.max(0, Math.floor((newEndTime - now) / 1000));
                  const room = await RoomInfo.findById(order.roomId);
                  if (room && room.deviceInfo) {
                    for (const i of room.deviceInfo) {
                      await sendDeviceMessage(i.modelNumber, 'powerOn', { duration: remainingSeconds });
                    }
                  }
                }
                log.info(`续费订单 ${out_trade_no} 支付成功，主订单 ${baseOrderNo} 已更新 (累计时长: ${order.totalMinutes + currentRenewal.addedMinutes}m)`);
              }
            } else {
              log.error(`未找到主订单: ${baseOrderNo} (针对续费单 ${out_trade_no})`);
              ctx.status = 404;
              return;
            }
          } else {
            log.error(`未找到订单: ${out_trade_no}`);
            ctx.status = 404;
            return;
          }
        }

        // 4. 返回成功给微信
        ctx.status = 200;
        ctx.body = { code: 'SUCCESS', message: 'OK' };
      } catch (err) {
        log.error('处理支付通知失败:', err.message);
        ctx.status = 500;
        ctx.body = { code: 'FAIL', message: err.message };
      }
    }
  }
};
