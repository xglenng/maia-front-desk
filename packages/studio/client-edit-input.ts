import {z} from 'zod';
import {calendarClientSchema} from './calendar-client-schema';
const optionalText=(schema:z.ZodTypeAny)=>z.preprocess(value=>value===''||value===null?undefined:value,schema.optional());
export const editClientInput=z.object({
 firstName:z.string().trim().min(1,'First name is required.').max(120),
 lastName:z.string().trim().max(120),
 phone:optionalText(calendarClientSchema.shape.phone),
 email:optionalText(calendarClientSchema.shape.email),
 notes:z.string().trim().max(10000),
 updatedAt:z.string().datetime(),
}).strict();
