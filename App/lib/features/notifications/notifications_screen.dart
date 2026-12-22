import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/localization/app_localizations.dart';
import '../../core/state/notification_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_typography.dart';

/// Notification history, newest first (FR-NC-13, FR-NC-14).
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => context.read<NotificationProvider>().load());
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final inbox = context.watch<NotificationProvider>();

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.translate('notifications')),
        actions: [
          if (inbox.unreadCount > 0)
            TextButton(
              onPressed: inbox.markAllRead,
              child: Text(l10n.translate('markAllRead')),
            ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: inbox.load,
        child: inbox.items.isEmpty
            ? ListView(children: [
                Padding(
                  padding: const EdgeInsets.all(32),
                  child: Center(
                    child: inbox.isLoading
                        ? const CircularProgressIndicator()
                        : Text(inbox.error ?? l10n.translate('noNotifications'),
                            style: AppTypography.bodyMedium(color: AppColors.textSecondary)),
                  ),
                ),
              ])
            : ListView.separated(
                itemCount: inbox.items.length,
                separatorBuilder: (_, __) => const Divider(height: 1),
                itemBuilder: (context, index) {
                  final item = inbox.items[index];
                  return ListTile(
                    leading: Icon(
                      item.isRead ? Icons.notifications_none : Icons.notifications_active,
                      color: item.isRead ? AppColors.textMuted : AppColors.secondary,
                    ),
                    title: Text(item.title, style: TextStyle(fontWeight: item.isRead ? FontWeight.normal : FontWeight.bold)),
                    subtitle: Text(item.message),
                    onTap: item.isRead ? null : () => inbox.markRead(item.id),
                  );
                },
              ),
      ),
    );
  }
}
