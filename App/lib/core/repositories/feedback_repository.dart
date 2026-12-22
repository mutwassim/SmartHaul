
import '../models/json_utils.dart';
import '../network/api_client.dart';

/// One rating a user received, for the bidder summary (FR-CO-6).
class RatingEntry {
  const RatingEntry({required this.score, required this.review, required this.fromName, required this.createdAt});
  final int score;
  final String review;
  final String fromName;
  final DateTime createdAt;

  factory RatingEntry.fromJson(Map<String, dynamic> json) => RatingEntry(
        score: asInt(json['score']),
        review: asString(json['review']),
        fromName: asString(asMap(json['fromUser'])['name']),
        createdAt: asDate(json['createdAt']),
      );
}

/// Ratings and complaints (FR-CO-15 to FR-CO-17).
class FeedbackRepository {
  FeedbackRepository(this._api);

  final ApiClient _api;

  Future<void> rate(String shipmentId, int score, {String? review}) => _api.post('/ratings', body: {
        'shipmentId': shipmentId,
        'score': score,
        if (review != null && review.isNotEmpty) 'review': review,
      });

  /// The latest ratings a user has received (FR-CO-6).
  Future<List<RatingEntry>> ratingsOf(String userId) async =>
      asMapList(await _api.get('/ratings/user/$userId')).map(RatingEntry.fromJson).toList();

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
