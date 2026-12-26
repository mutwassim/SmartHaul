const { z } = require('zod');
const { VEHICLE_TYPES, CARGO_TYPES } = require('../../config/constants');
const { dateOnly, today } = require('../../utils/deliveryDate');

const vehicleTypeEnum = z.enum(Object.keys(VEHICLE_TYPES));

const previewRouteSchema = z.object({
  pickupLat: z.number().min(-90).max(90),
  pickupLng: z.number().min(-180).max(180),
  dropoffLat: z.number().min(-90).max(90),
  dropoffLng: z.number().min(-180).max(180),
});

const createShipmentSchema = z.object({
  pickupAddress: z.string().min(3, 'Pickup address is required'),
  pickupLat: z.number().min(-90).max(90),
  pickupLng: z.number().min(-180).max(180),
  pickupContactName: z.string().optional(),
  pickupContactPhone: z.string().optional(),
  
  dropoffAddress: z.string().min(3, 'Dropoff address is required'),
  dropoffLat: z.number().min(-90).max(90),
  dropoffLng: z.number().min(-180).max(180),
  dropoffContactName: z.string().optional(),
  dropoffContactPhone: z.string().optional(),

  cargoType: z.enum(CARGO_TYPES, { errorMap: () => ({ message: 'Choose a cargo type from the list' }) }),
  cargoWeight: z.number().positive('Cargo weight must be greater than 0 tonnes'),
  cargoDimensions: z.string().optional(),
  requiredVehicleType: vehicleTypeEnum,
  expectedDeliveryDate: z.string().refine(
    (dateStr) => Number.isFinite(Date.parse(dateStr)) && dateOnly(dateStr) >= today(),
    'Expected delivery date cannot be in the past (BR-6)'
  ),
  isDraft: z.boolean().default(false),
}).refine((s) => s.pickupLat !== s.dropoffLat || s.pickupLng !== s.dropoffLng, {
  message: 'Pickup and drop-off must be different places',
  path: ['dropoffAddress'],
});

const acceptBidSchema = z.object({
  bidId: z.string().uuid('Valid Bid UUID required'),
  expectedFare: z.number().positive('The fare you saw (expectedFare) is required'),
});

const cancelShipmentSchema = z.object({
  reason: z.string().min(3, 'Cancellation reason is required'),
});

const noShowSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

module.exports = {
  noShowSchema,
  previewRouteSchema,
  createShipmentSchema,
  acceptBidSchema,
  cancelShipmentSchema,
};
