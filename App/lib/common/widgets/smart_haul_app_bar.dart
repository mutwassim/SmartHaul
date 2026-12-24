import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/constants/app_constants.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_typography.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/state/app_state_provider.dart';
import '../../core/state/auth_provider.dart';
import '../../core/state/notification_provider.dart';
import '../../features/notifications/notifications_screen.dart';
import '../../features/profile/documents_screen.dart';
import '../../features/profile/profile_screen.dart';
import 'app_logo.dart';

class SmartHaulAppBar extends StatelessWidget implements PreferredSizeWidget {
  final String title;
  final bool showBackButton;
  final VoidCallback? onBackPressed;
  final List<Widget>? actions;

  const SmartHaulAppBar({
    super.key,
    required this.title,
    this.showBackButton = false,
    this.onBackPressed,
    this.actions,
  });

  @override
  Size get preferredSize => const Size.fromHeight(72);

  @override
  Widget build(BuildContext context) {
    final state = Provider.of<AppStateProvider>(context);
    final isUrdu = state.isUrdu;

    final auth = context.watch<AuthProvider>();
    final name = auth.user?.fullName ?? '';
    final initials = name.trim().isEmpty
        ? '?'
        : name.trim().split(RegExp(r'\s+')).map((p) => p[0]).take(2).join().toUpperCase();

    return AppBar(
      backgroundColor: AppColors.page,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      automaticallyImplyLeading: false,
      titleSpacing: 16,
      toolbarHeight: 72,
      title: Row(
        children: [
          if (showBackButton)
            Padding(
              padding: const EdgeInsetsDirectional.only(end: 8),
              child: IconButton.filled(
                style: IconButton.styleFrom(backgroundColor: AppColors.card, foregroundColor: AppColors.ink),
                tooltip: MaterialLocalizations.of(context).backButtonTooltip,
                icon: Icon(isUrdu ? Icons.arrow_forward_rounded : Icons.arrow_back_rounded),
                onPressed: onBackPressed ?? () => Navigator.of(context).pop(),
              ),
            )
          else ...[
            const AppLogoMark(size: 36),
            const SizedBox(width: 12),
          ],
          Expanded(
            child: Text(
              title,
              style: isUrdu
                  ? AppTypography.urduHeadlineMedium(color: AppColors.ink)
                  : AppTypography.headlineMedium(color: AppColors.ink, fontWeight: FontWeight.w800),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      ),
      actions: [
        if (actions != null) ...actions!,
        // Language toggle
        _RoundAction(
          tooltip: isUrdu ? 'Switch to English' : 'اردو میں دیکھیں',
          onTap: () => state.toggleLanguage(),
          child: Text(
            isUrdu ? 'EN' : 'اردو',
            style: isUrdu
                ? AppTypography.labelLarge(color: AppColors.ink)
                : AppTypography.urduLabel(color: AppColors.ink, fontSize: 14),
          ),
        ),
        // Notifications (FR-NC-13)
        Consumer<NotificationProvider>(
          builder: (context, inbox, _) => _RoundAction(
            tooltip: isUrdu ? 'اطلاعات' : 'Notifications',
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute(builder: (_) => const NotificationsScreen()),
            ),
            child: Badge(
              isLabelVisible: inbox.unreadCount > 0,
              backgroundColor: AppColors.redFg,
              label: Text(inbox.unreadCount > 9 ? '9+' : '${inbox.unreadCount}'),
              child: const Icon(Icons.notifications_none_rounded, color: AppColors.ink),
            ),
          ),
        ),
        // Account: signed-in user and sign out (FR-SV-7)
        Padding(
          padding: const EdgeInsetsDirectional.only(end: 12, start: 4),
          child: PopupMenuButton<String>(
            tooltip: isUrdu ? 'اکاؤنٹ' : 'Account',
            offset: const Offset(0, 56),
            color: AppColors.card,
            surfaceTintColor: Colors.transparent,
            shape: RoundedRectangleBorder(borderRadius: AppShapes.roundedLarge),
            onSelected: (value) {
              if (value == 'documents') {
                Navigator.of(context).push(MaterialPageRoute(builder: (_) => const DocumentsScreen()));
              } else if (value == 'profile') {
                // Contact, business and service-area details (FR-CO-1, FR-DR-2)
                Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ProfileScreen()));
              } else {
                context.read<AuthProvider>().logout();
              }
            },
            itemBuilder: (context) => [
              PopupMenuItem(
                enabled: false,
                child: Text(name, style: AppTypography.labelLarge(color: AppColors.ink)),
              ),
              if (auth.role != UserRole.admin)
                PopupMenuItem(
                  value: 'profile',
                  child: Text(isUrdu ? 'میری پروفائل' : 'My profile'),
                ),
              if (auth.role != UserRole.admin)
                PopupMenuItem(
                  value: 'documents',
                  child: Text(isUrdu ? 'میرے دستاویزات' : 'My documents'),
                ),
              PopupMenuItem(
                value: 'logout',
                child: Text(isUrdu ? 'سائن آؤٹ' : 'Sign out'),
              ),
            ],
            child: Container(
              width: 48,
              height: 48,
              decoration: const BoxDecoration(shape: BoxShape.circle, color: AppColors.saffron),
              alignment: Alignment.center,
              child: Text(initials, style: AppTypography.labelLarge(color: AppColors.ink).copyWith(fontWeight: FontWeight.w800)),
            ),
          ),
        ),
      ],
    );
  }
}

/// A 48 px round action on the app bar.
class _RoundAction extends StatelessWidget {
  const _RoundAction({required this.tooltip, required this.onTap, required this.child});

  final String tooltip;
  final VoidCallback onTap;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsetsDirectional.only(start: 4),
      child: Tooltip(
        message: tooltip,
        child: Material(
          color: AppColors.card,
          shape: const CircleBorder(),
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: onTap,
            child: SizedBox(width: 48, height: 48, child: Center(child: child)),
          ),
        ),
      ),
    );
  }
}
