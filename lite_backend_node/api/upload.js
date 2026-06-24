const multer = require('koa-multer') //加载koa-multer模块
//文件上传
const dirPath = 'public/uploads/'
const fs = require('fs')
let { origin, COS_CONFIG } = require('../config/env')
const STS = require('qcloud-cos-sts')

const init = () => {
  /*
    1. fs.stat  检测是文件还是目录(目录 文件是否存在) 
    2. fs.mkdir  创建目录 （创建之前先判断是否存在） 
    3. fs.writeFile  写入文件(文件不存在就创建,但不能创建目录) 
    4. fs.appendFile 写入追加文件 
    5.fs.readFile 读取文件 
    6.fs.readdir 读取目录 
    7.fs.rename 重命名 
    8. fs.rmdir  删除目录 
    9. fs.unlink 删除文件 
  */
  fs.stat('public', (error, stats) => {
    if (error) {
      fs.mkdir('public', error =>{
        fs.mkdir(dirPath, error =>{
          console.log(`创建${dirPath}目录成功`)
        })
      })
    }
  })
}
init()
let storage = multer.diskStorage({
  //文件保存路径
  destination: function(req, file, cb) {
    // 从请求体中获取path参数，如果没有则使用默认路径
    const customPath = req.body.path || ''
    const fullPath = customPath ? `public/uploads/${customPath}/` : dirPath
    
    // 确保目录存在
    fs.stat(fullPath, (error, stats) => {
      if (error) {
        fs.mkdir(fullPath, { recursive: true }, (mkdirError) => {
          if (mkdirError) {
            console.error('创建目录失败:', mkdirError)
            cb(mkdirError, null)
          } else {
            console.log(`创建${fullPath}目录成功`)
            cb(null, fullPath)
          }
        })
      } else {
        cb(null, fullPath)
      }
    })
  },
  //修改文件名称
  filename: function(req, file, cb) {
    let fileFormat = file.originalname.split('.')
    // cb(null, Date.now() + '.' + fileFormat[fileFormat.length - 1])
    cb(null, file.originalname)
  }
})
let upload = multer({ storage })
module.exports = {
  config: {
    image: upload.single('file'),
    saveFile: upload.array('files', 3),
  },
  post: {
    async saveFile(ctx, next) {
      ctx.body = {
        filename: ctx.req.file.filename,
        url: `${origin}/${ctx.req.file.path}`,
        origin,
        path: `/${ctx.req.file.path}`
      }
    },
    async image(ctx, next) {
      ctx.body = {
        filename: ctx.req.file.filename,
        url: `${origin}/${ctx.req.file.path}`,
        origin,
        path: `/${ctx.req.file.path}`
      }
    },
    async getSTS(ctx, next) {
      const scope = [{
        action: 'name/cos:PutObject',
        bucket: COS_CONFIG.bucket,
        region: COS_CONFIG.region,
        prefix: '*', 
      }, {
        action: 'name/cos:PostObject',
        bucket: COS_CONFIG.bucket,
        region: COS_CONFIG.region,
        prefix: '*',
      }, {
        action: 'name/cos:InitiateMultipartUpload',
        bucket: COS_CONFIG.bucket,
        region: COS_CONFIG.region,
        prefix: '*',
      }, {
        action: 'name/cos:ListMultipartUploads',
        bucket: COS_CONFIG.bucket,
        region: COS_CONFIG.region,
        prefix: '*',
      }, {
        action: 'name/cos:ListParts',
        bucket: COS_CONFIG.bucket,
        region: COS_CONFIG.region,
        prefix: '*',
      }, {
        action: 'name/cos:UploadPart',
        bucket: COS_CONFIG.bucket,
        region: COS_CONFIG.region,
        prefix: '*',
      }, {
        action: 'name/cos:CompleteMultipartUpload',
        bucket: COS_CONFIG.bucket,
        region: COS_CONFIG.region,
        prefix: '*',
      }];

      const policy = STS.getPolicy(scope);

      try {
        const credential = await new Promise((resolve, reject) => {
          STS.getCredential({
            secretId: COS_CONFIG.SecretId,
            secretKey: COS_CONFIG.SecretKey,
            policy: policy,
            durationSeconds: 1800,
            proxy: '',
            region: COS_CONFIG.region
          }, (err, data) => {
            if (err) reject(err);
            else resolve(data);
          });
        });
        ctx.body = {
          code: 200,
          data: credential
        };
      } catch (err) {
        console.error('STS Error:', err);
        ctx.status = 500;
        ctx.body = {
          code: 500,
          msg: '获取临时凭证失败',
          error: err.message
        };
      }
    }
  }
}
