#pragma once
// Copy this file to config.h (same folder as parking_node.ino) and fill in your values.
// DO NOT push config.h to GitHub: it contains the WiFi password.

// ----- Real network (real ESP32 + Mosquitto on the laptop) -----
#define WIFI_SSID          "TenWiFi"        // set to "" to turn WiFi/MQTT off, run LCD + barriers only
#define WIFI_PASSWORD      "MatKhauWiFi"    // WiFi must be 2.4 GHz
#define MQTT_BROKER        "192.168.1.10"   // LAN IP of the laptop running Mosquitto (NOT "localhost")
#define MQTT_PORT          1883
#define MQTT_USER          ""               // leave "" if the broker allows anonymous clients
#define MQTT_PASSWORD      ""
#define DEVICE_ID          "esp32-01"
#define MQTT_TOPIC_PREFIX  "parking"        // root topic, keep it as in docs/mqtt-topics.md

// ----- Wokwi (replace the lines above with these values) -----
// #define WIFI_SSID          "Wokwi-GUEST"
// #define WIFI_PASSWORD      ""
// #define MQTT_BROKER        "broker.hivemq.com"
// #define MQTT_TOPIC_PREFIX  "nhomX/parking"   // use your own prefix so it does not mix with other users