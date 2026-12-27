import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../../common/widgets/empty_state.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/fit_text.dart';
import '../../common/widgets/section_card.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../common/widgets/status_pill.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/auth_provider.dart';
import '../../core/state/document_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';

/// Upload and track the documents an administrator verifies (FR-SV-9, FR-SV-10).
class DocumentsScreen extends StatefulWidget {
  const DocumentsScreen({super.key});

  @override
  State<DocumentsScreen> createState() => _DocumentsScreenState();
}

class _DocumentsScreenState extends State<DocumentsScreen> {
  static const int _maxBytes = 5 * 1024 * 1024; // SI-4.3

  final _picker = ImagePicker();
  String? _type;
  DateTime? _expiry;
  String? _problem;
  String? _done;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _refresh());
  }

  Future<void> _refresh() => Future.wait([
        context.read<DocumentProvider>().load(),
        context.read<AuthProvider>().refreshProfile(),
      ]);

  /// Types a user of this role is asked for.
  List<String> _typesFor(UserRole role) {
    switch (role) {
      case UserRole.driver:
        return ['CNIC_FRONT', 'CNIC_BACK', 'DRIVING_LICENCE', 'VEHICLE_REGISTRATION'];
      case UserRole.fleetOwner:
        return ['CNIC_FRONT', 'CNIC_BACK', 'BUSINESS_REGISTRATION', 'VEHICLE_REGISTRATION'];
      default:
        return ['CNIC_FRONT', 'CNIC_BACK', 'BUSINESS_REGISTRATION'];
    }
  }

  Future<void> _pickExpiry() async {
    final now = DateTime.now();
    final date = await showDatePicker(
      context: context,
      initialDate: now.add(const Duration(days: 365)),
      firstDate: now.add(const Duration(days: 1)),
      lastDate: now.add(const Duration(days: 365 * 20)),
    );
    if (date != null) {
      setState(() {
        _expiry = date;
        _problem = null;
      });
    }
  }

  Future<void> _upload(String type, ImageSource source) async {
    final l10n = AppLocalizations.of(context);
    final docs = context.read<DocumentProvider>();
    // The server asks for it too: verification ends when a licence expires (FR-SV-12)
    if (type == 'DRIVING_LICENCE' && _expiry == null) {
      setState(() => _problem = l10n.translate('licenceExpiryRequired'));
      return;
    }
    final picked = await _picker.pickImage(source: source, maxWidth: 2000, imageQuality: 85);
    if (picked == null) return;
    final bytes = await picked.readAsBytes();
    if (bytes.length > _maxBytes) {
      setState(() => _problem = l10n.translate('documentTooLarge'));
      return;
    }
    setState(() {
      _problem = null;
      _done = null;
    });
    final ok = await docs.upload(
      bytes,
      picked.name,
      type,
      mimeType: picked.mimeType,
      expiry: _expiry,
    );
    if (!mounted) return;
    setState(() {
      _done = ok ? l10n.translate('documentUploaded') : null;
      if (ok) _expiry = null;
    });
  }

  /// Colour, icon and label for a document's review state (DESIGN.md "Status").
  Widget _statusPill(String status, AppLocalizations l10n) {
    final (Color bg, Color fg, IconData icon) = switch (status) {
      'VERIFIED' || 'APPROVED' => (AppColors.greenBg, AppColors.greenFg, Icons.verified_user_rounded),
      'REJECTED' => (AppColors.redBg, AppColors.redFg, Icons.cancel_rounded),
      _ => (AppColors.skyBg, AppColors.skyFg, Icons.schedule_rounded),
    };
    return TonePill(background: bg, foreground: fg, icon: icon, label: l10n.translate('doc$status'));
  }

  static String _date(DateTime date) => date.toIso8601String().substring(0, 10);

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final docs = context.watch<DocumentProvider>();
    final role = context.watch<AuthProvider>().role;
    final types = _typesFor(role);
    final type = _type != null && types.contains(_type) ? _type! : types.first;
    final error = _problem ?? docs.error;

    return Scaffold(
      appBar: SmartHaulAppBar(title: l10n.translate('documentsTitle'), showBackButton: true),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(
            padding: AppShapes.screenPadding,
            children: [
              InfoNote(icon: Icons.badge_outlined, message: l10n.translate('documentsIntro')),
              if (error != null) ErrorBanner(message: error, onRetry: _problem == null ? docs.load : null),
              if (_done != null)
                Semantics(
                  liveRegion: true,
                  child: InfoNote(
                    icon: Icons.check_circle_rounded,
                    message: _done!,
                    background: AppColors.greenBg,
                    foreground: AppColors.greenFg,
                  ),
                ),
              SectionCard(title: l10n.translate('uploadDocument'), children: [
                DropdownButtonFormField<String>(
                  value: type,
                  isExpanded: true,
                  decoration: InputDecoration(label: FitText(l10n.translate('documentType'))),
                  items: [for (final t in types) DropdownMenuItem(value: t, child: Text(l10n.translate('doc$t')))],
                  onChanged: docs.isLoading ? null : (value) => setState(() => _type = value),
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  icon: const Icon(Icons.event_rounded),
                  label: Text(_expiry == null
                      ? l10n.translate(type == 'DRIVING_LICENCE' ? 'setLicenceExpiry' : 'setExpiry')
                      : '${l10n.translate('expiresOn')}: ${_date(_expiry!)}'),
                  onPressed: docs.isLoading ? null : _pickExpiry,
                ),
                const SizedBox(height: 16),
                if (docs.isLoading)
                  FilledButton(onPressed: null, child: BusyLabel(busy: true, text: l10n.translate('uploadDocument')))
                else
                  FilledButton.icon(
                    icon: const Icon(Icons.photo_camera_rounded),
                    label: Text(l10n.translate('takePhoto')),
                    onPressed: () => _upload(type, ImageSource.camera),
                  ),
                const SizedBox(height: 4),
                TextButton.icon(
                  icon: const Icon(Icons.photo_library_outlined),
                  label: Text(l10n.translate('chooseGallery')),
                  onPressed: docs.isLoading ? null : () => _upload(type, ImageSource.gallery),
                ),
              ]),
              if (docs.items.isEmpty && !docs.isLoading && error == null)
                EmptyState(image: 'verification-pending.png', message: l10n.translate('noDocuments')),
              if (docs.items.isNotEmpty)
                SectionCard(title: l10n.translate('uploadedDocuments'), children: [
                  for (final (index, d) in docs.items.indexed) ...[
                    if (index > 0) const Padding(padding: EdgeInsets.symmetric(vertical: 14), child: Divider()),
                    Text(l10n.translate('doc${d.type}'), style: AppTypography.titleMedium()),
                    const SizedBox(height: 8),
                    Align(alignment: AlignmentDirectional.centerStart, child: _statusPill(d.status, l10n)),
                    if (d.status == 'REJECTED' && d.rejectionReason != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Text(d.rejectionReason!, style: AppTypography.bodySmall(color: AppColors.error, fontSize: 15)),
                      ),
                    if (d.expiryDate != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Text(
                          '${l10n.translate('expiresOn')} ${_date(d.expiryDate!)}',
                          style: AppTypography.bodySmall(color: AppColors.textMeta),
                        ),
                      ),
                  ],
                ]),
            ],
          ),
        ),
      ),
    );
  }
}
