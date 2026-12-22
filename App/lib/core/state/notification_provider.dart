import '../models/notification_model.dart';
import '../repositories/notification_repository.dart';
import 'async_notifier.dart';

/// The notification inbox and its unread badge (FR-NC-13, FR-NC-14).
class NotificationProvider extends AsyncNotifier {
  NotificationProvider(this._notifications);

  final NotificationRepository _notifications;

  List<NotificationModel> items = const [];
  int unreadCount = 0;

  Future<bool> load() => run(() async {
        final inbox = await _notifications.inbox();
        items = inbox.items;
        unreadCount = inbox.unreadCount;
      });

  Future<bool> markRead(String id) => run(() async {
        await _notifications.markRead(id);
        items = [for (final item in items) item.id == id ? item.markedRead() : item];
        unreadCount = items.where((item) => !item.isRead).length;
      });

  Future<bool> markAllRead() => run(() async {
        await _notifications.markAllRead();
        items = [for (final item in items) item.markedRead()];
        unreadCount = 0;
      });

  void reset() {
    items = const [];
    unreadCount = 0;
    clearError();
  }
}
