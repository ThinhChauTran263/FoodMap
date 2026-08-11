/// Cấu hình môi trường.
///
/// LƯU Ý địa chỉ backend khi dev:
///  - Android emulator:  http://10.0.2.2:8080/api/v1  (10.0.2.2 = localhost của máy)
///  - iOS simulator:     http://localhost:8484/api/v1
///  - Máy thật:          http://<IP-LAN-của-PC>:8080/api/v1 (cùng Wi-Fi)
class AppConfig {
  static const apiBase = String.fromEnvironment(
    'API_BASE',
    defaultValue: 'http://10.0.2.2:8080/api/v1',
  );
}
