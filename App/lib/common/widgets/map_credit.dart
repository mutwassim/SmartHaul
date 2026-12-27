import 'package:flutter/material.dart';

import '../../core/theme/app_colors.dart';
import 'fit_text.dart';

/// The credit OpenStreetMap asks for, in the corner of a map. It never grows wider than the map.
class MapCredit extends StatelessWidget {
  const MapCredit({super.key});

  @override
  Widget build(BuildContext context) => Align(
        alignment: Alignment.bottomRight,
        child: Container(
          color: AppColors.card,
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
          child: const FitText('© OpenStreetMap contributors', style: TextStyle(fontSize: 12, color: AppColors.ink)),
        ),
      );
}
