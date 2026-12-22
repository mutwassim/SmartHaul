import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../../common/widgets/error_banner.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../core/constants/app_constants.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/auth_provider.dart';
import '../../core/state/document_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';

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
    WidgetsBinding.instance.addPostFrameCallback((_) => context.read<DocumentProvider>().load());
  }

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
    if (date != null) setState(() => _expiry = date);
  }

  Future<void> _upload(String type, ImageSource source) async {
    final l10n = AppLocalizations.of(context);
    final docs = context.read<DocumentProvider>();
    final picked = await _picker.pickImage(source: source, maxWidth: 2000, imageQuality: 85);
    if (picked == null) return;
    final file = File(picked.path);
    if (await file.length() > _maxBytes) {
      setState(() => _problem = l10n.translate('documentTooLarge'));
      return;
    }
    setState(() {
      _problem = null;
      _done = null;
    });
    final ok = await docs.upload(file, type, expiry: _expiry);
    if (!mounted) return;
    setState(() {
      _done = ok ? l10n.translate('documentUploaded') : null;
      if (ok) _expiry = null;
    });
  }

  Color _statusColour(String status) => switch (status) {
        'VERIFIED' => AppColors.secondary,
        'REJECTED' => AppColors.error,
        _ => AppColors.outline,
      };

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
          onRefresh: docs.load,
          child: ListView(
            padding: AppShapes.screenPadding,
            children: [
              Text(l10n.translate('documentsIntro')),
              const SizedBox(height: 12),
              if (error != null) ErrorBanner(message: error, onRetry: _problem == null ? docs.load : null),
              if (_done != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Text(_done!, style: const TextStyle(color: AppColors.secondary, fontWeight: FontWeight.w600)),
                ),
              DropdownButtonFormField<String>(
                value: type,
                decoration: InputDecoration(labelText: l10n.translate('documentType'), border: const OutlineInputBorder()),
                items: [for (final t in types) DropdownMenuItem(value: t, child: Text(l10n.translate('doc$t')))],
                onChanged: (value) => setState(() => _type = value),
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                icon: const Icon(Icons.event),
                label: Text(_expiry == null
                    ? l10n.translate('setExpiry')
                    : '${l10n.translate('expiresOn')}: ${_expiry!.toIso8601String().substring(0, 10)}'),
                onPressed: _pickExpiry,
              ),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(
                  child: FilledButton.icon(
                    icon: const Icon(Icons.photo_camera),
                    label: Text(l10n.translate('takePhoto')),
                    onPressed: docs.isLoading ? null : () => _upload(type, ImageSource.camera),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    icon: const Icon(Icons.photo_library),
                    label: Text(l10n.translate('fromGallery')),
                    onPressed: docs.isLoading ? null : () => _upload(type, ImageSource.gallery),
                  ),
                ),
              ]),
              if (docs.isLoading) const Padding(padding: EdgeInsets.only(top: 12), child: LinearProgressIndicator()),
              const SizedBox(height: 16),
              if (docs.items.isEmpty && !docs.isLoading) Text(l10n.translate('noDocuments')),
              for (final d in docs.items)
                Card(
                  child: ListTile(
                    leading: Icon(
                      d.status == 'VERIFIED' ? Icons.check_circle : (d.status == 'REJECTED' ? Icons.cancel : Icons.hourglass_top),
                      color: _statusColour(d.status),
                    ),
                    title: Text(l10n.translate('doc${d.type}')),
                    subtitle: Text([
                      l10n.translate('doc${d.status}'),
                      if (d.status == 'REJECTED' && d.rejectionReason != null) d.rejectionReason!,
                      if (d.expiryDate != null) '${l10n.translate('expiresOn')} ${d.expiryDate!.toIso8601String().substring(0, 10)}',
                    ].join(' · ')),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
