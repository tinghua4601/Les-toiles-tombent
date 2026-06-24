const mqtt = require('mqtt');

console.log('正在尝试连接 MQTT 服务器...');

const client = mqtt.connect('mqtts://unmanned.selfroom.top:8883', {
    clientId: 'test-client-' + Math.random().toString(16).substr(2, 8),
    username: 'hungry',
    password: 'v50chikfc',
    connectTimeout: 10000,
    rejectUnauthorized: false
});

client.on('connect', () => {
    console.log('✅ 连接成功！');
    process.exit(0);
});

client.on('error', (err) => {
    console.error('❌ 连接错误:', err);
    process.exit(1);
});

client.on('offline', () => {
    console.log('⚠️ 客户端离线');
});

setTimeout(() => {
    console.log('⏱️ 连接超时');
    process.exit(1);
}, 15000);
