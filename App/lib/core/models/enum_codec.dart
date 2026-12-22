import '../constants/app_constants.dart';

/// Conversions between backend strings (Prisma enums) and the app enums.

UserRole userRoleFromApi(String? value) {
  switch (value) {
    case 'DRIVER':
      return UserRole.driver;
    case 'FLEET_OWNER':
      return UserRole.fleetOwner;
    case 'ADMIN':
      return UserRole.admin;
    default:
      return UserRole.cargoOwner;
  }
}

String userRoleToApi(UserRole role) {
  switch (role) {
    case UserRole.cargoOwner:
      return 'CARGO_OWNER';
    case UserRole.driver:
      return 'DRIVER';
    case UserRole.fleetOwner:
      return 'FLEET_OWNER';
    case UserRole.admin:
      return 'ADMIN';
  }
}

/// ACTIVE is the verified state of a cargo owner (BR-3).
VerificationStatus verificationFromApi(String? value) {
  switch (value) {
    case 'VERIFIED':
    case 'ACTIVE':
      return VerificationStatus.verified;
    case 'REJECTED':
      return VerificationStatus.rejected;
    case 'SUSPENDED':
      return VerificationStatus.suspended;
    default:
      return VerificationStatus.pending;
  }
}

/// BOOKED is the booked, not yet started state; the app calls it assigned.
ShipmentStatus shipmentStatusFromApi(String? value) {
  switch (value) {
    case 'BOOKED':
      return ShipmentStatus.assigned;
    case 'REACHED_PICKUP':
      return ShipmentStatus.atPickup;
    case 'CARGO_LOADED':
      return ShipmentStatus.loaded;
    case 'IN_TRANSIT':
      return ShipmentStatus.inTransit;
    case 'REACHED_DESTINATION':
      return ShipmentStatus.atDestination;
    case 'DELIVERED':
      return ShipmentStatus.delivered;
    case 'COMPLETED':
      return ShipmentStatus.completed;
    case 'CANCELLED':
      return ShipmentStatus.cancelled;
    default:
      return ShipmentStatus.pending;
  }
}

/// Position of a status on the five-step trip timeline; -1 before pickup.
int milestoneIndexOf(ShipmentStatus status) {
  switch (status) {
    case ShipmentStatus.atPickup:
      return 0;
    case ShipmentStatus.loaded:
      return 1;
    case ShipmentStatus.inTransit:
      return 2;
    case ShipmentStatus.atDestination:
      return 3;
    case ShipmentStatus.delivered:
    case ShipmentStatus.completed:
      return 4;
    default:
      return -1;
  }
}

/// A frozen record (open dispute, BR-25) shows as disputed whatever its status.
PaymentStatus paymentStatusFromApi(String? value, {bool frozen = false}) {
  if (frozen) return PaymentStatus.disputed;
  switch (value) {
    case 'PARTIAL':
      return PaymentStatus.partialAdvance;
    case 'PAID':
      return PaymentStatus.recordedPaid;
    default:
      return PaymentStatus.pending;
  }
}
