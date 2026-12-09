import { ItemReportRecord, LocationAgentOutput } from '../types/domain.js';

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function textLocationSimilarity(locA: string, locB: string): number {
  const tokensA = new Set(
    locA.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2)
  );
  const tokensB = new Set(
    locB.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2)
  );
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }
  return overlap / Math.max(tokensA.size, tokensB.size);
}

export function runLocationAgent(
  lostReport: Pick<ItemReportRecord, 'latitude' | 'longitude' | 'location_description'>,
  foundReport: Pick<ItemReportRecord, 'latitude' | 'longitude' | 'location_description'>
): LocationAgentOutput {
  const hasCoords =
    lostReport.latitude !== null &&
    lostReport.longitude !== null &&
    foundReport.latitude !== null &&
    foundReport.longitude !== null;

  if (hasCoords) {
    const distance = haversineKm(
      lostReport.latitude!,
      lostReport.longitude!,
      foundReport.latitude!,
      foundReport.longitude!
    );
    const roundedDist = Math.round(distance * 100) / 100;

    // Smooth proximity curve suited for campuses, transit hubs, and cities
    let score: number;
    let label: string;
    if (roundedDist <= 0.15) {
      score = 98;
      label = 'Immediate vicinity (<150m)';
    } else if (roundedDist <= 0.5) {
      score = 90;
      label = 'Same campus / block (<500m)';
    } else if (roundedDist <= 1.5) {
      score = 78;
      label = 'Walking distance (<1.5km)';
    } else if (roundedDist <= 5) {
      score = 60;
      label = 'Nearby district (<5km)';
    } else if (roundedDist <= 15) {
      score = 38;
      label = 'Same city area (<15km)';
    } else if (roundedDist <= 40) {
      score = 18;
      label = 'Distant metro region (<40km)';
    } else {
      score = 5;
      label = 'Geographically far (>40km)';
    }

    return {
      distance_km: roundedDist,
      location_score: score,
      proximity_label: label,
      missing_coordinates: false,
      notes: `Computed geodesic distance: ${roundedDist} km between "${lostReport.location_description}" and "${foundReport.location_description}".`,
    };
  }

  // Missing coordinates: use text location clues if overlapping, else return null score so missing info isn't penalized as mismatch
  const textSim = textLocationSimilarity(lostReport.location_description, foundReport.location_description);
  if (textSim >= 0.4) {
    const score = Math.round(65 + textSim * 30);
    return {
      distance_km: null,
      location_score: Math.min(95, score),
      proximity_label: 'Location name overlap (no GPS coordinates)',
      missing_coordinates: true,
      notes: `Coordinates unavailable on at least one report; location text matches ("${lostReport.location_description}" vs "${foundReport.location_description}").`,
    };
  }

  return {
    distance_km: null,
    location_score: null,
    proximity_label: 'Coordinates missing — neutral evidence',
    missing_coordinates: true,
    notes: 'GPS coordinates unavailable on one or both reports; excluded from penalty scoring.',
  };
}
