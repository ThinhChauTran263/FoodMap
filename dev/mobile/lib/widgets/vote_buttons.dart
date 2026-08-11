import 'package:flutter/material.dart';

import '../api/client.dart';
import '../api/models.dart';
import '../main.dart';

/// Vote 1 chạm — chưa đăng nhập thì mở màn login rồi người dùng bấm lại
/// (bản mobile MVP; cơ chế pending-replay như web làm ở vòng sau).
class VoteButtons extends StatefulWidget {
  const VoteButtons({super.key, required this.quan, required this.onNeedLogin});

  final Quan quan;
  final Future<void> Function() onNeedLogin;

  @override
  State<VoteButtons> createState() => _VoteButtonsState();
}

class _VoteButtonsState extends State<VoteButtons> {
  int? _myVote;
  int? _percent;
  int _count = 0;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _myVote = widget.quan.myVote;
    _percent = widget.quan.percentKhen;
    _count = widget.quan.voteCount;
  }

  Future<void> _send(int value, {String? reason}) async {
    if (_busy) return;
    if (!ApiClient.I.loggedIn) {
      await widget.onNeedLogin();
      return;
    }
    setState(() => _busy = true);
    try {
      final res = _myVote == value
          ? await ApiClient.I.unvote(widget.quan.id)
          : await ApiClient.I.vote(widget.quan.id, value, reason: reason);
      setState(() {
        _myVote = res.myVote;
        _percent = res.percentKhen;
        _count = res.voteCount;
      });
      if (res.pointsAwarded > 0 && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('+${res.pointsAwarded} điểm Thổ địa!')),
        );
      }
    } on ApiException catch (e) {
      if (e.needLogin) {
        await widget.onNeedLogin();
      } else if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _downvote() async {
    // 4 chip lý do (chọn 1, bỏ qua được) — đúng UX kit
    const reasons = {
      'het_ban': 'Hết bán',
      'dat_hon_niem_yet': 'Đắt hơn niêm yết',
      'khong_ngon': 'Không ngon',
      'chat_luong_tut': 'Chất lượng tụt',
    };
    if (_myVote == -1) {
      await _send(-1); // bấm lại = bỏ vote
      return;
    }
    if (!mounted) return;
    final reason = await showModalBottomSheet<String?>(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              const SizedBox(
                width: double.infinity,
                child: Text('Có gì chưa ổn? (giúp cộng đồng)',
                    style: TextStyle(fontWeight: FontWeight.w700)),
              ),
              for (final e in reasons.entries)
                ActionChip(
                  label: Text(e.value),
                  onPressed: () => Navigator.pop(ctx, e.key),
                ),
              ActionChip(
                label: const Text('Bỏ qua'),
                onPressed: () => Navigator.pop(ctx, null),
              ),
            ],
          ),
        ),
      ),
    );
    await _send(-1, reason: reason);
  }

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: _myVote == 1 ? Brand.up : Brand.leafBg,
              foregroundColor: _myVote == 1 ? Colors.white : Brand.up,
            ),
            onPressed: () => _send(1),
            child: Text(
              _percent != null ? '▲ $_percent% khen · $_count' : '▲ Ngon',
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
        ),
        const SizedBox(width: 8),
        OutlinedButton(
          style: OutlinedButton.styleFrom(
            foregroundColor: _myVote == -1 ? Colors.white : Brand.inkMuted,
            backgroundColor: _myVote == -1 ? Brand.down : null,
            side: const BorderSide(color: Brand.line),
          ),
          onPressed: _downvote,
          child: const Text('▼'),
        ),
      ],
    );
  }
}
