import 'package:flutter/material.dart';

import 'api/client.dart';
import 'screens/map_screen.dart';

// Token màu đồng bộ Design System v0.1 (docs/03-design-system.md)
class Brand {
  static const c500 = Color(0xFFFF5A1F);
  static const c600 = Color(0xFFE04A12);
  static const c700 = Color(0xFFB93C0E);
  static const tint = Color(0xFFFFEFE7);
  static const leaf = Color(0xFF0E8A5F);
  static const leafBg = Color(0xFFE6F4EE);
  static const cream = Color(0xFFFAF7F2);
  static const ink = Color(0xFF1F1B16);
  static const inkMuted = Color(0xFF756C60);
  static const line = Color(0xFFEAE3D9);
  static const up = Color(0xFF16A34A);
  static const down = Color(0xFFE11D48);
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await ApiClient.I.init(); // khôi phục phiên nếu có token cũ
  runApp(const FoodMapApp());
}

class FoodMapApp extends StatelessWidget {
  const FoodMapApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'FoodMap',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        scaffoldBackgroundColor: Brand.cream,
        colorScheme: ColorScheme.fromSeed(
          seedColor: Brand.c600,
          primary: Brand.c600,
          surface: Colors.white,
        ),
        // TODO: thêm google_fonts Be Vietnam Pro cho đồng bộ web (R2)
      ),
      home: const MapScreen(),
    );
  }
}
