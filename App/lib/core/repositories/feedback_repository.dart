
import '../network/api_client.dart';

/// Ratings and complaints (FR-CO-15 to FR-CO-17).
class FeedbackRepository {
  FeedbackRepository(this._api);

  final ApiClient _api;

  Future<void> rate(String shipmentId, int score, {String? review}) => _api.post('/ratings', body: {
        'shipmentId': shipmentId,
        'score': score,
        if (review != null && review.isNotEmpty) 'review': review,
      });

  Future<void> raiseComplaint({
    required String shipmentId,
    required String category,
    required String description,
    List<String> imagePaths = const [],
  }) async {
    final files = [for (final path in imagePaths) await ApiClient.imagePart('attachments', path)];
    await _api.upload('/complaints',
        fields: {'shipmentId': shipmentId, 'category': category, 'description': description}, files: files);
  }
}
