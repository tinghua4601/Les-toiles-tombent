# 服务器手动部署与配置标准化指南 (实战案例版)

本指南基于 `unmanned` 和 `neighborhood_link` 项目的真实配置总结。

---

## 1. 基础环境安装
确保服务器已安装 Git, Node.js, pnpm, Nginx 和 PM2。

```bash
# 安装 PM2
npm install pm2 -g
```

---

## 2. 真实 SSL 证书部署流程
**目标路径**：统一存放在 `/etc/nginx/certs/` 下。

1. 创建目录：
   ```bash
   mkdir -p /etc/nginx/certs
   ```
2. **实战案例：** 从项目目录中复制证书到标准路径：
   ```bash
   # 项目 1: unmanned
   cp -r /root/unmanned/unmanned.selfroom.top_nginx /etc/nginx/certs/

   # 项目 2: neighbor
   cp -r /root/neighborhood_link/neighbor.selfroom.top_nginx /etc/nginx/certs/
   ```
3. 设置权限：
   ```bash
   chown -R nginx:nginx /etc/nginx/certs
   chmod -R 755 /etc/nginx/certs
   ```

---

## 3. 项目代码同步与启动
1. **unmanned 项目**：
   ```bash
   cd /root/unmanned
   git pull
   cd lite_backend_node
   pnpm install
   pm2 start app.js --name unmanned
   ```
2. **neighbor 项目**：
   ```bash
   cd /root/neighborhood_link
   git pull
   cd koaLite
   pnpm install
   pm2 start app.js --name neighbor
   ```

---

## 4. Nginx 站点配置部署
1. **部署子配置文件**：
   ```bash
   # 将项目中的 nginx.conf 部署到系统配置目录
   cp /root/unmanned/nginx.conf /etc/nginx/conf.d/unmanned_neighborhood.conf
   ```
2. **语法检查并生效**：
   ```bash
   nginx -t          # 必须看到 syntax is ok
   nginx -s reload   # 必须运行此命令配置才会生效
   ```

---

## 5. PM2 进程自启 (只需设置一次)
1. 生成脚本：
   ```bash
   pm2 startup
   ```
   *运行终端打印出的 `sudo env PATH=...` 那行命令。*
2. **保存当前所有项目列表**：
   ```bash
   pm2 save
   ```
   *执行完此命令后，重启服务器会自动启动 unmanned 和 neighbor。*

---

## 6. 避坑指南 (实战经验)
- **443 端口**：必须在**阿里云安全组**中手动放行。
- **证书路径**：`nginx.conf` 里的 `ssl_certificate` 必须写 `/etc/nginx/certs/xxx_nginx/xxx_bundle.crt`。
- **生效命令**：改了 `nginx.conf` 必须运行 `nginx -s reload`；改了代码必须运行 `pm2 reload all`。
- **环境一致性**：本项目不使用 Docker，所有 `proxy_pass` 目标应指向 `127.0.0.1`。
