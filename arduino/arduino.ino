#include <FS.h>
#include <LittleFS.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <HTTPUpdate.h>
#include <time.h>
#include "provision_ui.h"

// 状态指示灯（丝印D2），假设对应 IO 2
#define STATUS_LED_PIN 2

/***************** 全局状态 *****************/
WebServer server(80);
DNSServer dnsServer;
const byte DNS_PORT = 53;

char ssid[33] = "";
char password[65] = "";
char mqtt_pass[40] = "";

// 运行时持久化状态
bool savedPowerState = false;
unsigned long savedEndTime = 0; // Epoch 时间

// NTP 配置
const char* ntpServer = "pool.ntp.org";
const long  gmtOffset_sec = 8 * 3600; // GMT+8
const int   daylightOffset_sec = 0;

volatile bool global_mqtt_connected = false;
volatile bool isConfigMode = false;
unsigned long configStartTime = 0;
volatile bool isPressing = false; // 全局化以便 LED 任务访问
volatile bool isFormatting = false; // 标识是否正在格式化，避免线程冲突

/***************** 环境切换 *****************/
#define IS_PROD 1  // 1: 生产环境 (MQTTS), 0: 开发环境 (MQTT)

/***************** MQTT 配置 *****************/
#if IS_PROD
  const char* mqtt_server     = "anyroom.top";
  const uint16_t mqtt_port    = 8883;
#else
  const char* mqtt_server     = "192.168.1.138";
  const uint16_t mqtt_port    = 1883;
#endif

const char* mqtt_sub_topic  = "server/msg/#";
const char* mqtt_pub_topic  = "device/msg";
const char* mqtt_topic_heartbeat = "device/heartbeat";

String chipIdStr;
String mqtt_clientIdStr;

/***************** 硬件引脚定义 *****************/
// 使用四路继电器模块的引脚
#define PIN_POWER 3    // 总电源继电器 (对应继电器1)
#define PIN_DOOR  4    // 门锁继电器 (对应继电器2)
#define PIN_RELAY3 5   // 预留继电器3
#define PIN_RELAY4 7   // 预留继电器4
#define PIN_BUTTON 9   // BOOT键引脚，用于重置

// 本地按键引脚映射 (Test.ino: 10, 9, 6, 8)
const int btnPins[4] = {10, 9, 6, 8};
const int relPins[4] = {3, 4, 5, 7};
bool lastBtnState[4] = {false, false, false, false}; // false表示之前未按下

// 继电器状态（如果你希望默认是灭的，且你的继电器是高电平触发）
#define RELAY_ON  HIGH
#define RELAY_OFF LOW

// 开门逻辑辅助变量
unsigned long doorTriggerTime = 0;
bool isDoorActive = false;
const unsigned long DOOR_OPEN_DURATION = 10000; // 开门持续10秒
unsigned long powerOffAt = 0;                  // 断电时间点 (基于 millis)
bool isPowerAutoOffEnabled = false;           // 是否开启自动断电计时

#if IS_PROD
  WiFiClientSecure wifiClient;
#else
  WiFiClient wifiClient;
#endif

PubSubClient mqttClient(wifiClient);

unsigned long lastMqttRetry = 0;
unsigned long lastHeartbeat = 0;

/***************** LittleFS 配置持久化 *****************/
void loadConfig() {
  if (LittleFS.begin(true)) {
    if (LittleFS.exists("/config.json")) {
      File configFile = LittleFS.open("/config.json", "r");
      if (configFile) {
        StaticJsonDocument<512> doc;
        DeserializationError error = deserializeJson(doc, configFile);
        if (!error) {
          strlcpy(ssid, doc["ssid"] | "", sizeof(ssid));
          strlcpy(password, doc["pass"] | "", sizeof(password));
          strlcpy(mqtt_pass, doc["mqtt_pass"] | "v50chikfc", sizeof(mqtt_pass));
          savedPowerState = doc["pwr_state"] | false;
          savedEndTime = doc["end_time"] | 0;
          Serial.println("配置加载成功");
        }
      }
      configFile.close();
    }
  }
}

void saveConfig(const char* s, const char* p, const char* m) {
  StaticJsonDocument<512> doc;
  doc["ssid"] = s;
  doc["pass"] = p;
  doc["mqtt_pass"] = m;
  doc["pwr_state"] = savedPowerState;
  doc["end_time"] = savedEndTime;

  File configFile = LittleFS.open("/config.json", "w");
  serializeJson(doc, configFile);
  configFile.close();
  Serial.println("配置已持久化");
}

// 专门用于保存状态的轻量级函数
void saveState() {
  StaticJsonDocument<512> doc;
  // 先读取现有配置，保留 ssid 等信息
  if (LittleFS.exists("/config.json")) {
    File readFile = LittleFS.open("/config.json", "r");
    deserializeJson(doc, readFile);
    readFile.close();
  }
  
  doc["pwr_state"] = savedPowerState;
  doc["end_time"] = savedEndTime;

  File configFile = LittleFS.open("/config.json", "w");
  serializeJson(doc, configFile);
  configFile.close();
  Serial.println("状态已持久化");
}

/***************** WebServer 处理 *****************/
void handleRoot() {
  String html = String(PROVISION_HTML);
  html.replace("%CHIPID%", String((uint32_t)ESP.getEfuseMac(), HEX));
  server.send(200, "text/html", html);
}

void handleScan() {
  int n = WiFi.scanComplete();
  
  if (n == -2) {
    // 扫描未开始，触发异步扫描
    WiFi.scanNetworks(true);
    server.send(202, "application/json", "{\"status\":\"scanning\"}");
    return;
  }
  
  if (n == -1) {
    // 扫描正在进行
    server.send(202, "application/json", "{\"status\":\"scanning\"}");
    return;
  }

  // 扫描完成，构造结果
  StaticJsonDocument<1024> doc;
  JsonArray array = doc.to<JsonArray>();
  
  for (int i = 0; i < n && i < 15; ++i) {
    JsonObject obj = array.createNestedObject();
    obj["ssid"] = WiFi.SSID(i);
    obj["rssi"] = WiFi.RSSI(i);
  }
  
  // 清理扫描结果，准备下次
  WiFi.scanDelete();
  
  String response;
  serializeJson(array, response);
  server.send(200, "application/json", response);
}

void handleSave() {
  if (server.hasArg("plain") == false) {
    server.send(400, "text/plain", "Body missing");
    return;
  }
  
  StaticJsonDocument<256> doc;
  deserializeJson(doc, server.arg("plain"));
  
  const char* s = doc["ssid"];
  const char* p = doc["pass"];
  const char* m = doc["mqtt"];
  
  Serial.print("收到保存请求 - SSID: "); Serial.print(s);
  Serial.print(", MQTT: "); Serial.println(m);
  
  saveConfig(s, p, m);
  server.send(200, "application/json", "{\"status\":\"ok\"}");
  
  delay(1000);
  Serial.println("配置已保存，正在重启...");
  ESP.restart();
}

/***************** 模式切换 *****************/
void enterConfigMode() {
  isConfigMode = true;
  WiFi.mode(WIFI_AP);
  String apName = "unmanned-setup";
  WiFi.softAP(apName.c_str());
  
  dnsServer.start(DNS_PORT, "*", WiFi.softAPIP());
  
  server.on("/", HTTP_GET, handleRoot);
  server.on("/api/scan", HTTP_GET, handleScan);
  server.on("/api/save", HTTP_POST, handleSave);
  server.onNotFound(handleRoot); 
  server.begin();
  
  Serial.println("\n***********************************");
  Serial.println("* 进入配网模式: " + apName);
  Serial.print("* 请访问 IP: "); Serial.println(WiFi.softAPIP());
  Serial.println("***********************************\n");
  configStartTime = millis();
}

void setup_wifi() {
  loadConfig();
  
  if (strlen(ssid) > 0) {
    WiFi.mode(WIFI_STA);
    WiFi.begin(ssid, password);
    Serial.print("尝试连接 Wi-Fi: ");
    Serial.println(ssid);
    
    int counter = 0;
    while (WiFi.status() != WL_CONNECTED && counter < 20) {
      delay(500);
      Serial.print(".");
      counter++;
    }
    
    if (WiFi.status() == WL_CONNECTED) {
      Serial.println("\nWi-Fi 已连接，IP: " + WiFi.localIP().toString());
      return;
    }
    Serial.println("\n连接超时，进入配网模式");
  } else {
    Serial.println("无保存配置，进入配网模式");
  }
  
  enterConfigMode();
}

/***************** MQTT 逻辑 *****************/
void sendResponse(const char* originalMsg, const char* status, const char* requestId) {
  if (requestId == NULL || strlen(requestId) == 0) return;
  
  StaticJsonDocument<512> respDoc;
  respDoc["id"] = chipIdStr;
  respDoc["msg"] = originalMsg;
  respDoc["status"] = status;
  respDoc["requestId"] = requestId;
  
  // 增加实时状态反馈
  respDoc["pwr"] = (digitalRead(PIN_POWER) == RELAY_ON) ? 1 : 0;
  respDoc["door"] = (digitalRead(PIN_DOOR) == RELAY_ON) ? 1 : 0;
  
  char buffer[256];
  serializeJson(respDoc, buffer);
  mqttClient.publish("device/msg/response", buffer);
  Serial.print(">> 发送业务响应: "); Serial.println(buffer);
}

void doOTAUpdate(const char* url) {
  Serial.println("\n>> 收到指令，开始远程升级 OTA...");
  Serial.print(">> 固件下载地址: "); Serial.println(url);

  // 【安全修复】OTA升级前，必须主动断开 MQTT 并清理现有的 SSL 上下文，释放堆内存 (约 30KB)
  // 否则并发复用 wifiClient 会导致堆内存不足 (OOM) 或底层 SSL 崩溃
  mqttClient.disconnect();
  wifiClient.stop();
  delay(100);

  // 根据当前环境，wifiClient 可能是 WiFiClientSecure (生产) 或 WiFiClient (开发)
  // 生产环境已经在 setup() 中调用了 wifiClient.setInsecure()，所以支持 HTTPS 且无需验证证书
  t_httpUpdate_return ret = httpUpdate.update(wifiClient, url);

  switch(ret) {
    case HTTP_UPDATE_FAILED:
      Serial.printf(">> 升级失败! 错误代码: (%d): %s\n", httpUpdate.getLastError(), httpUpdate.getLastErrorString().c_str());
      break;
    case HTTP_UPDATE_NO_UPDATES:
      Serial.println(">> 无新版本。");
      break;
    case HTTP_UPDATE_OK:
      Serial.println(">> 升级成功，正在重启...");
      break;
  }
}

unsigned long getEpochTime() {
  time_t now;
  struct tm timeinfo;
  if (!getLocalTime(&timeinfo)) {
    return 0;
  }
  time(&now);
  return (unsigned long)now;
}

void mqttCallback(char* topic, byte* payload, unsigned int length) {
  if (length > 512) return; // 防止栈溢出（根据实际业务的最大消息长度调整）
  char json[length + 1];
  memcpy(json, payload, length);
  json[length] = '\0';
  Serial.print("MQTT 收到消息 ["); Serial.print(topic); Serial.print("]: "); Serial.println(json);

  StaticJsonDocument<512> doc;
  if (deserializeJson(doc, json)) return;

  const char* msg = doc["msg"] | "";
  const char* requestId = doc["requestId"] | "";
  
  if (strcmp(msg, "upgrade") == 0) {
    const char* url = doc["url"];
    if (url != NULL && strlen(url) > 0) {
      sendResponse(msg, "starting", requestId); // 先回复后端正在开始升级
      delay(500); // 给一点时间确保 MQTT 消息发送出去
      doOTAUpdate(url);
    } else {
      sendResponse(msg, "error_missing_url", requestId);
    }
  }
  else if (strcmp(msg, "powerOn") == 0) {
    Serial.println("\n[MQTT 指令] 收到 powerOn (开启总电源)");
    digitalWrite(PIN_POWER, RELAY_ON);
    delay(100); // 增加延时，防止双继电器同时吸合瞬间电流过大导致重启(timeout原因)
    // 恢复原有逻辑：用户希望在通电期间门锁保持常开，方便用户出入
    digitalWrite(PIN_DOOR, RELAY_ON); 
    Serial.println(">> 已执行: 总电源继电器 ON，门锁继电器 ON");

    if (doc.containsKey("duration")) {
      unsigned long duration = doc["duration"];
      if (duration > 0) {
        powerOffAt = millis() + (duration * 1000);
        isPowerAutoOffEnabled = true;
        
        // 记录绝对结束时间用于重启恢复
        unsigned long currentEpoch = getEpochTime();
        if (currentEpoch > 0) {
          savedEndTime = currentEpoch + duration;
        } else {
          savedEndTime = 0; // 如果当前还没同步到时间，重启后只能靠 savedPowerState 盲开
        }
        Serial.print(">> 设置自动断电倒计时(秒): ");
        Serial.println(duration);
      } else {
        isPowerAutoOffEnabled = false;
        savedEndTime = 0;
      }
    } else {
      isPowerAutoOffEnabled = false;
      savedEndTime = 0;
    }
    savedPowerState = true;
    saveState();
    sendResponse(msg, "ok", requestId);
  } 
  else if (strcmp(msg, "powerOff") == 0) {
    Serial.println("\n[MQTT 指令] 收到 powerOff (关闭总电源)");
    digitalWrite(PIN_POWER, RELAY_OFF);
    delay(100);
    digitalWrite(PIN_DOOR, RELAY_OFF); // 电源关闭时，门锁恢复锁定
    isPowerAutoOffEnabled = false;
    
    savedPowerState = false;
    savedEndTime = 0;
    saveState();
    
    Serial.println(">> 已执行: 总电源继电器 OFF，门锁继电器 OFF");
    
    sendResponse(msg, "ok", requestId);
  }
  else if (strcmp(msg, "openDoor") == 0) {
    Serial.println("\n[MQTT 指令] 收到 openDoor (单次开门指令)");
    digitalWrite(PIN_DOOR, RELAY_ON);
    doorTriggerTime = millis();
    isDoorActive = true;
    Serial.println(">> 已执行: 门锁继电器 ON (自动复位倒计时开启)");
    
    sendResponse(msg, "ok", requestId);
  }
  else if (strcmp(msg, "queryStatus") == 0) {
    sendResponse(msg, "ok", requestId);
  }
}

// 独立的 LED 状态处理任务 (FreeRTOS 任务)
// 放在核心 0 或 1 均可，这样主循环的阻塞不会影响呼吸灯的丝滑度
void statusLEDTask(void* parameter) {
  for (;;) {
    if (isFormatting) {
      // 正在格式化时常亮
      digitalWrite(STATUS_LED_PIN, HIGH);
    } else if (isConfigMode) {
      // 配网模式下：快速闪烁
      digitalWrite(STATUS_LED_PIN, (millis() / 100) % 2);
    } else if (isPressing) {
      // 按键按住时：超快闪烁反馈
      digitalWrite(STATUS_LED_PIN, (millis() / 50) % 2);
    } else if (global_mqtt_connected) {
      // 连上后常亮 (调整为 50% 亮度，更温和不刺眼)
      analogWrite(STATUS_LED_PIN, 128);
    } else {
      // 未连接 MQTT：呼吸灯 (3.0 次方 Gamma 校正，2.5s 周期)
      float phase = (millis() % 2500) / 2500.0;
      float sinVal = (sin(phase * 6.28318 - 1.5708) + 1.0) / 2.0;
      int brightness = pow(sinVal, 3.0) * 255.0;
      analogWrite(STATUS_LED_PIN, brightness);
    }
    vTaskDelay(20 / portTICK_PERIOD_MS); // 50Hz 刷新率
  }
}

void reconnect_mqtt() {
  if (isConfigMode || mqttClient.connected()) return;

  // 必须确保 Wi-Fi 已连接且获取了 IP 才能发起 MQTT 连接
  if (WiFi.status() != WL_CONNECTED) return;

  unsigned long now = millis();
  if (now - lastMqttRetry > 5000) {
    lastMqttRetry = now;
    Serial.println("正在尝试连接 MQTT...");
    
    // 强制关闭并清理旧的 SSL 状态，释放内存，防止 Load access fault 崩溃
    wifiClient.stop(); 
    delay(50); // 给系统一点时间回收内存

    // 使用栈内存构造 payload，避免使用 String 对象导致堆内存碎片化
    char willMsg[128];
    snprintf(willMsg, sizeof(willMsg), "{\"id\":\"%s\",\"status\":\"offline\"}", chipIdStr.c_str());
    
    // 直接使用 String.c_str() 作为客户端 ID 和 用户名，避免悬挂指针
    if (mqttClient.connect(mqtt_clientIdStr.c_str(), chipIdStr.c_str(), mqtt_pass, "device/status", 1, true, willMsg)) {
      Serial.println("MQTT 连接成功");
      mqttClient.subscribe(mqtt_sub_topic);
      
      char onlineMsg[128];
      snprintf(onlineMsg, sizeof(onlineMsg), "{\"id\":\"%s\",\"status\":\"online\"}", chipIdStr.c_str());
      mqttClient.publish("device/status", onlineMsg);
    } else {
      Serial.print("MQTT 连接失败, 错误码: "); Serial.println(mqttClient.state());
    }
  }
}

void setup() {
  chipIdStr = String((uint32_t)ESP.getEfuseMac(), HEX);
  chipIdStr.toUpperCase();
  mqtt_clientIdStr = "unmanned-" + chipIdStr;

  Serial.begin(115200);
  delay(1000); // 增加延迟，防止串口初始乱码
  Serial.println("\n\n\n");
  Serial.println("================================");
  Serial.println("=    DEVICE STARTUP (115200)   =");
  Serial.println("================================");
  
  // 初始化 D2 状态指示灯
  pinMode(STATUS_LED_PIN, OUTPUT);
  digitalWrite(STATUS_LED_PIN, LOW);

  // 初始化所有本地按键
  for(int i=0; i<4; i++) {
    pinMode(btnPins[i], INPUT_PULLUP);
  }
  
  // 继电器安全初始化：先设为OUTPUT，再写HIGH（关）
  pinMode(PIN_RELAY3, OUTPUT);
  pinMode(PIN_RELAY4, OUTPUT);
  pinMode(PIN_POWER, OUTPUT);
  pinMode(PIN_DOOR, OUTPUT);
  
  digitalWrite(PIN_POWER, RELAY_OFF);
  delay(100);
  digitalWrite(PIN_DOOR, RELAY_OFF);
  delay(100);
  digitalWrite(PIN_RELAY3, RELAY_OFF);
  delay(100);
  digitalWrite(PIN_RELAY4, RELAY_OFF);
  
  setup_wifi();

  // 配置 NTP
  configTime(gmtOffset_sec, daylightOffset_sec, ntpServer);
  Serial.println(">> NTP 服务已启动");

  // 重启后的“硬件”初步状态恢复：如果记录是开启，先合上继电器
  if (savedPowerState) {
    digitalWrite(PIN_POWER, RELAY_ON);
    digitalWrite(PIN_DOOR, RELAY_ON);
    Serial.println(">> [RECOVERY] 检测到重启前为开启状态，初步恢复继电器 ON");
  }

#if IS_PROD
  wifiClient.setInsecure();
  Serial.println(">> MQTT 模式: 生产环境 (MQTTS/8883)");
#else
  Serial.println(">> MQTT 模式: 开发环境 (MQTT/1883)");
#endif

  mqttClient.setServer(mqtt_server, mqtt_port);
  mqttClient.setCallback(mqttCallback);
  
  // 生产环境下缩短 TCP 超时时间，防止 reconnect_mqtt 阻塞过久导致业务响应迟钝
  #if IS_PROD
    wifiClient.setTimeout(3); 
  #endif

  // 启动 LED 独立任务
  xTaskCreate(statusLEDTask, "StatusLED", 2048, NULL, 1, NULL);
}

void loop() {
  if (isConfigMode) {
    dnsServer.processNextRequest();
    server.handleClient();
    // LED 逻辑已移至 statusLEDTask
  } else {
    reconnect_mqtt();
    
    global_mqtt_connected = mqttClient.connected();
    
    // 重启后的“时长”判断重连逻辑
    static bool recoveryChecked = false;
    if (!recoveryChecked && !isConfigMode) {
      unsigned long nowEpoch = getEpochTime();
      if (nowEpoch > 0) { // 时间已同步
        recoveryChecked = true;
        Serial.print(">> [RECOVERY] 时间已同步: "); Serial.println(nowEpoch);
        if (savedPowerState) {
          if (savedEndTime > 0) {
            if (nowEpoch < savedEndTime) {
              // 还在有效期内，更新本地倒计时
              powerOffAt = millis() + (savedEndTime - nowEpoch) * 1000;
              isPowerAutoOffEnabled = true;
              Serial.print(">> [RECOVERY] 仍在 duration 内，恢复自动断电计时(秒): ");
              Serial.println(savedEndTime - nowEpoch);
            } else {
              // 已过期，执行断电
              digitalWrite(PIN_POWER, RELAY_OFF);
              digitalWrite(PIN_DOOR, RELAY_OFF);
              isPowerAutoOffEnabled = false;
              savedPowerState = false;
              savedEndTime = 0;
              saveState();
              Serial.println(">> [RECOVERY] Duration 已过期，执行断电并清除状态");
            }
          } else {
            // 无 duration 的常开状态，保持 ON 即可
            Serial.println(">> [RECOVERY] 状态为常开，保持继电器 ON");
          }
        }
      }
    }

    if (global_mqtt_connected) {
      mqttClient.loop();
    }
      
    // 【安全修复】门锁自动复位逻辑必须放在 MQTT 连通性判断之外
    // 否则如果开门后瞬间断网，门将永远无法自动关闭
    if (isDoorActive && (millis() - doorTriggerTime >= DOOR_OPEN_DURATION)) {
      if (digitalRead(PIN_POWER) == RELAY_OFF) {
        digitalWrite(PIN_DOOR, RELAY_OFF);
        isDoorActive = false;
        Serial.println(">> 门锁已自动复位（关闭）");
      } else {
        isDoorActive = false; 
      }
    }

    // 心跳
    unsigned long now = millis();
    if (now - lastHeartbeat > 10000) {
      lastHeartbeat = now;
      if (global_mqtt_connected) {
        char buffer[128];
        int pwrState = (digitalRead(PIN_POWER) == RELAY_ON) ? 1 : 0;
        int doorState = (digitalRead(PIN_DOOR) == RELAY_ON) ? 1 : 0;
        
        snprintf(buffer, 128, "{\"id\":\"%s\",\"msg\":\"ping\",\"pwr\":%d,\"door\":%d,\"ts\":%lu}", 
                 chipIdStr.c_str(), pwrState, doorState, millis());
        mqttClient.publish(mqtt_topic_heartbeat, buffer);
      }
    }

    // ==========================================
    // 本地离线安全断电检查 (增加优先级逻辑)
    // ==========================================
    if (isPowerAutoOffEnabled && (long)(millis() - powerOffAt) >= 0) {
      // 优先级逻辑：
      // 1. 如果 MQTT 连着，我们给后端留 5 分钟的宽限期（处理网络波动或续费延迟）
      // 2. 如果 MQTT 断了，立即执行本地保护
      bool isSevereTimeout = (millis() - powerOffAt > 300000); // 5分钟严重超时
      
      if (!global_mqtt_connected || isSevereTimeout) {
        digitalWrite(PIN_POWER, RELAY_OFF);
        delay(100);
        digitalWrite(PIN_DOOR, RELAY_OFF);
        isPowerAutoOffEnabled = false;
        if (!global_mqtt_connected) {
          Serial.println("\n[SAFETY] 检测到网络离线且订单结束，执行本地自动断电保护 !!!");
        } else {
          Serial.println("\n[SAFETY] 订单严重超时且后端无指令，执行本地强制断电 !!!");
        }
      }
    }
  }

  // ==========================================
  // 本地按键控制 (短按切换，BOOT按键长按重置)
  // ==========================================
  for (int i = 0; i < 4; i++) {
    bool currentPressed = (digitalRead(btnPins[i]) == LOW);
    if (currentPressed && !lastBtnState[i]) { // 现在按下，且之前没按下
      delay(20); // 消抖
      if (digitalRead(btnPins[i]) == LOW) {
        if (i != 1) { // 对于非 BOOT 键，短按直接翻转继电器
          digitalWrite(relPins[i], !digitalRead(relPins[i]));
          Serial.print(">> 本地按键触发继电器: "); Serial.println(relPins[i]);
        }
      }
    }
    lastBtnState[i] = currentPressed;
  }

  // 特殊处理 BOOT 键 (索引1，IO9) 长按重置
  static uint32_t pressStart = 0;
  // isPressing 已移至全局
  static bool hasLoggedAction = false;
  bool currentPressed = (digitalRead(PIN_BUTTON) == LOW);

  if (currentPressed) {
    if (!isPressing) {
      pressStart = millis();
      isPressing = true;
      hasLoggedAction = false;
    }
    
    uint32_t pressDuration = millis() - pressStart;
    
    // 基础消抖：按下超过 50ms 后才开始处理
    if (pressDuration > 50) {
      if (!hasLoggedAction) {
        Serial.println("\n[SYSTEM] 检测到 BOOT 按键按下，长按 5s 将恢复出厂设置...");
        hasLoggedAction = true;
      }
      
      // 视觉反馈：已由独立的 statusLEDTask 处理，不在主循环中并发操作 GPIO
      if (pressDuration >= 5000) {
        // 达到 5 秒，触发重置
        isFormatting = true; // 通知 statusLEDTask 变为常亮
        Serial.println("[SYSTEM] !!! 触发强制重置 !!!");
        Serial.println("[SYSTEM] 正在格式化文件系统并清除 Wi-Fi 信息...");
        
        LittleFS.format();
        WiFi.disconnect(true);
        delay(1000);
        
        Serial.println("[SYSTEM] 重置完毕，设备正在重启...");
        ESP.restart();
      }
    }
  } else {
    if (isPressing) {
      uint32_t pressDuration = millis() - pressStart;
      if (pressDuration > 50 && pressDuration < 2000) {
        // 短按，翻转门锁继电器
        digitalWrite(PIN_DOOR, !digitalRead(PIN_DOOR));
        Serial.println(">> 短按 BOOT 键，翻转门锁继电器");
      } else if (millis() - pressStart < 5000) {
        Serial.println("[SYSTEM] 按键提前松开，取消重置计时。");
      }
      isPressing = false;
      hasLoggedAction = false;
      // LED 任务会自动同步状态，无需在此 digitalWrite
    }
    pressStart = 0;
  }
}
