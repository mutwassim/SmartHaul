import '../models/json_utils.dart';
import '../models/notification_model.dart';
import '../network/api_client.dart';

class NotificationInbox {
  const NotificationInbox(this.items, this.unreadCount);

  final List<NotificationModel> items;
  final int unreadCount;
}

/// The in-application notification history (FR-NC-13, FR-NC-14).
class NotificationRepository {
  NotificationRepository(this._api);

  final ApiClient _api;

  Future<NotificationInbox> inbox() async {
    final data = asMap(await _api.get('/notifications', query: {'limit': '50'}));
    return NotificationInbox(
      asMapList(data['notifications']).map(NotificationModel.fromJson).toList(),
      asInt(data['unreadCount']),
    );
  }

  Future<void> markRead(String id) => _api.put('/notifications/$id/read');

  Future<void> markAllRead() => _api.put('/notifications/read-all');
}
