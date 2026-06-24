const aedes = require('aedes')()
const aedesServer = require('net').createServer(aedes.handle)
const { ip, mqttPort } = require('./env')
const { logger } = require('./logger')
const RoomInfo = require('../models/RoomInfo')
const EventEmitter = require('events');
const deviceEvents = new EventEmitter();

/**
 * 同步设备在线状态到数据库
 * @param {string} modelNumber 设备编号
 * @param {number} state 状态 (1: 在线, 0: 离线)
 * @param {boolean} updateLastSeen 是否更新最后活跃时间
 */
/**
 * 同步设备状态到数据库 (支持多通道映射)
 * @param {string} modelNumber 设备编号
 * @param {Object} statusData 状态数据 (e.g., { online: 1, pwr: 1, door: 0, updateLastSeen: true })
 */
async function syncDeviceStatus(modelNumber, statusData) {
	if (!modelNumber) return;
	
	try {
		const upperModelNumber = modelNumber.toUpperCase();
		// 查找包含该设备的所有房间
		const rooms = await RoomInfo.find({ "deviceInfo.modelNumber": upperModelNumber });
		
		for (const room of rooms) {
			let modified = false;
			room.deviceInfo.forEach(device => {
				if (device.modelNumber.toUpperCase() === upperModelNumber) {
					// 1. 同步在线状态
					if (statusData.online !== undefined && device.online !== statusData.online) {
						device.online = statusData.online;
						modified = true;
					}
					
					// 2. 同步业务状态 (支持 pwr 和 door 字段)
					if (statusData.pwr !== undefined && device.pwr !== statusData.pwr) {
						device.pwr = statusData.pwr;
						// 如果是电源类设备，同步到 state 以维持旧逻辑兼容
						if (device.info === '总电源') device.state = statusData.pwr;
						modified = true;
					}
					if (statusData.door !== undefined && device.door !== statusData.door) {
						device.door = statusData.door;
						// 如果是门锁类设备，同步到 state 以维持旧逻辑兼容
						if (device.info === '门锁') device.state = statusData.door;
						modified = true;
					}

					// 特殊处理：如果 statusData 直接传了 state，也同步一下
					if (statusData.state !== undefined && device.state !== statusData.state) {
						device.state = statusData.state;
						modified = true;
					}

					// 3. 更新最后活跃时间
					if (statusData.updateLastSeen) {
						device.lastSeen = new Date();
						modified = true;
					}
				}
			});

			if (modified) {
				await RoomInfo.updateOne({ _id: room._id }, { $set: { deviceInfo: room.deviceInfo } });
			}
		}
	} catch (err) {
		logger.error({ modelNumber, err: err.message }, 'Failed to sync multi-channel device status');
	}
}

const init = () => {
	aedesServer.listen(mqttPort, () => {
		logger.info({ ip, mqttPort }, 'MQTT server started')
	})

	aedes.authenticate = async (client, username, password, callback) => {
		try {
			const rawPassword = password ? password.toString() : ''
			const upperUsername = (username || '').toUpperCase();

			// 1. 【新增拦截】：如果是已知的测试 ID，直接拒绝且不查库
			if (upperUsername === 'HUNGRY') {
				return callback(new Error('Ignore Test Device'), false)
			}

			// 2. 动态校验：从数据库中查找设备及其分配的密码
			const room = await RoomInfo.findOne({ "deviceInfo.modelNumber": upperUsername })
			console.log(room, 'room', upperUsername)
			if (room) {
				const device = room.deviceInfo.find(d => d.modelNumber.toUpperCase() === upperUsername)
				if (device && device.password === rawPassword) {
					// 只有当设备启用时才允许连接
  if (device.enable !== false) {
    client.modelNumber = username; 
    syncDeviceStatus(username, { online: 1 }); // 标记在线
    deviceEvents.emit('device:online', username); // 触发上线事件
    return callback(null, true)
  } else {
						logger.warn({ clientId: client.id, modelNumber: username }, 'MQTT connection rejected: device disabled')
						return callback(new Error('Device Disabled'), false)
					}
				}
			}

			logger.warn({ clientId: client.id, username }, 'MQTT authentication failed')
			return callback(new Error('Authentication Failed'), false)
		} catch (err) {
			logger.error({ clientId: client.id, err: err.message }, 'MQTT authentication error')
			return callback(err, false)
		}
	}

	// 监听MQTT服务器端口，当有客户端连接上时，触发该回调
	aedes.on('client', client => {
		logger.info({ clientId: client.id }, 'MQTT client connected')
	})
	
	// 监听MQTT服务器端口，当有客户端主动断开连接或者服务器600s内没收到某个客户端的心跳包就会触发
	aedes.on('clientDisconnect', client => {
		logger.info({ clientId: client.id }, 'MQTT client disconnected')
		if (client.modelNumber) {
			syncDeviceStatus(client.modelNumber, { online: 0 }); // 仅标记离线，不改变电源状态
		}
	})
	
	// 监听客户端发布的消息
	aedes.on('publish', (packet, client) => {
		if (client) {
			logger.debug({ 
				clientId: client.id, 
				topic: packet.topic, 
				payload: packet.payload.toString() 
			}, 'MQTT message received from client')
		}
	})

	// 监听订阅事件
	aedes.on('subscribe', (subscriptions, client) => {
		if (client) {
			logger.info({ 
				clientId: client.id, 
				topics: subscriptions.map(s => s.topic) 
			}, 'MQTT client subscribed')
		}
	})

	// 业务层心跳机制：监听所有设备的 ping 并回复 pong
	aedes.subscribe('device/heartbeat', (packet, done) => {
		try {
			const data = JSON.parse(packet.payload.toString())
			if (data.msg === 'ping') {
				logger.debug({ deviceId: data.id }, 'MQTT heartbeat ping received')
				
				// 同步心跳包含的 pwr 和 door 状态
				syncDeviceStatus(data.id, { 
					online: 1, 
					pwr: data.pwr, 
					door: data.door, 
					updateLastSeen: true 
				});

				const response = JSON.stringify({ 
					id: data.id, 
					msg: 'pong',
					ts: Date.now() 
				})

				aedes.publish({
					topic: 'server/msg',
					payload: response,
					qos: 1,
					retain: false,
					cmd: 'publish'
				}, (err) => {
					if (err) logger.error({ deviceId: data.id, err: err.message }, 'Failed to send heartbeat pong')
				})
			}
		} catch (err) {
			// 忽略非JSON的心跳包
		}
		done()
	})

	// 监听遗嘱/状态变更消息 (LWT)
	aedes.subscribe('device/status', (packet, done) => {
		try {
			const data = JSON.parse(packet.payload.toString())
			if (data.status === 'offline') {
				syncDeviceStatus(data.id, { online: 0 });
			} else if (data.status === 'online') {
				syncDeviceStatus(data.id, { online: 1 });
			}
		} catch (err) {
			// 忽略非JSON的消息
		}
		done()
	})

	// 监听设备回复的确认消息 (用于请求-响应模式)
	aedes.subscribe('device/msg/response', (packet, done) => {
		try {
			const data = JSON.parse(packet.payload.toString())
			if (data.requestId) {
				logger.debug({ requestId: data.requestId, status: data.status }, 'MQTT device response received')
				
				// 如果响应中携带了实时状态，同步之
				if (data.status === 'ok') {
					syncDeviceStatus(data.id, { 
						online: 1, 
						pwr: data.pwr, 
						door: data.door,
						updateLastSeen: true
					});
				}
				
				deviceEvents.emit(`response:${data.requestId}`, data)
			}
		} catch (err) {
			logger.error({ payload: packet.payload.toString() }, 'Failed to parse device response')
		}
		done()
	})

	aedesServer.on('error', (err) => {
		if (err.code === 'EADDRINUSE') {
			logger.warn({ mqttPort }, 'MQTT port in use, please check if another instance is running')
		} else {
			logger.error({ err: err.message }, 'MQTT server error')
		}
	})
}

init()

// 优雅退出
const cleanup = () => {
	if (aedesServer.listening) {
		aedesServer.close(() => {
			logger.info('MQTT server closed')
			process.exit(0)
		})
	} else {
		process.exit(0)
	}
}

process.on('SIGINT', cleanup)
process.on('SIGTERM', cleanup)

module.exports = {
  async publish ({topic, payload, qos = 1, retain = false, dup = false}) {
		const payloadStr = typeof payload === 'object' ? JSON.stringify(payload) : String(payload)
		
		return new Promise((resolve) => {
			aedes.publish({
				topic,
				payload: payloadStr,
				qos,
				retain,
				dup,
				cmd: 'publish',
			}, (err) => {
				if (err) {
					logger.error({ topic, err: err.message }, 'MQTT internal publish failed')
					return resolve(false)
				}
				logger.debug({ topic, payload: payloadStr }, 'MQTT internal message published')
				resolve(true)
			})
		})
  },
	aedes,
	aedesServer,
	deviceEvents
}
