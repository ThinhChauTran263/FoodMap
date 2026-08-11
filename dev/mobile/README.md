# FoodMap Mobile (Flutter — Phase 4)

Skeleton mobile dùng **chung Go API** với web: map OSM + pin theo bbox, peek
card, vote (kèm 4 chip lý do downvote), đăng nhập/đăng ký, khôi phục phiên.

## Vì sao flutter_map (OSM) chứ chưa phải Mapbox?

`flutter_map` thuần Dart, không cần native config/token — chạy được ngay, hợp
skeleton. Khi cần style Mapbox đồng bộ web → đổi sang `mapbox_maps_flutter`
(cần token trong gradle/Info.plist), kiến trúc màn hình giữ nguyên.

## Cách dựng project (thư mục này chỉ chứa lib/ + pubspec)

```bash
# 1. Cài Flutter SDK (docs.flutter.dev/get-started) — flutter doctor phải sạch
flutter create --org com.foodmap foodmap_mobile
# 2. Xóa lib/ + pubspec.yaml mặc định, copy lib/ + pubspec.yaml của thư mục này vào
# 3. Chạy:
cd foodmap_mobile
flutter pub get
flutter run
```

## Trỏ về backend

Mặc định gọi `http://10.0.2.2:8080/api/v1` (Android emulator → localhost máy).
iOS simulator / máy thật:

```bash
flutter run --dart-define=API_BASE=http://localhost:8484/api/v1
flutter run --dart-define=API_BASE=http://192.168.1.xx:8080/api/v1   # máy thật, cùng Wi-Fi
```

Android 9+ chặn HTTP thường (cleartext) khi dev — thêm vào
`android/app/src/main/AndroidManifest.xml` trong thẻ `<application`:
`android:usesCleartextTraffic="true"` (chỉ để dev; production dùng HTTPS).

## Trạng thái & TODO

Code viết blind (chưa compile — môi trường Claude không có Flutter SDK). Lỗi
`flutter run` đầu tiên → gửi message cho Claude sửa.

- [ ] Bottom sheet danh sách nearby + luồng Ghim quán (đã có API)
- [ ] Pending-replay sau login như web · Google Sign-In (package google_sign_in)
- [ ] AI chat (POST /ai/ask) · Đã lưu · trang chi tiết
- [ ] Font Be Vietnam Pro (google_fonts) + icon app từ web/public/icon-512.png
