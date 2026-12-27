import 'package:flutter/material.dart';
import 'package:media_kit/media_kit.dart';
import 'package:media_kit_video/media_kit_video.dart';

class RtspLiveView extends StatefulWidget {
  final String title;
  final String rtspUrl;
  final String transport; // 'udp' (Yoosee) hoặc 'tcp' (Tapo/Imou/Hikvision...)

  const RtspLiveView({
    super.key,
    required this.title,
    required this.rtspUrl,
    this.transport = 'udp',
  });

  @override
  State<RtspLiveView> createState() => _RtspLiveViewState();
}

class _RtspLiveViewState extends State<RtspLiveView> {
  late final Player _player = Player();
  late final VideoController _controller = VideoController(_player);
  String? _error;

  @override
  void initState() {
    super.initState();
    _player.stream.error.listen((err) {
      if (mounted && err.isNotEmpty) {
        setState(() => _error = err);
      }
    });
    _openStream();
  }

  Future<void> _openStream() async {
    setState(() => _error = null);
    try {
      if (_player.platform is NativePlayer) {
        final native = _player.platform as NativePlayer;
        await native.setProperty('rtsp-transport', widget.transport == 'tcp' ? 'tcp' : 'udp');
        await native.setProperty('cache', 'no');
        await native.setProperty('profile', 'low-latency');
        await native.setProperty('untimed', 'yes');
      }
      await _player.open(Media(widget.rtspUrl));
      await _player.play();
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  @override
  void dispose() {
    _player.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF070A0F),
      appBar: AppBar(
        backgroundColor: const Color(0xFF10161E),
        foregroundColor: Colors.white,
        title: Text(widget.title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
        actions: [
          IconButton(
            tooltip: 'Kết nối lại',
            icon: const Icon(Icons.refresh),
            onPressed: _openStream,
          ),
        ],
      ),
      body: Center(
        child: _error != null
            ? Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.videocam_off, color: Color(0xFFF87171), size: 42),
                    const SizedBox(height: 12),
                    Text(
                      'Không mở được luồng RTSP:\n$_error',
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: Color(0xFFFECACA), fontSize: 13),
                    ),
                    const SizedBox(height: 16),
                    FilledButton(
                      onPressed: _openStream,
                      child: const Text('Thử lại'),
                    ),
                  ],
                ),
              )
            : AspectRatio(
                aspectRatio: 16 / 9,
                child: Video(controller: _controller),
              ),
      ),
    );
  }
}
