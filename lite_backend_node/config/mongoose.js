const mongoose = require('mongoose');
const env = require('./env');

mongoose.connect(env.MONGODB_URI)
  .then(() => { console.log(`MongoDB 数据库连接成功,${env.MONGODB_URI}`) })
  .catch(err => { console.error('MongoDB 连接失败:', err) });

module.exports = mongoose;
