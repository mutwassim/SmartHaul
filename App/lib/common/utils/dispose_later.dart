import 'package:flutter/widgets.dart';

/// Disposes dialog text controllers once the dialog's exit animation is over.
/// `showDialog` completes the moment the dialog is popped, but the field is
/// still rebuilt while it fades out, so disposing right away crashes it.
void disposeLater(Iterable<TextEditingController> controllers) {
  Future<void>.delayed(const Duration(milliseconds: 400), () {
    for (final controller in controllers) {
      controller.dispose();
    }
  });
}
