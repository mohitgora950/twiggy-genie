export interface Point {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_KM = 6371;
const RIDER_SPEED_KMH = 20;
/** India has one time zone and no daylight saving. */
const INDIA_OFFSET_MINUTES = 330;
const DAY_MINUTES = 24 * 60;

export function distanceKm(a: Point, b: Point): number {
  const radians = Math.PI / 180;
  const dLat = (b.lat - a.lat) * radians;
  const dLng = (b.lng - a.lng) * radians;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function travelMinutes(from: Point, to: Point): number {
  return Math.ceil((distanceKm(from, to) / RIDER_SPEED_KMH) * 60);
}

/** The calendar day in India, such as "2026-12-21". */
export function indiaDate(now: Date): string {
  return new Date(now.getTime() + INDIA_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10);
}

function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** `openHours` is Indian time, such as "10:00-23:00" or, past midnight, "18:00-02:00". */
export function isWithinHours(openHours: string, now: Date): boolean {
  const [open = 0, close = 0] = openHours.split('-').map(toMinutes);
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const time = (utcMinutes + INDIA_OFFSET_MINUTES) % DAY_MINUTES;
  return open < close ? time >= open && time < close : time >= open || time < close;
}
