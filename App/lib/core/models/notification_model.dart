import 'json_utils.dart';

class NotificationModel {
  const NotificationModel({
    required this.id,
    required this.type,
    required this.title,
    required this.message,
    required this.isRead,
    required this.createdAt,
    this.shipmentId,
  });

  factory NotificationModel.fromJson(Map<String, dynamic> json) => NotificationModel(
        id: asString(json['id']),
        type: asString(json['type']),
        title: asString(json['title']),
        message: asString(json['message']),
        isRead: json['isRead'] == true,
        createdAt: asDate(json['createdAt']),
        shipmentId: json['relatedShipmentId'] as String?,
      );

  final String id;
  final String type;
  final String title;
  final String message;
  final bool isRead;
  final DateTime createdAt;
  final String? shipmentId;

  NotificationModel markedRead() => NotificationModel(
        id: id,
        type: type,
        title: title,
        message: message,
        isRead: true,
        createdAt: createdAt,
        shipmentId: shipmentId,
      );
}
