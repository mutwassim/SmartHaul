import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/widgets/fit_text.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/notification_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';
import '../../common/widgets/empty_state.dart';
import '../../common/widgets/error_banner.dart';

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
        title: FitText(l10n.translate('notifications')),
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
            ? ListView(padding: const EdgeInsets.all(16), children: [
                if (inbox.isLoading)
                  const Padding(
                    padding: EdgeInsets.all(32),
                    child: Center(child: CircularProgressIndicator()),
                  )
                else if (inbox.error != null)
                  ErrorBanner(message: inbox.error!, onRetry: inbox.load)
                else
                  Center(child: EmptyState(image: 'empty-notifications.png', message: l10n.translate('noNotifications'))),
              ])
            : ListView.separated(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                itemCount: inbox.items.length,
                separatorBuilder: (_, __) => const SizedBox(height: 10),
                itemBuilder: (context, index) {
                  final item = inbox.items[index];
                  return Material(
                    color: item.isRead ? AppColors.card : AppColors.saffronTint,
                    shape: RoundedRectangleBorder(
                      borderRadius: AppShapes.roundedMedium,
                      side: const BorderSide(color: AppColors.line),
                    ),
                    child: ListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                      leading: Icon(
                        item.isRead ? Icons.notifications_none_rounded : Icons.notifications_active_rounded,
                        color: item.isRead ? AppColors.textMeta : AppColors.ink,
                      ),
                      title: Text(
                        item.title,
                        style: AppTypography.titleMedium().copyWith(
                          fontWeight: item.isRead ? FontWeight.w600 : FontWeight.w800,
                        ),
                      ),
                      subtitle: Text(item.message, style: AppTypography.bodyMedium(color: AppColors.textBody)),
                      onTap: item.isRead ? null : () => inbox.markRead(item.id),
                    ),
                  );
                },
              ),
      ),
    );
  }
}
