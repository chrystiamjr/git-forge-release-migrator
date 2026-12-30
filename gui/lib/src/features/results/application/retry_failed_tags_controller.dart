import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:gfrm_gui/src/application/run/contracts/desktop_run_controller.dart';
import 'package:gfrm_gui/src/application/run/models/desktop_run_session.dart';
import 'package:gfrm_gui/src/runtime/run/providers/desktop_run_controller_provider.dart';

typedef RetryFailedTagsState = ({String? pendingSessionId, String? failedSessionId});

// Retain the action across routes for the lifetime of its desktop run controller.
final retryFailedTagsProvider = StateNotifierProvider<RetryFailedTagsController, RetryFailedTagsState>(
  (ref) => RetryFailedTagsController(ref.watch(desktopRunControllerProvider)),
);

final class RetryFailedTagsController extends StateNotifier<RetryFailedTagsState> {
  RetryFailedTagsController(this._runs) : super((pendingSessionId: null, failedSessionId: null));

  final DesktopRunController _runs;
  int _attempt = 0;

  Future<void> submit(String displayedSessionId) async {
    String sessionId = displayedSessionId;
    if (_runs.currentSnapshot.sessionId != sessionId || state.pendingSessionId == sessionId) {
      return;
    }
    final int attempt = ++_attempt;
    state = (pendingSessionId: sessionId, failedSessionId: null);
    try {
      final DesktopRunSession session = await _runs.retryFailedTags();
      sessionId = session.sessionId;
      if (mounted && attempt == _attempt && _runs.currentSnapshot.sessionId == sessionId) {
        state = (pendingSessionId: sessionId, failedSessionId: null);
      }
      await session.completion;
    } catch (_) {
      if (mounted && attempt == _attempt && _runs.currentSnapshot.sessionId == sessionId) {
        state = (pendingSessionId: null, failedSessionId: sessionId);
        return;
      }
    }
    if (mounted && attempt == _attempt) {
      state = (pendingSessionId: null, failedSessionId: null);
    }
  }
}
