import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../../common/widgets/fit_text.dart';
import '../../common/widgets/error_banner.dart';
import '../../common/widgets/section_card.dart';
import '../../common/widgets/smart_haul_app_bar.dart';
import '../../core/config/app_config.dart';
import '../../core/localization/app_localizations.dart';
import '../../core/state/driver_provider.dart';
import '../../core/theme/app_colors.dart';
import '../../core/theme/app_shapes.dart';
import '../../core/theme/app_typography.dart';

/// Photograph the delivery (1 to 5 images, 1 MB each), upload them, then mark
/// the trip Delivered (FR-DR-14, BR-15).
class ProofOfDeliveryScreen extends StatefulWidget {
  const ProofOfDeliveryScreen({super.key});

  @override
  State<ProofOfDeliveryScreen> createState() => _ProofOfDeliveryScreenState();
}

class _ProofOfDeliveryScreenState extends State<ProofOfDeliveryScreen> {
  static const int _maxBytes = 1024 * 1024;

  final _picker = ImagePicker();
  final _note = TextEditingController();
  final List<File> _images = [];
  String? _problem;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _add(ImageSource source) async {
    final l10n = AppLocalizations.of(context);
    if (_images.length >= AppConfig.podMaxImages) return;
    // The picker shrinks the photograph so it stays under the 1 MB limit.
    final picked = await _picker.pickImage(
      source: source,
      maxWidth: AppConfig.podImageMaxWidth.toDouble(),
      imageQuality: AppConfig.podImageQuality,
    );
    if (picked == null) return;
    final file = File(picked.path);
    if (await file.length() > _maxBytes) {
      setState(() => _problem = l10n.translate('imageTooLarge'));
      return;
    }
    setState(() {
      _problem = null;
      _images.add(file);
    });
  }

  Future<void> _submit() async {
    final driver = context.read<DriverProvider>();
    final uploaded = await driver.uploadProof(_images, note: _note.text.trim());
    if (!uploaded) return;
    await driver.advance();
    if (mounted && driver.error == null) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final driver = context.watch<DriverProvider>();
    final error = _problem ?? driver.error;

    final full = _images.length >= AppConfig.podMaxImages;

    return Scaffold(
      appBar: SmartHaulAppBar(title: l10n.translate('podTitle'), showBackButton: true),
      body: SafeArea(
        child: ListView(
          padding: AppShapes.screenPadding,
          children: [
            InfoNote(icon: Icons.photo_camera_rounded, message: l10n.translate('podIntro')),
            if (error != null) ErrorBanner(message: error),
            SectionCard(
              children: [
                Row(children: [
                  Expanded(child: Text(l10n.translate('podPhotos'), style: AppTypography.titleLarge())),
                  Text(
                    '${_images.length} / ${AppConfig.podMaxImages}',
                    style: AppTypography.telematicCode(color: AppColors.textMeta, fontSize: 16),
                  ),
                ]),
                const SizedBox(height: 16),
                if (_images.isEmpty)
                  Container(
                    height: 132,
                    decoration: BoxDecoration(color: AppColors.page, borderRadius: AppShapes.roundedMedium),
                    child: const Icon(Icons.add_a_photo_outlined, size: 40, color: AppColors.textMeta),
                  )
                else
                  Wrap(spacing: 12, runSpacing: 12, children: [
                    for (final image in _images)
                      _PhotoTile(
                        image: image,
                        removeLabel: l10n.translate('removePhoto'),
                        onRemove: driver.isLoading ? null : () => setState(() => _images.remove(image)),
                      ),
                  ]),
                const SizedBox(height: 16),
                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(AppShapes.dominantActionHeight)),
                  icon: const Icon(Icons.photo_camera_rounded),
                  label: Text(l10n.translate('takePhoto')),
                  onPressed: full || driver.isLoading ? null : () => _add(ImageSource.camera),
                ),
                const SizedBox(height: 8),
                TextButton.icon(
                  icon: const Icon(Icons.photo_library_outlined),
                  label: Text(l10n.translate('fromGallery')),
                  onPressed: full || driver.isLoading ? null : () => _add(ImageSource.gallery),
                ),
              ],
            ),
            TextField(
              controller: _note,
              decoration: InputDecoration(label: FitText(l10n.translate('deliveryNote'))),
            ),
            const SizedBox(height: 12),
          ],
        ),
      ),
      bottomNavigationBar: BottomAction(
        child: FilledButton(
          onPressed: driver.isLoading || _images.isEmpty ? null : _submit,
          child: BusyLabel(busy: driver.isLoading, text: l10n.translate('confirmDeliveryCompletion')),
        ),
      ),
    );
  }
}

/// One chosen photo with a remove button that has a full-size touch area.
class _PhotoTile extends StatelessWidget {
  const _PhotoTile({required this.image, required this.removeLabel, required this.onRemove});

  final File image;
  final String removeLabel;
  final VoidCallback? onRemove;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 112,
      height: 112,
      child: Stack(
        children: [
          Positioned.fill(
            child: ClipRRect(
              borderRadius: AppShapes.roundedMedium,
              child: Image.file(image, fit: BoxFit.cover, excludeFromSemantics: true),
            ),
          ),
          PositionedDirectional(
            end: 0,
            top: 0,
            child: IconButton(
              tooltip: removeLabel,
              onPressed: onRemove,
              icon: Container(
                width: 30,
                height: 30,
                decoration: const BoxDecoration(color: AppColors.ink, shape: BoxShape.circle),
                child: const Icon(Icons.close_rounded, size: 18, color: Colors.white),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
