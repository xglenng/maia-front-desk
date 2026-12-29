import { z } from 'zod';
import { tollFreeFields, tollFreeInput } from './toll-free-input';

export const tollFreeReservation = tollFreeFields.pick({
 BusinessName: true, BusinessContactFirstName: true, BusinessContactLastName: true,
 BusinessContactEmail: true, BusinessStreetAddress: true, BusinessCity: true,
 BusinessStateProvinceRegion: true, BusinessPostalCode: true, BusinessType: true,
}).strict();

export const supplementalVerificationDetails = tollFreeFields.pick({
 BusinessWebsite: true, BusinessContactPhone: true, BusinessRegistrationNumber: true,
}).partial().strict();

export const reservedStudioDetails = z.object({
 mode: z.literal('RESERVE_NUMBER'),
 details: tollFreeReservation,
 supplementalDetails: supplementalVerificationDetails.optional(),
 verification: tollFreeInput.optional(),
 autoSubmitVolume: tollFreeFields.shape.MessageVolume.optional(),
});
