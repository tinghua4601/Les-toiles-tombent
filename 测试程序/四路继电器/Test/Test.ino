//按住SW2/BOOT键插电，可以使模块强制进入下载模式
//下载完成后请重新插电方可运行新的程序
//该示例效果为使用4个板载按键分别控制四路继电器
//单击对应按键则打开或关闭对应继电器
//模块购买地址  https://item.taobao.com/item.htm?ft=t&id=857967107844

// 定义按键引脚
const int button1Pin = 10;
const int button2Pin = 9;
const int button3Pin = 6;
const int button4Pin = 8;

// 定义GPIO引脚
const int relay1Pin = 3;
const int relay2Pin = 4;
const int relay3Pin = 5;
const int relay4Pin = 7;

// 存储按键状态
bool lastButtonState[4] = {HIGH, HIGH, HIGH, HIGH}; // 初始化为HIGH状态

void setup() {
  delay(500);
  Serial.begin(115200);
  // 初始化按键引脚为输入
  pinMode(button1Pin, INPUT_PULLUP);
  pinMode(button2Pin, INPUT_PULLUP);
  pinMode(button3Pin, INPUT_PULLUP);
  pinMode(button4Pin, INPUT_PULLUP);
  
  // 初始化GPIO引脚为输出
  pinMode(relay1Pin, OUTPUT);
  pinMode(relay2Pin, OUTPUT);
  pinMode(relay3Pin, OUTPUT);
  pinMode(relay4Pin, OUTPUT);
  
  // 初始化relay为低电平
  digitalWrite(relay1Pin, HIGH);
  delay(500);
  digitalWrite(relay2Pin, HIGH);
  delay(500);
  digitalWrite(relay3Pin, HIGH);
  delay(500);
  digitalWrite(relay4Pin, HIGH);


}

void loop() {
  // 读取按键状态
  bool buttonState[4];
  buttonState[0] = digitalRead(button1Pin);
  buttonState[1] = digitalRead(button2Pin);
  buttonState[2] = digitalRead(button3Pin);
  buttonState[3] = digitalRead(button4Pin);
  
  // 检查每个按键的状态
    // 检查每个按键的状态
  for (int i = 0; i < 4; i++) {
    // 检查按键是否被按下并且之前未被按下
    if (buttonState[i] == LOW && lastButtonState[i] == HIGH) {
      // 翻转对应GPIO电平
      int gpioPin;
      switch (i) {
        case 0: gpioPin = relay1Pin; break; // 对应按键1
        case 1: gpioPin = relay2Pin; break; // 对应按键2
        case 2: gpioPin = relay3Pin; break; // 对应按键3
        case 3: gpioPin = relay4Pin; break; // 对应按键4
      }
      digitalWrite(gpioPin, !digitalRead(gpioPin)); // 翻转电平
      Serial.println(gpioPin);
    }
    
    // 更新按键状态
    lastButtonState[i] = buttonState[i];
  }

  // 可以加上延时，以避免按键抖动
  delay(50);
}
