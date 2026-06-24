
const User = require('../models/User')

// const jwt = require('jsonwebtoken')
// let { secret } = require('../config/env')

module.exports = {
  get: {
    async getUserList (ctx, next) {
      console.log( ctx.state.user, 'user')
      const queryData = await User.find({ })
      ctx.body = {
        data: queryData,
        msg: 'token解析成功',
      }
    }
  },
  post: {}
}