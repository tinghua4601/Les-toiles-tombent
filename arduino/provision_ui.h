#ifndef PROVISION_UI_H
#define PROVISION_UI_H

const char PROVISION_HTML[] PROGMEM = R"=====(
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>设备网联初始化</title>
    <style>
        * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            margin: 0;
            padding: 0;
            overflow-x: hidden;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            align-items: center;
            min-height: 100vh;
            background: #0f172a;
            padding: 20px 15px;
        }

        /* 液态背景动画 */
        .liquid-bg {
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            z-index: -1;
            filter: blur(80px);
            background: linear-gradient(45deg, #1e293b, #0f172a);
        }
        .blob {
            position: absolute;
            width: 500px;
            height: 500px;
            background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 50%, #d946ef 100%);
            border-radius: 50%;
            opacity: 0.4;
            animation: move 20s infinite alternate;
        }
        .blob:nth-child(2) {
            background: linear-gradient(135deg, #d946ef 0%, #3b82f6 100%);
            width: 400px;
            height: 400px;
            right: -100px;
            top: -100px;
            animation-duration: 25s;
            animation-delay: -5s;
        }
        @keyframes move {
            from { transform: translate(-10%, -10%) rotate(0deg); }
            to { transform: translate(10%, 10%) rotate(360deg); }
        }

        .container {
            width: 100%;
            max-width: 450px;
            display: flex;
            flex-direction: column;
            gap: 20px;
        }

        /* 毛玻璃容器 - 块状设计 */
        .glass-card {
            background: rgba(255, 255, 255, 0.06);
            backdrop-filter: blur(15px);
            -webkit-backdrop-filter: blur(15px);
            border: 1px solid rgba(255, 255, 255, 0.1);
            border-radius: 20px;
            padding: 20px;
            color: white;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
            animation: fadeIn 0.5s ease-out;
        }

        @keyframes fadeIn {
            from { opacity: 0; transform: translateY(10px); }
            to { opacity: 1; transform: translateY(0); }
        }

        h1 { margin: 0; font-size: 24px; font-weight: 600; text-align: center; color: #fff; letter-spacing: -0.5px; }
        .chip-id { display: block; text-align: center; color: rgba(255, 255, 255, 0.4); font-size: 12px; margin-top: 8px; letter-spacing: 1px; }

        .section-header {
            display: flex;
            align-items: center;
            margin-bottom: 16px;
            gap: 10px;
        }
        .section-title { font-size: 14px; font-weight: 600; color: rgba(255, 255, 255, 0.8); text-transform: uppercase; letter-spacing: 1px; }
        .badge { background: rgba(59, 130, 246, 0.2); color: #60a5fa; padding: 4px 10px; border-radius: 20px; font-size: 11px; font-weight: 600; }

        .form-group { margin-bottom: 18px; }
        .label { display: block; font-size: 12px; font-weight: 600; color: rgba(255, 255, 255, 0.5); margin-bottom: 8px; margin-left: 4px; }
        
        input {
            width: 100%;
            background: rgba(0, 0, 0, 0.2);
            border: 1px solid rgba(255, 255, 255, 0.05);
            border-radius: 14px;
            padding: 14px 16px;
            color: white;
            font-size: 14px;
            outline: none;
            transition: all 0.3s;
        }
        input:focus { border-color: #3b82f6; background: rgba(0, 0, 0, 0.3); box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.15); }

        /* Wi-Fi 列表 */
        .wifi-list {
            max-height: 250px;
            overflow-y: auto;
            margin-top: 5px;
            border-radius: 14px;
        }
        .wifi-item {
            padding: 14px;
            margin-bottom: 8px;
            background: rgba(255, 255, 255, 0.03);
            border: 1px solid rgba(255, 255, 255, 0.05);
            border-radius: 14px;
            cursor: pointer;
            transition: all 0.2s;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .wifi-item:hover { background: rgba(255, 255, 255, 0.08); transform: scale(1.02); }
        .wifi-name { font-size: 14px; font-weight: 500; color: rgba(255, 255, 255, 0.9); }
        .wifi-rssi { font-size: 11px; color: rgba(255, 255, 255, 0.3); }

        button {
            width: 100%;
            padding: 16px;
            background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%);
            border: none;
            border-radius: 16px;
            color: white;
            font-size: 15px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.3s;
            margin-top: 5px;
            box-shadow: 0 4px 15px rgba(37, 99, 235, 0.2);
        }
        button:hover { transform: translateY(-2px); box-shadow: 0 8px 25px rgba(37, 99, 235, 0.4); }
        button:active { transform: translateY(0); }
        button:disabled { opacity: 0.5; cursor: not-allowed; }

        .loader { width: 18px; height: 18px; border: 2px solid rgba(255,255,255,0.2); border-top-color: white; border-radius: 50%; animation: spin 0.8s linear infinite; display: inline-block; vertical-align: middle; margin-right: 8px; }
        @keyframes spin { to { transform: rotate(360deg); } }

        .success-msg { text-align: center; padding: 20px 0; }
        .success-icon { 
            width: 64px; height: 64px; background: rgba(16, 185, 129, 0.1); color: #10b981; 
            border-radius: 50%; display: flex; align-items: center; justify-content: center; 
            font-size: 32px; margin: 0 auto 20px auto; 
        }

        /* 优化滚动条 */
        ::-webkit-scrollbar { width: 5px; }
        ::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.1); border-radius: 10px; }
    </style>
</head>
<body>
    <div class="liquid-bg">
        <div class="blob"></div>
        <div class="blob"></div>
    </div>

    <div class="container">
        <!-- 块 1: 标题 -->
        <header class="glass-card" id="headerBlock">
            <h1>设备网联</h1>
            <span class="chip-id" id="chipIdDisplay">DEVICE: %CHIPID%</span>
        </header>

        <div id="setupArea" style="display: flex; flex-direction: column; gap: 20px;">
            <!-- 块 2: 网络扫描 -->
            <section class="glass-card">
                <div class="section-header">
                    <span class="section-title">选择网络</span>
                    <span class="badge" id="scanStatus">自动扫描中</span>
                </div>
                <div class="wifi-list" id="wifiList">
                    <div style="padding: 30px; text-align: center; color: rgba(255,255,255,0.2); font-size: 13px;">
                        <div class="loader"></div> 正在搜索附近 Wi-Fi...
                    </div>
                </div>
            </section>

            <!-- 块 3: 配置详情 -->
            <section class="glass-card">
                <div class="section-header">
                    <span class="section-title">配置信息</span>
                </div>
                <div class="form-group">
                    <span class="label">Wi-Fi 名称 (SSID)</span>
                    <input type="text" id="ssid" placeholder="手动输入或点击上方列表">
                </div>
                <div class="form-group">
                    <span class="label">Wi-Fi 密码</span>
                    <input type="password" id="pass" placeholder="输入网络连接密码">
                </div>
                <div class="form-group">
                    <span class="label">MQTT 校验码</span>
                    <input type="text" id="mqtt" placeholder="后台权限验证码">
                </div>
                <button id="saveBtn" onclick="saveConfig()">同步并重启设备</button>
            </section>
        </div>

        <!-- 成功块 -->
        <section class="glass-card" id="successCard" style="display: none;">
            <div class="success-msg">
                <div class="success-icon">✓</div>
                <h2 style="margin: 0; font-size: 20px;">配置已同步</h2>
                <p style="color: rgba(255,255,255,0.5); font-size: 14px; line-height: 1.6; margin: 15px 0 0 0;">
                    设备正在连接指定网络...<br/>请返回小程序查看设备实时状态。
                </p>
            </div>
        </section>
    </div>

    <script>
        const chipId = "%CHIPID%";
        document.getElementById('chipIdDisplay').innerText = "设备编号: " + chipId.toUpperCase();

        async function scanWifi() {
            try {
                const response = await fetch('/api/scan');
                const data = await response.json();
                
                if (data.status === 'scanning') {
                    document.getElementById('scanStatus').innerText = '正在扫描...';
                    setTimeout(scanWifi, 2000);
                    return;
                }

                document.getElementById('scanStatus').innerText = '发现 ' + (data.length || 0) + ' 个网络';
                const list = document.getElementById('wifiList');
                list.innerHTML = '';
                
                if (data.length === 0) {
                    list.innerHTML = '<div style="padding: 30px; text-align: center; color: rgba(255,255,255,0.2);">未找到可用网络</div>';
                    setTimeout(scanWifi, 5000);
                    return;
                }

                data.forEach(net => {
                    const item = document.createElement('div');
                    item.className = 'wifi-item';
                    item.innerHTML = `
                        <span class="wifi-name">${net.ssid}</span>
                        <span class="wifi-rssi">${net.rssi} dBm</span>
                    `;
                    item.onclick = () => {
                        document.getElementById('ssid').value = net.ssid;
                        // 震动反馈 (如果设备支持)
                        if (window.navigator.vibrate) window.navigator.vibrate(10);
                        document.getElementById('pass').focus();
                    };
                    list.appendChild(item);
                });
                
                // 每10秒自动刷新一次
                setTimeout(scanWifi, 10000);
            } catch (e) {
                console.error("Scan error", e);
                setTimeout(scanWifi, 5000);
            }
        }

        async function saveConfig() {
            const ssid = document.getElementById('ssid').value;
            const pass = document.getElementById('pass').value;
            const mqtt = document.getElementById('mqtt').value;
            const btn = document.getElementById('saveBtn');

            if (!ssid || !mqtt) {
                alert("请完整填写 SSID 和校验码");
                return;
            }

            btn.disabled = true;
            btn.innerHTML = '<div class="loader"></div> 正在同步配置...';

            try {
                const response = await fetch('/api/save', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ssid, pass, mqtt })
                });

                if (response.ok) {
                    document.getElementById('setupArea').style.display = 'none';
                    document.getElementById('headerBlock').style.display = 'none';
                    document.getElementById('successCard').style.display = 'block';
                } else {
                    alert("同步失败，请重试");
                    btn.disabled = false;
                    btn.innerText = "重新尝试同步";
                }
            } catch (e) {
                alert("连接超时"); // 可能由于设备正在重启导致连接断开
                document.getElementById('setupArea').style.display = 'none';
                document.getElementById('successCard').style.display = 'block';
            }
        }

        setTimeout(scanWifi, 1000);
    </script>
</body>
</html>
)=====";

#endif
