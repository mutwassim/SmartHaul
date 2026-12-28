import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:smarthaul/core/constants/freight_catalog.dart';
import 'package:smarthaul/core/localization/app_localizations.dart';
import 'package:smarthaul/core/localization/en_strings.dart';
import 'package:smarthaul/core/localization/ur_strings.dart';
import 'package:smarthaul/core/models/bid_model.dart';
import 'package:smarthaul/core/models/shipment_model.dart';

import 'support/fake_api.dart';

/// Vehicle and cargo names follow the language on screen (USE-13).
void main() {
  final urdu = RegExp('[\u0600-\u06FF]');
  void speak(String code) => AppLocalizations.current = AppLocalizations(Locale(code));
  tearDown(() => speak('en'));

  test('every vehicle and cargo type has an English and an Urdu name', () {
    for (final v in FreightCatalog.vehicles) {
      speak('en');
      expect(v.label, isNot(matches(urdu)), reason: v.code);
      expect(EnStrings.values, contains('vehicle_${v.code}'));
      speak('ur');
      expect(v.label, matches(urdu), reason: v.code);
      for (final c in v.compatibleCargos) {
        expect(FreightCatalog.cargoLabel(c), matches(urdu), reason: c);
        expect(EnStrings.values, contains('cargo_$c'));
      }
    }
  });

  test('a loaded shipment and bid change language without being fetched again', () {
    final s = ShipmentModel.fromJson(shipmentJson());
    final b = BidModel.fromJson({'id': 'b1', 'offeredVehicleType': 'TANKER'});
    expect(s.vehicleRequired, 'Heavy truck, six wheeler');
    expect(b.vehicleType, 'Tanker');
    speak('ur');
    expect(s.vehicleRequired, matches(urdu));
    expect(s.cargoTitle, matches(urdu));
    expect(b.vehicleType, 'ٹینکر');
  });

  test('a code this version does not know is still readable', () {
    expect(FreightCatalog.cargoLabel('NEW_KIND'), isNot(contains('_')));
  });

  test('both languages hold the same keys', () {
    expect(UrStrings.values.keys.toSet(), EnStrings.values.keys.toSet());
    expect(UrStrings.values['acceptingBidsNoticeText'], matches(urdu));
  });
}
