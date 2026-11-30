/**
 * Utilities for Airbnb-style approximate location privacy on public (non-login) views.
 * Shields exact house street addresses and front-door GPS coordinates while preserving
 * approximate neighborhood/campus proximity so bounce rates stay low.
 */

export interface ApproxCoords {
  lat: number;
  lng: number;
  isApproximate: boolean;
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministically offsets GPS coordinates by ~220m - 320m based on property ID
 * so public map previews display the general area rather than the exact building gate.
 */
export function getApproximateCoordinates(
  lat: number,
  lng: number,
  seedId: string = ''
): ApproxCoords {
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng) || (numLat === 0 && numLng === 0)) {
    return { lat: 0, lng: 0, isApproximate: false };
  }

  const h = hashSeed(seedId || `${numLat.toFixed(4)}:${numLng.toFixed(4)}`);
  // Deterministic angle in radians [0, 2*PI)
  const angleRad = ((h % 360) * Math.PI) / 180;
  // Deterministic distance between 220m and 320m
  const distanceMeters = 220 + ((h >>> 9) % 101);

  const metersPerDegLat = 111320;
  const cosLat = Math.max(0.2, Math.cos((numLat * Math.PI) / 180));
  const deltaLat = (Math.sin(angleRad) * distanceMeters) / metersPerDegLat;
  const deltaLng = (Math.cos(angleRad) * distanceMeters) / (metersPerDegLat * cosLat);

  return {
    lat: Number((numLat + deltaLat).toFixed(5)),
    lng: Number((numLng + deltaLng).toFixed(5)),
    isApproximate: true
  };
}

/**
 * Strips detailed street names, house numbers, RT/RW, alleyways (Gang/Lorong), and blocks
 * for unauthenticated visitors, falling back cleanly to Area/Kecamatan + City.
 */
export function maskStreetAddress(
  fullAddress?: string,
  area?: string,
  city?: string
): string {
  const cleanArea = String(area || '').trim();
  const cleanCity = String(city || '').trim();

  if (cleanArea && cleanCity && !cleanCity.toLowerCase().includes(cleanArea.toLowerCase())) {
    return `Area ${cleanArea}, ${cleanCity}`;
  }
  if (cleanArea) {
    return `Area ${cleanArea}`;
  }

  const raw = String(fullAddress || '').trim();
  if (!raw) {
    return cleanCity ? `Area ${cleanCity}` : 'Lokasi Area Kampus (Login untuk detail)';
  }

  const parts = raw
    .split(',')
    .map(p => p.trim())
    .filter(p => p && !/^(jl\.?|jalan|no\.?|nomor|rt\.?\s*\d+|rw\.?\s*\d+|blok|gang|gg\.?|lorong|lr\.?|kav\.?|perum)/i.test(p) && !/^\d+[a-z]?$/i.test(p));

  const coarseSegments = parts.slice(-2);
  if (coarseSegments.length > 0) {
    return `Area ${coarseSegments.join(', ')}`;
  }

  return cleanCity ? `Area ${cleanCity}` : 'Area Terverifikasi (Login untuk alamat lengkap)';
}
