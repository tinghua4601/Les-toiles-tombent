
// 该示例程序主要针对本店销售的圆环幻彩氛围灯板
// 商品链接 https://item.taobao.com/item.htm?ft=t&id=857967107844
// 如果您购买的是单路的继电器或者MOS开关 可查看simple_Relay_Switch示例

/*该示例程序实现了ESP32C3驱动WS2812灯珠，通过板载BOOT按键切换灯效的效果
其中 #define BUTTON_PIN 9 定义了板载按钮，也
就是BOOT键的IO口
#define DATA_PIN 4  定义了数据通信IO口
模块上还有一个状态指示灯为IO2
另外模块上还额外引出了2个IO，分别为IO0和IO1
*/

// 导入灯珠驱动库
#include <Adafruit_NeoPixel.h>

#define BUTTON_PIN 9      // boot按键IO
#define DATA_PIN 3        // 数据
#define DEBOUNCE_DELAY 50 // 去抖动延时，单位：毫秒

int mode = 6;

// Parameter 1 = number of pixels in strip
// Parameter 2 = Arduino pin number (most are valid)
// Parameter 3 = pixel type flags, add together as needed:
Adafruit_NeoPixel strip = Adafruit_NeoPixel(24, DATA_PIN, NEO_GRB + NEO_KHZ800);

// 按键中断回调
void IRAM_ATTR onInterrupt()
{
  Serial.println("button touch");
  if (mode < 6)
  {
    mode++;
  }
  else
  {
    mode = 0;
  }
  Serial.print("mode:");
  Serial.println(mode);
}

void setup()
{
  Serial.begin(115200);
  delay(500);

  Serial.println("Serial is begin 115200");
  Serial.print("mode:");
  Serial.println(mode);

  strip.begin();
  strip.setBrightness(50);
  strip.show(); // Initialize all pixels to 'off'
  attachInterrupt(digitalPinToInterrupt(BUTTON_PIN), onInterrupt, FALLING);
}
void loop()
{
  if (mode == 0)
  {
    Serial.println("mode0");
    /* code */
    colorWipe(strip.Color(255, 0, 0), 50); // Red
    colorWipe(strip.Color(0, 255, 0), 50); // Green
    colorWipe(strip.Color(0, 0, 255), 50); // Blue
  }
  else if (mode == 1)
  {
    Serial.println("mode1");
    theaterChase(strip.Color(127, 127, 127), 40); // White
    theaterChase(strip.Color(127, 0, 0), 40);     // Red
    theaterChase(strip.Color(0, 0, 127), 40);     // Blue
  }
  else if (mode == 2)
  {
    Serial.println("mode2");
    rainbow(25);
  }
  else if (mode == 3)
  {
    Serial.println("mode3");
    rainbowCycle(10);
  }
  else if (mode == 4)
  {
    Serial.println("mode4");
    theaterChaseRainbow(40);
  }
  else if (mode == 5)
  {
    for (uint16_t i = 0; i < strip.numPixels(); i++)
    {
      strip.setPixelColor(i, 0);
      strip.show();
    }
  }
  else if (mode == 6)
  {
    colorWipe(strip.Color(255, 0, 0), 50); // Red
    colorWipe(strip.Color(0, 255, 0), 50); // Green
    colorWipe(strip.Color(0, 0, 255), 50); // Blue

    theaterChase(strip.Color(127, 127, 127), 40); // White
    theaterChase(strip.Color(127, 0, 0), 40);     // Red
    theaterChase(strip.Color(0, 0, 127), 40);     // Blue

    rainbow(25);
    rainbowCycle(10);
    theaterChaseRainbow(40);
  }
}

// Fill the dots one after the other with a color
// 模式0
void colorWipe(uint32_t c, uint8_t wait)
{
  for (uint16_t i = 0; i < strip.numPixels(); i++)
  {
    if (mode != 0 && mode != 6)
    {
      return;
    }
    strip.setPixelColor(i, c);
    strip.show();
    delay(wait);
  }
}

// 彩虹模式 模式2
void rainbow(uint8_t wait)
{
  uint16_t i, j;

  for (j = 0; j < 256; j++)
  {
    if (mode != 2 && mode != 6)
    {
      return;
    }
    for (i = 0; i < strip.numPixels(); i++)
    {
      if (mode != 2 && mode != 6)
      {
        return;
      }
      strip.setPixelColor(i, Wheel((i + j) & 255));
    }
    strip.show();
    delay(wait);
  }
}

// Slightly different, this makes the rainbow equally distributed throughout
// 模式3
void rainbowCycle(uint8_t wait)
{
  uint16_t i, j;

  for (j = 0; j < 256 * 5; j++)
  { // 5 cycles of all colors on wheel
    if (mode != 3 && mode != 6)
    {
      return;
    }

    for (i = 0; i < strip.numPixels(); i++)
    {
      if (mode != 3 && mode != 6)
      {
        return;
      }
      strip.setPixelColor(i, Wheel(((i * 256 / strip.numPixels()) + j) & 255));
    }
    strip.show();
    delay(wait);
  }
}

// Theatre-style crawling lights.
// 模式1
void theaterChase(uint32_t c, uint8_t wait)
{
  for (int j = 0; j < 10; j++)
  { // do 10 cycles of chasing
    if (mode != 1 && mode != 6)
    {
      return;
    }
    for (int q = 0; q < 3; q++)
    {
      if (mode != 1 && mode != 6)
      {
        return;
      }
      for (uint16_t i = 0; i < strip.numPixels(); i = i + 3)
      {
        if (mode != 1 && mode != 6)
        {
          return;
        }
        strip.setPixelColor(i + q, c); // turn every third pixel on
      }
      strip.show();

      delay(wait);

      for (uint16_t i = 0; i < strip.numPixels(); i = i + 3)
      {
        if (mode != 1 && mode != 6)
        {
          return;
        }
        strip.setPixelColor(i + q, 0); // turn every third pixel off
      }
    }
  }
}

// Theatre-style crawling lights with rainbow effect
// 模式4
void theaterChaseRainbow(uint8_t wait)
{
  for (int j = 0; j < 256; j++)
  { // cycle all 256 colors in the wheel
    if (mode != 4 && mode != 6)
    {
      return;
    }
    for (int q = 0; q < 3; q++)
    {
      if (mode != 4 && mode != 6)
      {
        return;
      }
      for (uint16_t i = 0; i < strip.numPixels(); i = i + 3)
      {
        if (mode !=4 && mode != 6)
        {
          return;
        }
        strip.setPixelColor(i + q, Wheel((i + j) % 255)); // turn every third pixel on
      }
      strip.show();

      delay(wait);

      for (uint16_t i = 0; i < strip.numPixels(); i = i + 3)
      {
        if (mode != 4 && mode != 6)
        {
          return;
        }
        strip.setPixelColor(i + q, 0); // turn every third pixel off
      }
    }
  }
}

// Input a value 0 to 255 to get a color value.
// The colours are a transition r - g - b - back to r.
uint32_t Wheel(byte WheelPos)
{
  WheelPos = 255 - WheelPos;
  if (WheelPos < 85)
  {
    return strip.Color(255 - WheelPos * 3, 0, WheelPos * 3);
  }
  if (WheelPos < 170)
  {
    WheelPos -= 85;
    return strip.Color(0, WheelPos * 3, 255 - WheelPos * 3);
  }
  WheelPos -= 170;
  return strip.Color(WheelPos * 3, 255 - WheelPos * 3, 0);
}
