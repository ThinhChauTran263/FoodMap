import 'package:flutter/material.dart';

import '../api/client.dart';
import '../main.dart';

/// Đăng nhập / tạo tài khoản — dùng chung endpoint với web.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  bool _isRegister = false;
  final _identifier = TextEditingController();
  final _email = TextEditingController();
  final _username = TextEditingController();
  final _password = TextEditingController();
  String? _error;
  bool _busy = false;

  Future<void> _submit() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      if (_isRegister) {
        await ApiClient.I.register(
            _email.text.trim(), _username.text.trim(), _password.text);
      } else {
        await ApiClient.I.login(_identifier.text.trim(), _password.text);
      }
      if (mounted) Navigator.of(context).pop();
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } catch (_) {
      setState(() => _error = 'Không kết nối được backend');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(_isRegister ? 'Tạo tài khoản' : 'Đăng nhập'),
        backgroundColor: Brand.cream,
      ),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_isRegister) ...[
              TextField(
                controller: _email,
                keyboardType: TextInputType.emailAddress,
                decoration: const InputDecoration(labelText: 'Email'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _username,
                decoration:
                    const InputDecoration(labelText: 'Username (3–30 ký tự)'),
              ),
            ] else
              TextField(
                controller: _identifier,
                decoration:
                    const InputDecoration(labelText: 'Email hoặc username'),
              ),
            const SizedBox(height: 10),
            TextField(
              controller: _password,
              obscureText: true,
              decoration:
                  const InputDecoration(labelText: 'Mật khẩu (≥ 8 ký tự)'),
              onSubmitted: (_) => _submit(),
            ),
            if (_error != null) ...[
              const SizedBox(height: 10),
              Text(_error!, style: const TextStyle(color: Brand.down)),
            ],
            const SizedBox(height: 16),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: Brand.c600,
                padding: const EdgeInsets.symmetric(vertical: 14),
              ),
              onPressed: _busy ? null : _submit,
              child: Text(_busy
                  ? 'Đang xử lý…'
                  : _isRegister
                      ? 'Tạo tài khoản'
                      : 'Đăng nhập'),
            ),
            TextButton(
              onPressed: () => setState(() => _isRegister = !_isRegister),
              child: Text(_isRegister
                  ? 'Đã có tài khoản? Đăng nhập'
                  : 'Chưa có tài khoản? Tạo mới'),
            ),
          ],
        ),
      ),
    );
  }
}
