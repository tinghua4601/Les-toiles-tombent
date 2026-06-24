const Koa = require('koa');
const bodyParser = require('koa-bodyparser');
const cors = require('@koa/cors');
const helmet = require('koa-helmet');
const rateLimit = require('koa-ratelimit');
const compress = require('koa-compress');
const staticServer = require('koa-static');
const Router = require('koa-router');
const path = require('path');
const http = require('http');
const env = require('./config/env');
const mongoose = require('./config/mongoose');
const User = require('./models/User');
const relativeRouter = require('./config/router');
const logger = require('./config/logger');
const koajwt = require('koa-jwt');
const jwt = require('jsonwebtoken');
const { refreshJobs } = require('./config/schedule');

const app = new Koa();
const router = new Router();

// http 请求解析
app.use(bodyParser());

// 安全中间件
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: false,
}));
app.use(rateLimit({
  driver: 'memory',
  db: new Map(),
  duration: 60000,
  errorMessage: 'Too many requests, please try again later.',
  max: 100,
  whitelist: () => false,
}));
app.use(compress());

// 日志
app.use(logger);

// 设置允许的跨域访问
app.use(cors({
  origin: function (ctx) {
    if (ctx.url === '/test') return '*';
    return env.origin;
  },
  exposeHeaders: ['WWW-Authenticate', 'Server-Authorization'],
  maxAge: 5,
  credentials: true,
  allowMethods: ['GET', 'POST', 'DELETE'],
  allowHeaders: ['Content-Type', 'Authorization', 'Accept', 'Cache-Control', 'multipart/form-data']
}));

if (!env.isProd) {
  // swagger
  const koaSwagger = require('koa2-swagger-ui').koaSwagger;
  const swagger = require('./config/swagger');
  app.use(swagger.routes(), swagger.allowedMethods());
  // 配置 Swagger-ui
  app.use(koaSwagger({
    routePrefix: '/swagger',
    swaggerOptions: {
      url: '/swagger.json',
    },
  }));
}

// 设置服务目录
app.use(staticServer(path.join(__dirname)));
// 将 Arduino 编译输出目录作为静态资源映射，使得固件可以直接被下载
app.use(staticServer(path.join(__dirname, '../arduino/build')));

// 全局错误处理（鉴权）
app.use(async (ctx, next) => {
  try {
    await next();
  } catch (err) {
    if (err.status == '401') {
      ctx.status = 401;
      ctx.type = 'application/json';
      ctx.body = { msg: 'Token认证失败' };
    } else {
      throw err;
    }
  }
});

// 软鉴权中间件：尝试解析 Token 但不强制要求，为 unless 中的路由（如详情页）提供用户信息
app.use(async (ctx, next) => {
  const token = ctx.header.authorization && ctx.header.authorization.split(' ')[1];
  if (token && !ctx.state.user) {
    try {
      const decoded = jwt.verify(token, env.JWT_SECRET);
      ctx.state.user = decoded;
    } catch (err) {
      // 解析失败则忽略，不阻塞后续流程
      console.log('Soft Auth failed (expected for invalid/expired tokens):', err.message);
    }
  }
  await next();
});

// 全局强制鉴权（通过 unless 豁免部分路由）
app.use(koajwt({ secret: env.JWT_SECRET }).unless({
  path: [/\/user\/(?!updateData|becomeMerchant|profile|saveOpenid).*/, /\/shop\/nearby/,/\/shop\/list/, /\/shop\/detail/, /\/device\/list/, /\/room\/list/, /\/role\/permissionGroups/, /\/upload\/*/, /.*\/test/, /\/pay\/notify/, /\/admin\/getPublicSystemConfig/, /\.txt$/]
}));

// 实时同步核心权限与角色信息（注入 staffData 以便 can 方法快速鉴权）
app.use(async (ctx, next) => {
  if (ctx.state && ctx.state.user) {
    const userId = ctx.state.user.id || ctx.state.user._id;
    const phone = ctx.state.user.phone;
    
    if (userId) {
      // 1. 同步基础身份和封禁状态
      const freshUser = await User.findById(userId).select('identity isBanned phone');
      if (freshUser) {
        if (freshUser.isBanned) {
          ctx.status = 403;
          return ctx.body = { msg: '该账号涉嫌违规，已被限制登录和请求' };
        }
        ctx.state.user.identity = freshUser.identity;
        ctx.state.user.phone = freshUser.phone;
      }

      // 2. 注入员工权限数据 (staffData)
      // 我们需要知道该用户在哪些店有什么角色
      const EmployeeShopIds = require('./models/EmployeeShopIds');
      const EmployeeInfo = require('./models/EmployeeInfo');
      const ShopRole = require('./models/ShopRole');

      // 查找该用户的关联记录 (支持 userId 或手机号回溯)
      let employeeId = null;
      const empRecord = await EmployeeInfo.findOne({ $or: [{ userId }, { phone: freshUser?.phone || phone }] });
      if (empRecord) employeeId = empRecord._id;

      const relations = await EmployeeShopIds.find({ 
        $or: [
          { userId }, 
          { employeeId: employeeId }
        ]
      }).lean();

      // 整理权限 Map: { [shopId]: { roleId, permissions: [] } }
      const staffData = {};
      for (const rel of relations) {
        if (!rel.shopId) continue;
        const role = await ShopRole.findById(rel.roleId).lean();
        staffData[rel.shopId.toString()] = {
          roleId: rel.roleId,
          roleName: role ? role.name : '未知角色',
          permissions: role ? (role.permissions || []) : []
        };
      }
      ctx.state.user.staffData = staffData;
    }
  }
  await next();
});

// 自动匹配 status
app.use(router.allowedMethods());

// 设置接口
app.use(relativeRouter(__dirname));

// 数据库索引与基础数据自动同步 (确保删库后能自愈)
const syncDatabase = async () => {
  try {
    const ShopInfo = require('./models/ShopInfo');
    const User = require('./models/User');
    // 强制同步索引
    await Promise.all([
      ShopInfo.createIndexes(),
      User.createIndexes()
    ]);
    console.log('✅ 数据库索引同步完成');
  } catch (err) {
    console.error('❌ 数据库同步失败:', err);
  }
};
syncDatabase();

// 定时任务
refreshJobs();

// 启动服务器逻辑
const startServer = (listenPort) => {
  const server = http.createServer(app.callback());
  server.listen(listenPort, env.HOST);
  server.on('listening', () => {
    console.log(`HTTP Server: http://${env.LOCAL_IP}:${listenPort}`);
    if (!env.isProd) console.log(`Swagger UI: http://${env.LOCAL_IP}:${listenPort}/swagger`);
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`Port ${listenPort} in use, trying ${listenPort + 1}...`);
      startServer(listenPort + 1);
    } else {
      console.error('Server error:', err);
      process.exit(1);
    }
  });
};

startServer(env.PORT);

