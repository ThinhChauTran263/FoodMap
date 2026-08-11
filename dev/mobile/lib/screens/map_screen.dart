import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../api/client.dart';
import '../api/models.dart';
import '../main.dart';
import '../widgets/vote_buttons.dart';
import 'login_screen.dart';

/// Màn hình chính — map full screen + pin + peek card (spec màn Home của kit).
/// Tile: OpenStreetMap (miễn phí) — đổi style Mapbox ở R2.
class MapScreen extends StatefulWidget {
  const MapScreen({super.key});

  @override
  State<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends State<MapScreen> {
  final _map = MapController();
  List<Quan> _quan = [];
  Quan? _selected;
  Timer? _debounce;
  String? _error;

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  Future<void> _fetchVisible() async {
    try {
      final b = _map.camera.visibleBounds;
      final list = await ApiClient.I.quanInBbox(
        b.west, b.south, b.east, b.north,
      );
      if (mounted) setState(() { _quan = list; _error = null; });
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Không gọi được API — kiểm tra backend & API_BASE');
      }
    }
  }

  void _onMapEvent(MapEvent e) {
    if (e is MapEventMoveEnd || e is MapEventFlingAnimationEnd) {
      _debounce?.cancel();
      _debounce = Timer(const Duration(milliseconds: 300), _fetchVisible);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Stack(
        children: [
          FlutterMap(
            mapController: _map,
            options: MapOptions(
              initialCenter: const LatLng(10.772, 106.698), // Bến Thành
              initialZoom: 14,
              onMapEvent: _onMapEvent,
              onMapReady: _fetchVisible,
              onTap: (_, __) => setState(() => _selected = null),
            ),
            children: [
              TileLayer(
                urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                userAgentPackageName: 'com.foodmap.mobile',
              ),
              MarkerLayer(
                markers: _quan
                    .map((q) => Marker(
                          point: LatLng(q.lat, q.lng),
                          width: 34,
                          height: 34,
                          child: GestureDetector(
                            onTap: () => setState(() => _selected = q),
                            child: Icon(
                              Icons.location_pin,
                              size: 34,
                              color: q.isOpen ? Brand.c600 : const Color(0xFF9C948A),
                              shadows: const [
                                Shadow(color: Colors.black26, blurRadius: 4),
                              ],
                            ),
                          ),
                        ))
                    .toList(),
              ),
            ],
          ),

          // Thanh trên: đếm quán + nút tài khoản
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Row(
                children: [
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(999),
                        boxShadow: const [
                          BoxShadow(color: Color(0x245D321A), blurRadius: 16, offset: Offset(0, 4)),
                        ],
                      ),
                      child: Text(
                        _error ?? '${_quan.length} quán trong khung nhìn',
                        style: TextStyle(
                          color: _error != null ? Brand.down : Brand.inkMuted,
                          fontSize: 13.5,
                        ),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  _AccountChip(onChanged: () => setState(() {})),
                ],
              ),
            ),
          ),

          // Peek card khi chạm pin
          if (_selected != null)
            Positioned(
              left: 12,
              right: 12,
              bottom: 20,
              child: _PeekCard(
                quan: _selected!,
                onNeedLogin: _openLogin,
              ),
            ),
        ],
      ),
    );
  }

  Future<void> _openLogin() async {
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => const LoginScreen()),
    );
    if (mounted) setState(() {});
  }
}

class _AccountChip extends StatelessWidget {
  const _AccountChip({required this.onChanged});
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    final user = ApiClient.I.user;
    return GestureDetector(
      onTap: () async {
        if (ApiClient.I.loggedIn) {
          await ApiClient.I.logout();
        } else {
          await Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => const LoginScreen()),
          );
        }
        onChanged();
      },
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          color: user != null ? Brand.c600 : Colors.white,
          borderRadius: BorderRadius.circular(999),
          boxShadow: const [
            BoxShadow(color: Color(0x245D321A), blurRadius: 16, offset: Offset(0, 4)),
          ],
        ),
        child: Text(
          user != null ? '${user.points}đ' : 'Đăng nhập',
          style: TextStyle(
            fontWeight: FontWeight.w700,
            fontSize: 13,
            color: user != null ? Colors.white : Brand.ink,
          ),
        ),
      ),
    );
  }
}

class _PeekCard extends StatelessWidget {
  const _PeekCard({required this.quan, required this.onNeedLogin});
  final Quan quan;
  final Future<void> Function() onNeedLogin;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: const [
          BoxShadow(color: Color(0x245D321A), blurRadius: 16, offset: Offset(0, 4)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(quan.name,
              style: const TextStyle(
                  fontSize: 17, fontWeight: FontWeight.w800, color: Brand.ink)),
          const SizedBox(height: 4),
          Text(
            [
              quan.percentKhen != null ? '▲ ${quan.percentKhen}% khen' : 'Mới',
              '${quan.voteCount} vote',
              if (quan.priceMin != null)
                '${_k(quan.priceMin!)}–${_k(quan.priceMax ?? quan.priceMin!)}',
              quan.isOpen ? 'Đang mở' : 'Đã đóng',
            ].join(' · '),
            style: const TextStyle(fontSize: 13, color: Brand.inkMuted),
          ),
          const SizedBox(height: 10),
          VoteButtons(quan: quan, onNeedLogin: onNeedLogin),
        ],
      ),
    );
  }

  String _k(int n) => n >= 1000 ? '${(n / 1000).round()}k' : '$n';
}
