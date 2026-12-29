import { z } from 'zod';
import { tollFreeInput } from './toll-free-input';

export const tollFreeReservation = tollFreeInput.pick({
 BusinessName: true, BusinessContactFirstName: true, BusinessContactLastName: true,
 BusinessContactEmail: true, BusinessStreetAddress: true, BusinessCity: true,
 BusinessStateProvinceRegion: true, BusinessPostalCode: true, BusinessType: true,
}).strict();

export const reservedStudioDetails = z.object({
 mode: z.literal('RESERVE_NUMBER'),
 details: tollFreeReservation,
 autoSubmitVolume: tollFreeInput.shape.MessageVolume.optional(),
});
