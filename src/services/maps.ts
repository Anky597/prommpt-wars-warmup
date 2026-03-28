export interface Coords {
  lat: number;
  lng: number;
}

export async function geocodeLocation(location: string, bias?: Coords): Promise<{ coords: Coords; address: string }> {
  const apiKey = (import.meta as any).env.VITE_GOOGLE_MAPS_API_KEY;
  if (!apiKey || apiKey === "MY_GOOGLE_MAPS_API_KEY") {
    throw new Error("Google Maps API Key missing. Please configure it in Secrets.");
  }

  // We use a very tight bias if coordinates are available to help the geocoder
  const biasParam = bias ? `&location=${bias.lat},${bias.lng}&radius=10000` : "";
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(location)}${biasParam}&key=${apiKey}`;

  const response = await fetch(url);
  const data = await response.json();

  if (data.status === "ZERO_RESULTS") {
    // We throw a specific error code so the UI can trigger the Places API fallback
    const error = new Error("GEO_ZERO_RESULTS");
    (error as any).location = location;
    throw error;
  }

  if (data.status !== "OK") {
    throw new Error(`Geocoding failed: ${data.status}`);
  }

  const result = data.results[0];
  return {
    coords: result.geometry.location,
    address: result.formatted_address
  };
}

export function getAvoidanceRadius(severity: string): number {
  switch (severity) {
    case 'CRITICAL': return 1000; // 1km
    case 'HIGH': return 500;    // 500m
    case 'MEDIUM': return 200;  // 200m
    default: return 100;        // 100m
  }
}
