# Nginx 端口冲突及 Docker 代理解决方案手册

本文档记录了在服务器上处理宿主机项目与 Docker 容器 Nginx 端口冲突的解决方案。

## 1. 问题背景
- **现状**：Docker 容器（如 `jiacheng-nginx`）占用了宿主机的 80 和 443 端口。
- **需求**：宿主机上有独立运行的项目（端口 1116/1117），需要通过域名访问且不影响 Docker 容器内的原有服务。

## 2. 核心运维命令备份

| 功能 | 命令 |
| :--- | :--- |
| **查看端口占用** | `sudo lsof -i :80` 或 `sudo netstat -tunlp | grep :80` |
| **找到目标容器** | `sudo docker ps` (查看哪台机器映射了 `0.0.0.0:80`) |
| **查看挂载目录** | `sudo docker inspect <容器名> | grep -A 20 "Mounts"` |
| **注入证书到容器** | `sudo docker cp <宿主机路径> <容器名>:<容器内路径>` |
| **测试配置语法** | `sudo docker exec <容器名> nginx -t` |
| **热重载配置** | `sudo docker exec <容器名> nginx -s reload` |
| **查看实时日志** | `sudo docker logs -f <容器名>` |

---

## 3. Nginx 常用命令汇总

### 宿主机场景 (直接运行 Nginx)
| 命令 | 说明 |
| :--- | :--- |
| `sudo nginx -t` | 检查配置文件语法是否正确 |
| `sudo nginx -s reload` | 不停止服务的情况下重新加载配置 |
| `sudo systemctl restart nginx` | 重启 Nginx 服务 |
| `sudo systemctl status nginx` | 查看 Nginx 运行状态 |
| `sudo systemctl enable nginx` | 设置 Nginx 开机自启 |
| `tail -f /var/log/nginx/error.log` | 实时查看错误日志 |
| `tail -f /var/log/nginx/access.log` | 实时查看访问日志 |

### Docker 场景 (在容器内运行 Nginx)
| 命令 | 说明 |
| :--- | :--- |
| `sudo docker exec <容器名> nginx -t` | 检查容器内配置文件语法 |
| `sudo docker exec <容器名> nginx -s reload` | 让容器内 Nginx 重新加载配置 |
| `sudo docker restart <容器名>` | 重启整个 Nginx 容器 |
| `sudo docker logs -f <容器名>` | 查看容器的实时标准输出/错误日志 |
| `sudo docker exec -it <容器名> sh` | 进入容器内部终端 |

---

## 4. 解决方案：Docker Nginx 反向代理回宿主机

### 步骤 A：注入 SSL 证书
由于容器可能没有挂载宿主机的证书目录，需手动拷贝（注意：重启容器后需重新拷贝）：
```bash
# 在容器内创建证书存放目录
sudo docker exec jiacheng-nginx mkdir -p /etc/nginx/certs

# 将宿主机的证书文件夹拷贝到容器内部
sudo docker cp /home/ubuntu/neighborhood_link/. jiacheng-nginx:/etc/nginx/certs/
```

### 步骤 B：修改容器对应的 Nginx 配置文件
修改宿主机上被挂载的配置文件（例如：`/home/ubuntu/jiacheng/nginx/conf/nginx.conf`）。

在 `http { ... }` 块内追加以下 `server` 配置：

```nginx
# ========== 站点 1：neighbor.selfroom.top ==========
server {
    listen 80;
    server_name neighbor.selfroom.top;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl;
    server_name neighbor.selfroom.top;

    # 路径使用容器内的证书路径
    ssl_certificate /etc/nginx/certs/neighbor.selfroom.top_nginx/neighbor.selfroom.top_bundle.crt;
    ssl_certificate_key /etc/nginx/certs/neighbor.selfroom.top_nginx/neighbor.selfroom.top.key;

    location / {
        # 172.17.0.1 是 Docker 默认的宿主机网关 IP
        proxy_pass http://172.17.0.1:1116;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}

# ========== 站点 2：unmanned.selfroom.top ==========
server {
    listen 80;
    server_name unmanned.selfroom.top;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl;
    server_name unmanned.selfroom.top;

    ssl_certificate /etc/nginx/certs/unmanned.selfroom.top_nginx/unmanned.selfroom.top_bundle.crt;
    ssl_certificate_key /etc/nginx/certs/unmanned.selfroom.top_nginx/unmanned.selfroom.top.key;

    location / {
        proxy_pass http://172.17.0.1:1117;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

### 步骤 C：验证与生效
```bash
# 1. 验证容器内 Nginx 配置语法
sudo docker exec jiacheng-nginx nginx -t

# 2. 如果显示 successful，重载 Nginx
sudo docker exec jiacheng-nginx nginx -s reload
```

---

## 4. 进阶建议（永久生效）
为了避免容器重启导致证书丢失或配置失效，建议修改 `docker-compose.yml`：
1. **挂载证书目录**：
   ```yaml
   volumes:
     - /home/ubuntu/neighborhood_link:/etc/nginx/certs:ro
   ```
2. **挂载子配置目录**：
   将 Nginx 配置拆分为多个文件，放在 `conf.d/` 目录下并挂载。
