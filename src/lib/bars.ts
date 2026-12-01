// Bar search on real OpenStreetMap data (Overpass API + Nominatim name search) and place search (Nominatim).
// All free and without API key. Sample data is only used when the data source
// cannot be reached and is always marked as such in the UI.
import { Platform } from 'react-native';
import type { BarCandidate } from './types';

export type Origin = { lat: number; lng: number; label: string };

const USER_AGENT = 'ShishaConnect/1.0 (private group app)';
// Browsers send their own User-Agent; setting it there would force a CORS preflight the APIs may reject.
const IDENTIFY: Record<string, string> = Platform.OS === 'web' ? {} : { 'User-Agent': USER_AGENT };
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

type OverpassElement = {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

function addressFromTags(tags: Record<string, string>): string | null {
  const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
  const city = [tags['addr:postcode'], tags['addr:city']].filter(Boolean).join(' ');
  const full = [street, city].filter(Boolean).join(', ');
  return full || tags['addr:full'] || null;
}

async function fetchWithTimeout(input: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Names that mark a shisha place even without dedicated tags (e.g. "Narjil Lounge", "Diwan Shisha").
const NAME_PATTERN = 'shisha|hookah|narg|narj|argile|wasserpfeife|huka';

function overpassQuery(origin: Origin, radiusKm: number): string {
  const around = `(around:${Math.round(radiusKm * 1000)},${origin.lat},${origin.lng})`;
  // Fetch the (indexed) venue types first and filter that small set – a name regex over all
  // objects in the area is too slow for the public servers and times out under load.
  return `[out:json][timeout:20];
nwr["amenity"~"^(bar|pub|cafe|restaurant|nightclub|hookah_lounge|fast_food)$"]${around}->.venues;
(
  nwr.venues["amenity"="hookah_lounge"];
  nwr.venues["shisha"~"^(yes|only)$"];
  nwr.venues["smoking"="hookah"];
  nwr.venues["name"~"${NAME_PATTERN}",i];
);
out center tags 100;`;
}

function toCandidate(
  origin: Origin,
  externalId: string,
  name: string,
  lat: number,
  lng: number,
  details: Partial<Pick<BarCandidate, 'address' | 'opening_hours' | 'website' | 'phone'>>,
): BarCandidate {
  return {
    key: externalId,
    external_id: externalId,
    name,
    address: details.address ?? null,
    lat,
    lng,
    opening_hours: details.opening_hours ?? null,
    website: details.website ?? null,
    phone: details.phone ?? null,
    source: 'osm',
    distanceKm: distanceKm(origin, { lat, lng }),
  };
}

async function queryOverpassEndpoint(endpoint: string, query: string, origin: Origin): Promise<BarCandidate[]> {
  const response = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...IDENTIFY },
      body: `data=${encodeURIComponent(query)}`,
    },
    10000,
  );
  if (!response.ok) throw new Error(`Overpass ${response.status}`);
  const data = (await response.json()) as { elements: OverpassElement[]; remark?: string };
  // An overloaded server answers 200 with a "runtime error" remark and no results.
  if (data.remark?.includes('error')) throw new Error(data.remark);
  const bars: BarCandidate[] = [];
  for (const el of data.elements) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    const tags = el.tags ?? {};
    if (lat == null || lng == null || !tags.name) continue;
    bars.push(
      toCandidate(origin, `osm:${el.type}/${el.id}`, tags.name, lat, lng, {
        address: addressFromTags(tags),
        opening_hours: tags.opening_hours,
        website: tags.website ?? tags['contact:website'],
        phone: tags.phone ?? tags['contact:phone'],
      }),
    );
  }
  return bars;
}

/** Overpass API: tagged shisha places. Both public servers are asked at once; the first answer wins. */
function searchOverpass(origin: Origin, radiusKm: number): Promise<BarCandidate[]> {
  const query = overpassQuery(origin, radiusKm);
  return Promise.any(OVERPASS_ENDPOINTS.map((endpoint) => queryOverpassEndpoint(endpoint, query, origin)));
}

type NominatimPlace = {
  osm_type: 'node' | 'way' | 'relation';
  osm_id: number;
  lat: string;
  lon: string;
  name?: string;
  category?: string;
  type?: string;
  address?: Record<string, string>;
  extratags?: Record<string, string> | null;
};

const VENUE_TYPES = new Set(['bar', 'pub', 'cafe', 'restaurant', 'nightclub', 'hookah_lounge', 'fast_food']);

/** Nominatim name search ("Shisha" in the name) – same OpenStreetMap data, independent servers. */
async function searchNominatim(origin: Origin, radiusKm: number): Promise<BarCandidate[]> {
  const dLat = radiusKm / 111;
  const dLng = radiusKm / (111 * Math.cos((origin.lat * Math.PI) / 180));
  const viewbox = [origin.lng - dLng, origin.lat + dLat, origin.lng + dLng, origin.lat - dLat].join(',');
  const bars: BarCandidate[] = [];
  for (const term of ['shisha', 'hookah']) {
    const url =
      'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=50&bounded=1&addressdetails=1&extratags=1' +
      `&accept-language=de&viewbox=${viewbox}&q=${term}`;
    const response = await fetchWithTimeout(url, { headers: IDENTIFY }, 15000);
    if (!response.ok) throw new Error(`Nominatim ${response.status}`);
    for (const place of (await response.json()) as NominatimPlace[]) {
      if (!place.name || place.category !== 'amenity' || !VENUE_TYPES.has(place.type ?? '')) continue;
      const lat = parseFloat(place.lat);
      const lng = parseFloat(place.lon);
      if (distanceKm(origin, { lat, lng }) > radiusKm) continue;
      const a = place.address ?? {};
      const street = [a.road, a.house_number].filter(Boolean).join(' ');
      const city = [a.postcode, a.city ?? a.town ?? a.village].filter(Boolean).join(' ');
      bars.push(
        toCandidate(origin, `osm:${place.osm_type}/${place.osm_id}`, place.name, lat, lng, {
          address: [street, city].filter(Boolean).join(', ') || null,
          opening_hours: place.extratags?.opening_hours,
          website: place.extratags?.website ?? place.extratags?.['contact:website'],
          phone: place.extratags?.phone ?? place.extratags?.['contact:phone'],
        }),
      );
    }
  }
  return bars;
}

/**
 * Shisha bars from OpenStreetMap around a point. Asks Overpass (tags) and Nominatim (names)
 * in parallel, so one overloaded service does not leave the list empty.
 * Throws only if neither service answers.
 */
export async function searchOsmBars(origin: Origin, radiusKm: number): Promise<BarCandidate[]> {
  const [overpass, nominatim] = await Promise.allSettled([
    searchOverpass(origin, radiusKm),
    searchNominatim(origin, radiusKm),
  ]);
  if (overpass.status === 'rejected' && nominatim.status === 'rejected') throw overpass.reason;
  const merged = new Map<string, BarCandidate>();
  // Overpass first: it carries the richer tags (opening hours etc.).
  for (const result of [overpass, nominatim]) {
    if (result.status !== 'fulfilled') continue;
    for (const bar of result.value) if (!merged.has(bar.key)) merged.set(bar.key, bar);
  }
  return [...merged.values()].sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
}

/** Turns a typed place ("Zürich HB", "8004") into coordinates. */
export async function geocode(query: string): Promise<Origin | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=de&q=${encodeURIComponent(query)}`;
  const response = await fetchWithTimeout(url, { headers: IDENTIFY }, 15000);
  if (!response.ok) throw new Error(`Ortssuche fehlgeschlagen (${response.status})`);
  const results = (await response.json()) as { lat: string; lon: string; display_name: string; name?: string }[];
  const first = results[0];
  if (!first) return null;
  return {
    lat: parseFloat(first.lat),
    lng: parseFloat(first.lon),
    label: first.name || first.display_name.split(',')[0] || query,
  };
}

/** Clearly labelled sample bars – only used when no real data source is reachable. */
export function sampleBars(origin: Origin): BarCandidate[] {
  const samples = [
    { name: 'Beispiel-Lounge Amber', dLat: 0.004, dLng: 0.006, hours: 'Mo-Su 17:00-02:00' },
    { name: 'Beispiel-Bar Wolke 7', dLat: -0.007, dLng: 0.002, hours: 'Th-Sa 19:00-03:00' },
    { name: 'Beispiel-Café Nargile', dLat: 0.011, dLng: -0.009, hours: null },
  ];
  return samples.map((s, i) => {
    const lat = origin.lat + s.dLat;
    const lng = origin.lng + s.dLng;
    return {
      key: `sample:${i}`,
      external_id: `sample:${i}`,
      name: s.name,
      address: 'Beispieldaten – keine echte Adresse',
      lat,
      lng,
      opening_hours: s.hours,
      source: 'sample' as const,
      distanceKm: distanceKm(origin, { lat, lng }),
    };
  });
}

const DAY_NAMES: Record<string, string> = { Mo: 'Mo', Tu: 'Di', We: 'Mi', Th: 'Do', Fr: 'Fr', Sa: 'Sa', Su: 'So', PH: 'Feiertage' };

/** OSM opening_hours in German day abbreviations, one rule per line. */
export function formatOpeningHours(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return raw
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, (d) => DAY_NAMES[d] ?? d)
    .replace(/\boff\b/g, 'geschlossen')
    .split(/\s*;\s*/)
    .join('\n');
}

export function navigationUrl(bar: Pick<BarCandidate, 'lat' | 'lng' | 'name' | 'address'>): string {
  const hasCoords = bar.lat != null && bar.lng != null;
  const destination = hasCoords ? `${bar.lat},${bar.lng}` : `${bar.name} ${bar.address ?? ''}`.trim();
  if (Platform.OS === 'ios') {
    return `https://maps.apple.com/?daddr=${encodeURIComponent(destination)}&q=${encodeURIComponent(bar.name)}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

export function barKey(bar: { id?: string; external_id?: string | null }): string {
  return bar.external_id || `bar:${bar.id}`;
}
