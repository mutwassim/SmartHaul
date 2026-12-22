/// Tolerant readers for backend JSON: a missing or oddly typed field gives a
/// default instead of throwing in the middle of building a screen.
double asDouble(dynamic value, [double fallback = 0]) => value is num ? value.toDouble() : fallback;

int asInt(dynamic value, [int fallback = 0]) => value is num ? value.toInt() : fallback;

String asString(dynamic value, [String fallback = '']) => value is String ? value : fallback;

DateTime asDate(dynamic value) =>
    (value is String ? DateTime.tryParse(value) : null)?.toLocal() ?? DateTime.fromMillisecondsSinceEpoch(0);

Map<String, dynamic> asMap(dynamic value) => value is Map<String, dynamic> ? value : const {};

List<Map<String, dynamic>> asMapList(dynamic value) =>
    value is List ? value.whereType<Map<String, dynamic>>().toList() : const [];
