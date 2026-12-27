import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/constants/app_constants.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_typography.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/state/app_state_provider.dart';
import '../../core/state/auth_provider.dart';
import '../../core/localization/app_localizations.dart';
import 'fit_text.dart';

class SmartHaulBottomNav extends StatelessWidget {
  final VoidCallback? onCenterActionPressed;

  const SmartHaulBottomNav({
    super.key,
    this.onCenterActionPressed,
  });

  @override
  Widget build(BuildContext context) {
    final state = Provider.of<AppStateProvider>(context);
    final l10n = AppLocalizations.of(context);
    final isCargoOwner = context.watch<AuthProvider>().role == UserRole.cargoOwner;

    return Container(
      decoration: const BoxDecoration(
        color: AppColors.card,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        boxShadow: [
          BoxShadow(color: Color.fromRGBO(60, 48, 10, 0.06), offset: Offset(0, -8), blurRadius: 24),
        ],
      ),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 80,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              _buildNavItem(
                context,
                index: 0,
                icon: Icons.home_outlined,
                activeIcon: Icons.home_rounded,
                label: l10n.translate('navHome'),
                isSelected: state.selectedNavIndex == 0,
                onTap: () => state.setNavIndex(0),
              ),
              _buildNavItem(
                context,
                index: 1,
                icon: Icons.inventory_2_outlined,
                activeIcon: Icons.inventory_2_rounded,
                label: l10n.translate('navLoads'),
                isSelected: state.selectedNavIndex == 1,
                onTap: () => state.setNavIndex(1),
              ),
              // Centre action: post a load (cargo owner) or open loads (driver)
              Semantics(
                button: true,
                label: isCargoOwner ? l10n.translate('newShipmentTitle') : l10n.translate('availableLoads'),
                child: Material(
                  color: AppColors.saffron,
                  shape: const CircleBorder(),
                  elevation: 0,
                  child: InkWell(
                    customBorder: const CircleBorder(),
                    onTap: onCenterActionPressed ?? () => state.setNavIndex(isCargoOwner ? 1 : 2),
                    child: SizedBox(
                      width: 56,
                      height: 56,
                      child: Icon(
                        isCargoOwner ? Icons.add_rounded : Icons.explore_rounded,
                        color: AppColors.ink,
                        size: 28,
                      ),
                    ),
                  ),
                ),
              ),
              _buildNavItem(
                context,
                index: 2,
                icon: Icons.near_me_outlined,
                activeIcon: Icons.near_me_rounded,
                label: l10n.translate('navTracking'),
                isSelected: state.selectedNavIndex == 2,
                onTap: () => state.setNavIndex(2),
              ),
              _buildNavItem(
                context,
                index: 3,
                icon: Icons.receipt_long_outlined,
                activeIcon: Icons.receipt_long_rounded,
                label: l10n.translate('navLedger'),
                isSelected: state.selectedNavIndex == 3,
                onTap: () => state.setNavIndex(3),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildNavItem(
    BuildContext context, {
    required int index,
    required IconData icon,
    required IconData activeIcon,
    required String label,
    required bool isSelected,
    required VoidCallback onTap,
  }) {
    final color = isSelected ? AppColors.ink : AppColors.textMeta;

    return Expanded(
      child: Semantics(
        selected: isSelected,
        button: true,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(16),
          child: Container(
            constraints: const BoxConstraints(minHeight: 56),
            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                AnimatedContainer(
                  duration: AppMotion.of(context, AppMotion.standard),
                  curve: AppMotion.easeOut,
                  width: 56,
                  height: 32,
                  decoration: BoxDecoration(
                    color: isSelected ? AppColors.saffron : Colors.transparent,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Icon(isSelected ? activeIcon : icon, color: color, size: 24),
                ),
                const SizedBox(height: 4),
                FitText(
                  label,
                  alignment: Alignment.center,
                  style: AppTypography.labelMedium(color: color, fontSize: 13).copyWith(
                    fontWeight: isSelected ? FontWeight.w800 : FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
