import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../common/widgets/app_logo.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/app_state_provider.dart';
import '../../core/state/auth_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';

/// First screen: language and role, then Continue to sign in.
class WelcomeLanguageRoleScreen extends StatefulWidget {
  final VoidCallback onContinue;

  const WelcomeLanguageRoleScreen({
    super.key,
    required this.onContinue,
  });

  @override
  State<WelcomeLanguageRoleScreen> createState() => _WelcomeLanguageRoleScreenState();
}

class _WelcomeLanguageRoleScreenState extends State<WelcomeLanguageRoleScreen>
    with SingleTickerProviderStateMixin {
  // One short entrance: sections rise in one after another (total 420 ms, each part under 300 ms).
  late final AnimationController _intro =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 420));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_intro.isAnimating && _intro.value == 0) {
      if (AppMotion.of(context, AppMotion.standard) == Duration.zero) {
        _intro.value = 1;
      } else {
        _intro.forward();
      }
    }
  }

  @override
  void dispose() {
    _intro.dispose();
    super.dispose();
  }

  Widget _rise(int index, Widget child) {
    final start = (index * 0.12).clamp(0.0, 0.5);
    final curve = CurvedAnimation(
      parent: _intro,
      curve: Interval(start, (start + 0.55).clamp(0.0, 1.0), curve: AppMotion.easeOut),
    );
    return FadeTransition(
      opacity: curve,
      child: SlideTransition(
        position: Tween(begin: const Offset(0, 0.06), end: Offset.zero).animate(curve),
        child: child,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final state = Provider.of<AppStateProvider>(context);
    final auth = Provider.of<AuthProvider>(context);
    final l10n = AppLocalizations.of(context);
    final isUrdu = state.isUrdu;
    final selectedRole = auth.selectedRole;
    final heroHeight = (MediaQuery.sizeOf(context).height * 0.34).clamp(220.0, 320.0);

    return Scaffold(
      backgroundColor: AppColors.page,
      body: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Photo header with the brand
            _Hero(height: heroHeight, tagline: l10n.translate('tagline'), isUrdu: isUrdu),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 24, 20, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _rise(
                    0,
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _SectionTitle(
                          title: 'Select Language / زبان منتخب کریں',
                          trailing: const Icon(Icons.translate_rounded, size: 22, color: AppColors.textBody),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          l10n.translate('selectLanguageSub'),
                          style: isUrdu
                              ? AppTypography.urduBody(color: AppColors.textMeta)
                              : AppTypography.bodyMedium(color: AppColors.textMeta),
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: _LanguageTile(
                                selected: !isUrdu,
                                badge: 'EN',
                                title: 'English',
                                onTap: () => state.setLanguage('en'),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: _LanguageTile(
                                selected: isUrdu,
                                badge: 'اردو',
                                title: 'اردو',
                                urdu: true,
                                onTap: () => state.setLanguage('ur'),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 28),
                  _rise(
                    1,
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _SectionTitle(
                          title: 'Select Role / کردار کا انتخاب',
                          trailing: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                            decoration: BoxDecoration(color: AppColors.soft, borderRadius: AppShapes.roundedPill),
                            child: Text(
                              l10n.translate('stepOneOfTwo'),
                              style: AppTypography.labelMedium(color: AppColors.textBody),
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: _RoleCard(
                                  key: const Key('cargoOwnerRoleCard'),
                                  selected: selectedRole == UserRole.cargoOwner,
                                  onTap: () => auth.selectRole(UserRole.cargoOwner),
                                  image: 'assets/images/role-cargo-owner.jpg',
                                  title: 'Cargo Owner',
                                  titleUrdu: 'کارگو مالک',
                                  description: isUrdu ? 'لوڈ بک کریں اور ٹریک کریں' : 'Book & track loads',
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: _RoleCard(
                                  key: const Key('truckDriverRoleCard'),
                                  selected: selectedRole == UserRole.driver,
                                  onTap: () => auth.selectRole(UserRole.driver),
                                  image: 'assets/images/role-truck-driver.jpg',
                                  title: 'Truck Driver',
                                  titleUrdu: 'ٹرک ڈرائیور',
                                  description: isUrdu ? 'لوڈ تلاش کریں اور کمائیں' : 'Find loads & earn',
                                ),
                              ),
                            ],
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 20),
                  _rise(
                    2,
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(color: AppColors.saffronTint, borderRadius: AppShapes.roundedLarge),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Icon(Icons.verified_user_rounded, color: AppColors.ink, size: 26),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  l10n.translate('securityTrustBadge'),
                                  style: AppTypography.titleMedium().copyWith(fontWeight: FontWeight.w800),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  l10n.translate('securitySub'),
                                  style: AppTypography.bodyMedium(color: AppColors.textBody),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 24),
                  _rise(
                    3,
                    ElevatedButton(
                      key: const Key('welcomeContinueButton'),
                      style: ElevatedButton.styleFrom(
                        minimumSize: const Size(double.infinity, AppShapes.dominantActionHeight),
                        shape: RoundedRectangleBorder(borderRadius: AppShapes.roundedMedium),
                      ),
                      onPressed: widget.onContinue,
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Flexible(
                            child: Text(
                              isUrdu ? 'آگے بڑھیں / Continue' : 'Continue / آگے بڑھیں',
                              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          const SizedBox(width: 8),
                          const Icon(Icons.arrow_forward_rounded, size: 22),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  Text(
                    l10n.translate('termsNotice'),
                    textAlign: TextAlign.center,
                    style: AppTypography.bodySmall(color: AppColors.textMeta, fontSize: 13),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Hero extends StatelessWidget {
  const _Hero({required this.height, required this.tagline, required this.isUrdu});

  final double height;
  final String tagline;
  final bool isUrdu;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: const BorderRadius.vertical(bottom: Radius.circular(AppShapes.radiusExtraLarge)),
      child: SizedBox(
        height: height + MediaQuery.paddingOf(context).top,
        child: Stack(
          fit: StackFit.expand,
          children: [
            Image.asset(
              'assets/images/onboarding-hero.jpg',
              fit: BoxFit.cover,
              alignment: const Alignment(0.2, 0.3),
              excludeFromSemantics: true,
              errorBuilder: (_, __, ___) => const ColoredBox(color: AppColors.inkSoft),
            ),
            const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: [Color(0x8C111311), Color(0x1A111311), Color(0xD9111311)],
                  stops: [0, 0.4, 1],
                ),
              ),
            ),
            SafeArea(
              bottom: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 12, 20, 22),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        const AppLogoMark(size: 40),
                        const SizedBox(width: 10),
                        Text(
                          AppConstants.appName,
                          style: AppTypography.headlineSmall(color: Colors.white).copyWith(fontWeight: FontWeight.w800),
                        ),
                      ],
                    ),
                    Text(
                      tagline,
                      style: isUrdu
                          ? AppTypography.urduTitle(color: Colors.white)
                          : AppTypography.titleLarge(color: Colors.white).copyWith(fontWeight: FontWeight.w700, height: 1.25),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({required this.title, required this.trailing});

  final String title;
  final Widget trailing;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: Text(title, style: AppTypography.titleLarge().copyWith(fontWeight: FontWeight.w800)),
        ),
        const SizedBox(width: 8),
        trailing,
      ],
    );
  }
}

class _SelectedTick extends StatelessWidget {
  const _SelectedTick({required this.selected, this.onImage = false});

  final bool selected;
  final bool onImage;

  @override
  Widget build(BuildContext context) {
    return AnimatedContainer(
      duration: AppMotion.of(context, AppMotion.standard),
      curve: AppMotion.easeOut,
      width: 28,
      height: 28,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: selected ? AppColors.saffron : (onImage ? const Color(0xCCFFFFFF) : Colors.transparent),
        border: Border.all(color: selected ? AppColors.ink : AppColors.textMeta, width: 2),
      ),
      child: selected ? const Icon(Icons.check_rounded, size: 18, color: AppColors.ink) : null,
    );
  }
}

class _LanguageTile extends StatelessWidget {
  const _LanguageTile({
    required this.selected,
    required this.badge,
    required this.title,
    required this.onTap,
    this.urdu = false,
  });

  final bool selected;
  final String badge;
  final String title;
  final VoidCallback onTap;
  final bool urdu;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      selected: selected,
      label: title,
      excludeSemantics: true,
      child: Material(
        color: selected ? AppColors.card : AppColors.soft,
        shape: RoundedRectangleBorder(
          borderRadius: AppShapes.roundedMedium,
          side: BorderSide(color: selected ? AppColors.ink : AppColors.line, width: 2),
        ),
        child: InkWell(
          onTap: onTap,
          customBorder: RoundedRectangleBorder(borderRadius: AppShapes.roundedMedium),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 64),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              child: Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: selected ? AppColors.saffron : AppColors.card,
                      borderRadius: AppShapes.roundedSmall,
                    ),
                    child: Text(
                      badge,
                      style: urdu
                          ? AppTypography.urduLabel(color: AppColors.ink)
                          : AppTypography.labelLarge(color: AppColors.ink).copyWith(fontWeight: FontWeight.w800),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      title,
                      style: urdu
                          ? AppTypography.urduTitle(color: AppColors.ink)
                          : AppTypography.titleMedium().copyWith(fontWeight: FontWeight.w800),
                    ),
                  ),
                  _SelectedTick(selected: selected),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _RoleCard extends StatelessWidget {
  const _RoleCard({
    super.key,
    required this.selected,
    required this.onTap,
    required this.image,
    required this.title,
    required this.titleUrdu,
    required this.description,
  });

  final bool selected;
  final VoidCallback onTap;
  final String image;
  final String title;
  final String titleUrdu;
  final String description;

  @override
  Widget build(BuildContext context) {
    final duration = AppMotion.of(context, AppMotion.standard);
    return Semantics(
      button: true,
      selected: selected,
      label: '$title, $titleUrdu',
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: AnimatedScale(
          duration: duration,
          curve: AppMotion.easeOut,
          scale: selected ? 1.0 : 0.98,
          child: AnimatedContainer(
            duration: duration,
            curve: AppMotion.easeOut,
            decoration: BoxDecoration(
              color: AppColors.card,
              borderRadius: AppShapes.roundedLarge,
              border: Border.all(color: selected ? AppColors.saffron : AppColors.line, width: selected ? 3 : 2),
              boxShadow: selected
                  ? const [BoxShadow(color: Color(0x24302808), blurRadius: 24, offset: Offset(0, 10))]
                  : null,
            ),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(AppShapes.radiusLarge - 3),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  AspectRatio(
                    aspectRatio: 1.15,
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        Image.asset(
                          image,
                          fit: BoxFit.cover,
                          excludeFromSemantics: true,
                          errorBuilder: (_, __, ___) => const ColoredBox(color: AppColors.soft),
                        ),
                        PositionedDirectional(
                          top: 10,
                          end: 10,
                          child: _SelectedTick(selected: selected, onImage: true),
                        ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(title, style: AppTypography.titleMedium().copyWith(fontWeight: FontWeight.w800)),
                        Text(titleUrdu, style: AppTypography.urduLabel(color: AppColors.ink)),
                        const SizedBox(height: 4),
                        Text(description, style: AppTypography.bodySmall(color: AppColors.textBody, fontSize: 14)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
