//模块使用的是USB模式，该程序实现了使用USB进行串口收发
void setup() {
    // 初始化USB虚拟串口，波特率为115200
    Serial.begin(115200);
    // 初始化硬件串口UART0，波特率为115200
    Serial0.begin(115200);
    Serial.println("Serial communication initialized.");
}

void loop() {
    // 处理从USB虚拟串口接收到的数据
    if (Serial.available() > 0) {
        String inputFromUSB = Serial.readStringUntil('\n');
        inputFromUSB.trim();
        Serial.print("Received from USB: ");
        Serial.println(inputFromUSB);
        if (inputFromUSB == "ABC") {
            Serial0.println("DEFG");
            Serial.println("Sent 'DEFG' to UART0");
        } else {
            // 若不是特定指令，将数据原样转发到硬件串口UART0
            Serial0.print(inputFromUSB);
        }
    }

    // 处理从硬件串口UART0接收到的数据
    if (Serial0.available() > 0) {
        String inputFromUART0 = Serial0.readStringUntil('\n');
        inputFromUART0.trim();
        Serial0.print("Received from UART0: ");
        Serial0.println(inputFromUART0);
        if (inputFromUART0 == "123") {
            Serial.println("4567");
            Serial0.println("Sent '4567' to USB");
        } else {
            // 若不是特定指令，将数据原样转发到USB虚拟串口
            Serial.print(inputFromUART0);
        }
    }
}    