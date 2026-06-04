import { z } from 'zod';

export const PingSchema = z.object({
  rakeId: z.string(),
  lat: z.number(),
  lng: z.number(),
  speed: z.number().min(0),
  heading: z.number().min(0).max(360).optional(),
  timestamp: z.string().datetime()
});
export type Ping = z.infer<typeof PingSchema>;

export const RakeSchema = z.object({
  rakeId: z.string(),
  material: z.string(),
  quantity: z.number().int().positive(),
  source: z.string(),
  eta: z.string().datetime(),
  status: z.enum(['inbound', 'loading', 'unloading', 'dispatched']),
  priority: z.number().int().min(0)
});
export type Rake = z.infer<typeof RakeSchema>;

export const GeoJsonPolygonSchema = z.object({
  type: z.literal('Polygon'),
  coordinates: z.array(z.array(z.tuple([z.number(), z.number()])))
});
export type GeoJsonPolygon = z.infer<typeof GeoJsonPolygonSchema>;

export const ZoneSchema = z.object({
  zoneId: z.string(),
  name: z.string(),
  polygon: GeoJsonPolygonSchema,
  expectedDwellMinutes: z.number().int().positive()
});
export type Zone = z.infer<typeof ZoneSchema>;

export const TatEventSchema = z.object({
  rakeId: z.string(),
  zoneId: z.string(),
  entryAt: z.string().datetime(),
  exitAt: z.string().datetime().optional(),
  dwellSeconds: z.number().int().nonnegative().optional(),
  idleSeconds: z.number().int().nonnegative(),
  delayed: z.boolean()
});
export type TatEvent = z.infer<typeof TatEventSchema>;
