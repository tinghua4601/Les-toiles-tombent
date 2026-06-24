var mqtt = require('mqtt');

var client = mqtt.connect('mqtts://unmanned.selfroom.top:8883',{
    clientId:'nodejs-mqtt-client',
    username: 'hungry',
    password: 'v50chikfc'
})

client.on('connect',function (){
    console.log('连接上MQTT服务器')
    //需要订阅服务器主题，不然无法接受消息
    client.subscribe('server/msg/#',{
        qos:1
    })
})

//发布客户端消息
setInterval(()=>{
    client.publish('device/heartbeat',JSON.stringify({
        id: 'hungry',
        msg: 'ping',
        ts: Date.now()
    }),{
        qos:1
    })
},2000)

client.on('message',function (topic,message){
    console.log('接受服务器消息:','主题：',topic,'消息：',message.toString())
})