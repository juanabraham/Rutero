// --- State ---
let map = null;
let directionsService = null;
let geocoder = null;
let originMarker = null;
let destMarker = null;
let routeRenderers = [];
let originCoords = null; // {lat, lng}
let destCoords = null;
let mapLoaded = false;
let apiKey = '';
let lastRouteData = []; // stored for re-ranking when slider changes
let activeField = 'destination'; // which field map clicks affect: 'origin' or 'destination'

const originInput = document.getElementById('originInput');
const destinationInput = document.getElementById('destinationInput');
const searchBtn = document.getElementById('searchBtn');
const statusEl = document.getElementById('status');
const routesList = document.getElementById('routesList');
const weightSlider = document.getElementById('weightSlider');
const weightLabel = document.getElementById('weightLabel');

// --- Active field toggling (which field gets map clicks) ---
function setActiveField(field) {
  activeField = field;
  originInput.classList.toggle('field-active', field === 'origin');
  destinationInput.classList.toggle('field-active', field === 'destination');
  if (field === 'origin') {
    setStatus('Haz click en el mapa para elegir ORIGEN, o escribe la direccion.');
  } else {
    setStatus('Haz click en el mapa para elegir DESTINO, o escribe la direccion.');
  }
}

originInput.addEventListener('focus', () => setActiveField('origin'));
destinationInput.addEventListener('focus', () => setActiveField('destination'));

// --- Slider for ranking weights ---
function getWeights() {
  const vegWeight = parseInt(weightSlider.value) / 100;
  return { traffic: 1 - vegWeight, vegetation: vegWeight };
}

function updateWeightLabel() {
  const w = getWeights();
  weightLabel.textContent = `Trafico ${Math.round(w.traffic * 100)}% — Vegetacion ${Math.round(w.vegetation * 100)}%`;
}

weightSlider.addEventListener('input', () => {
  updateWeightLabel();
  if (lastRouteData.length > 0) {
    reRankAndDisplay();
  }
});

updateWeightLabel();

// --- Load API key from server and auto-init ---
async function init() {
  try {
    const res = await fetch('/api/config');
    const data = await res.json();
    if (data.apiKey) {
      apiKey = data.apiKey;
      loadGoogleMaps(apiKey);
    } else {
      setStatus('API key no configurada en .env', true);
    }
  } catch {
    setStatus('Error cargando configuracion del servidor', true);
  }
}

function loadGoogleMaps(key) {
  if (mapLoaded) return;
  setStatus('Cargando Google Maps...');
  const script = document.createElement('script');
  script.src = `https://maps.googleapis.com/maps/api/js?key=${key}&libraries=places&callback=initMap`;
  script.async = true;
  script.defer = true;
  script.onerror = () => setStatus('Error cargando Google Maps. Verifica tu API key.', true);
  document.head.appendChild(script);
}

init();

// --- Initialize map (called by Google Maps callback) ---
window.initMap = function () {
  mapLoaded = true;

  map = new google.maps.Map(document.getElementById('map'), {
    center: { lat: 4.711, lng: -74.0721 },
    zoom: 13,
    styles: [
      { featureType: 'poi', stylers: [{ visibility: 'simplified' }] }
    ]
  });

  directionsService = new google.maps.DirectionsService();
  geocoder = new google.maps.Geocoder();

  // Setup Places Autocomplete on both fields
  const originAutocomplete = new google.maps.places.Autocomplete(originInput, {
    types: ['geocode', 'establishment']
  });
  const destAutocomplete = new google.maps.places.Autocomplete(destinationInput, {
    types: ['geocode', 'establishment']
  });

  originAutocomplete.addListener('place_changed', () => {
    const place = originAutocomplete.getPlace();
    if (place.geometry) {
      originCoords = {
        lat: place.geometry.location.lat(),
        lng: place.geometry.location.lng()
      };
      setOriginMarker(originCoords);
      map.panTo(originCoords);
      setActiveField('destination');
      destinationInput.focus();
    }
  });

  destAutocomplete.addListener('place_changed', () => {
    const place = destAutocomplete.getPlace();
    if (place.geometry) {
      destCoords = {
        lat: place.geometry.location.lat(),
        lng: place.geometry.location.lng()
      };
      setDestMarker(destCoords);
      searchBtn.disabled = false;
    }
  });

  // Click on map -> set origin or destination based on active field
  map.addListener('click', (e) => {
    const latlng = e.latLng;
    const coords = { lat: latlng.lat(), lng: latlng.lng() };

    if (activeField === 'origin') {
      originCoords = coords;
      setOriginMarker(coords);
      geocoder.geocode({ location: latlng }, (results, status) => {
        if (status === 'OK' && results[0]) {
          originInput.value = results[0].formatted_address;
        } else {
          originInput.value = `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
        }
        // After setting origin, switch to destination
        setActiveField('destination');
      });
    } else {
      destCoords = coords;
      setDestMarker(coords);
      geocoder.geocode({ location: latlng }, (results, status) => {
        if (status === 'OK' && results[0]) {
          destinationInput.value = results[0].formatted_address;
        } else {
          destinationInput.value = `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
        }
        searchBtn.disabled = false;
      });
    }
  });

  // Automatically detect location on map load
  locateUser();
  setStatus('Mapa cargado. Haz click en el mapa para elegir destino.');
  searchBtn.disabled = false;
};

// --- Geolocation (runs automatically when map loads) ---
function locateUser() {
  if (!navigator.geolocation) {
    setStatus('Tu navegador no soporta geolocalizacion', true);
    return;
  }
  setStatus('Obteniendo tu ubicacion...');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude, longitude } = pos.coords;
      originCoords = { lat: latitude, lng: longitude };
      map.setCenter(originCoords);
      map.setZoom(15);
      setOriginMarker(originCoords);

      geocoder.geocode({ location: originCoords }, (results, status) => {
        if (status === 'OK' && results[0]) {
          originInput.value = results[0].formatted_address;
        } else {
          originInput.value = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
        }
        setStatus('Ubicacion detectada. Haz click en el mapa para elegir destino.');
      });
    },
    () => {
      originInput.value = '';
      originInput.placeholder = 'Escribe direccion o haz click en el mapa';
      setStatus('Ubicacion no disponible. Escribe una direccion de origen.', true);
    },
    { enableHighAccuracy: true }
  );
}

// --- Markers ---
function setOriginMarker(pos) {
  if (originMarker) originMarker.setMap(null);
  originMarker = new google.maps.Marker({
    position: pos,
    map: map,
    icon: {
      path: google.maps.SymbolPath.CIRCLE,
      scale: 10,
      fillColor: '#00d4aa',
      fillOpacity: 1,
      strokeColor: '#fff',
      strokeWeight: 3
    },
    title: 'Origen'
  });
}

function setDestMarker(pos) {
  if (destMarker) destMarker.setMap(null);
  destMarker = new google.maps.Marker({
    position: pos,
    map: map,
    icon: {
      path: google.maps.SymbolPath.CIRCLE,
      scale: 10,
      fillColor: '#ff6b6b',
      fillOpacity: 1,
      strokeColor: '#fff',
      strokeWeight: 3
    },
    title: 'Destino'
  });
}

function clearRoutes() {
  routeRenderers.forEach(r => r.setMap(null));
  routeRenderers = [];
  routesList.innerHTML = '';
}

// --- Generate waypoints for diverse routes ---
function generateWaypoints(origin, dest, count) {
  const midLat = (origin.lat + dest.lat) / 2;
  const midLng = (origin.lng + dest.lng) / 2;

  const dLat = dest.lat - origin.lat;
  const dLng = dest.lng - origin.lng;
  const dist = Math.sqrt(dLat * dLat + dLng * dLng);
  if (dist === 0) return [];

  const perpLat = -dLng / dist;
  const perpLng = dLat / dist;
  const maxOffset = dist * 0.4;

  const offsets = [0];
  for (let i = 1; i <= Math.floor(count / 2); i++) {
    const off = (i / Math.floor(count / 2)) * maxOffset;
    offsets.push(off);
    offsets.push(-off);
  }

  return offsets.slice(0, count).map(off => ({
    lat: midLat + perpLat * off,
    lng: midLng + perpLng * off
  }));
}

// --- Get walking route via Google Directions ---
function getWalkingRoute(origin, dest, waypoint) {
  return new Promise((resolve) => {
    const request = {
      origin: origin,
      destination: dest,
      travelMode: google.maps.TravelMode.WALKING,
      provideRouteAlternatives: !waypoint,
      avoidHighways: true
    };
    if (waypoint) {
      request.waypoints = [{ location: waypoint, stopover: false }];
    }
    directionsService.route(request, (result, status) => {
      resolve(status === 'OK' ? result : null);
    });
  });
}

// --- Check if a route uses highways or major roads (>4 lanes) ---
// Analyzes step instructions for highway/major road indicators
function routeUsesHighways(route) {
  let highwaySteps = 0;
  let totalSteps = 0;
  const highwayPatterns = /\b(autopista|highway|freeway|motorway|autovia|ruta\s+\d|interestatal|interstate)\b/i;
  const majorRoadPatterns = /\b(avenida principal|boulevard|blvd|av\.\s|avenida\s)/i;

  route.legs.forEach(leg => {
    leg.steps.forEach(step => {
      totalSteps++;
      const text = step.instructions || '';
      if (highwayPatterns.test(text) || majorRoadPatterns.test(text)) {
        highwaySteps++;
      }
    });
  });

  // Route is "highway-heavy" if more than 30% of steps mention highways/major roads
  return totalSteps > 0 ? (highwaySteps / totalSteps) > 0.3 : false;
}

// --- Filter routes: prefer non-highway, but allow if within 50% distance increase ---
function filterRoutes(routes) {
  if (routes.length === 0) return routes;

  const shortestDist = Math.min(...routes.map(r => r.distance));
  const maxAllowedDist = shortestDist * 1.5;

  // Separate into preferred (no highways) and fallback (with highways)
  const preferred = [];
  const fallback = [];

  routes.forEach(r => {
    if (r.distance > maxAllowedDist) return; // too long, skip entirely
    if (routeUsesHighways(r.route)) {
      fallback.push(r);
    } else {
      preferred.push(r);
    }
  });

  // If we have enough preferred routes, use those; otherwise mix in fallback
  if (preferred.length >= 5) return preferred;
  return [...preferred, ...fallback];
}

// --- Get driving traffic data for a route's path ---
function getDrivingTraffic(origin, dest, waypointsFromPath) {
  return new Promise((resolve) => {
    const request = {
      origin: origin,
      destination: dest,
      travelMode: google.maps.TravelMode.DRIVING,
      drivingOptions: {
        departureTime: new Date(),
        trafficModel: google.maps.TrafficModel.BEST_GUESS
      },
      avoidHighways: true
    };
    if (waypointsFromPath && waypointsFromPath.length > 0) {
      request.waypoints = waypointsFromPath.map(wp => ({
        location: wp,
        stopover: false
      }));
    }
    directionsService.route(request, (result, status) => {
      if (status === 'OK' && result.routes[0]) {
        const legs = result.routes[0].legs;
        let totalDuration = 0;
        let totalDurationTraffic = 0;
        legs.forEach(leg => {
          totalDuration += leg.duration.value;
          totalDurationTraffic += (leg.duration_in_traffic ? leg.duration_in_traffic.value : leg.duration.value);
        });
        const congestionRatio = totalDurationTraffic / totalDuration;
        resolve({ congestionRatio, totalDuration, totalDurationTraffic });
      } else {
        resolve({ congestionRatio: 1.0, error: status });
      }
    });
  });
}

// --- Sample points from a route's path ---
function samplePathPoints(route, count) {
  const path = route.overview_path;
  if (!path || path.length <= count) return path || [];
  const step = Math.floor(path.length / count);
  const points = [];
  for (let i = 0; i < path.length && points.length < count; i += step) {
    points.push(path[i]);
  }
  return points;
}

// --- Vegetation analysis via satellite imagery ---
function fetchSatelliteImage(lat, lng) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load satellite image'));
    img.src = `/api/satellite?lat=${lat}&lng=${lng}&zoom=18&size=200x200`;
  });
}

function countGreenPixels(img) {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  let greenCount = 0;
  const totalPixels = canvas.width * canvas.height;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (g > 60 && g > r * 1.15 && g > b * 1.1 && (g - r) > 10) {
      greenCount++;
    }
  }
  return { greenCount, totalPixels };
}

async function analyzeVegetation(route) {
  const points = samplePathPoints(route, 8);
  let totalGreen = 0;
  let totalPixels = 0;

  for (let i = 0; i < points.length; i += 4) {
    const batch = points.slice(i, i + 4);
    const results = await Promise.all(
      batch.map(p =>
        fetchSatelliteImage(p.lat(), p.lng())
          .then(img => countGreenPixels(img))
          .catch(() => ({ greenCount: 0, totalPixels: 40000 }))
      )
    );
    results.forEach(r => {
      totalGreen += r.greenCount;
      totalPixels += r.totalPixels;
    });
  }

  return { totalGreen, totalPixels, greenRatio: totalGreen / totalPixels };
}

// --- Route colors ---
const ROUTE_COLORS = ['#00d4aa', '#4ecdc4', '#45b7d1', '#96ceb4', '#ffeaa7'];

function getTrafficClass(ratio) {
  if (ratio < 1.2) return 'traffic-low';
  if (ratio < 1.5) return 'traffic-med';
  return 'traffic-high';
}

function getTrafficLabel(ratio) {
  if (ratio < 1.2) return 'Trafico bajo';
  if (ratio < 1.5) return 'Trafico moderado';
  return 'Trafico alto';
}

// --- Combined score ---
function computeCombinedScore(rd, weights) {
  const trafficScore = Math.min(1, 1 / rd.traffic.congestionRatio);
  const vegScore = rd.vegetation ? rd.vegetation.greenRatio : 0;
  return weights.traffic * trafficScore + weights.vegetation * vegScore;
}

// --- Re-rank and display when slider changes ---
function reRankAndDisplay() {
  const weights = getWeights();
  const sorted = [...lastRouteData].sort((a, b) =>
    computeCombinedScore(b, weights) - computeCombinedScore(a, weights)
  );
  const top5 = sorted.slice(0, 5);
  clearRoutes();
  displayRoutes(top5);
  setStatus(`${top5.length} mejores rutas (trafico ${Math.round(weights.traffic * 100)}% + vegetacion ${Math.round(weights.vegetation * 100)}%)`);
}

// --- Main search ---
searchBtn.addEventListener('click', async () => {
  if (!mapLoaded) {
    setStatus('Esperando a que cargue el mapa...', true);
    return;
  }

  // Resolve origin
  if (!originCoords) {
    const originText = originInput.value.trim();
    if (!originText) {
      setStatus('No hay ubicacion de origen', true);
      return;
    }
    try {
      const result = await geocodeAddress(originText);
      originCoords = { lat: result.lat(), lng: result.lng() };
      setOriginMarker(originCoords);
    } catch {
      setStatus('No se pudo encontrar el origen', true);
      return;
    }
  }

  // Resolve destination
  if (!destCoords) {
    const destText = destinationInput.value.trim();
    if (!destText) {
      setStatus('Haz click en el mapa o escribe un destino', true);
      return;
    }
    try {
      const result = await geocodeAddress(destText);
      destCoords = { lat: result.lat(), lng: result.lng() };
      setDestMarker(destCoords);
    } catch {
      setStatus('No se pudo encontrar el destino', true);
      return;
    }
  }

  clearRoutes();
  lastRouteData = [];
  searchBtn.disabled = true;

  try {
    setStatus('<span class="loading-spinner"></span> Calculando rutas caminando...');

    // 1. Get routes with alternatives
    const mainResult = await getWalkingRoute(originCoords, destCoords, null);

    // 2. Get routes via waypoints
    const waypoints = generateWaypoints(originCoords, destCoords, 10);
    const wpPromises = waypoints.map(wp => getWalkingRoute(originCoords, destCoords, wp));
    const wpResults = await Promise.all(wpPromises);

    // Collect all unique routes
    const allRoutes = [];
    const seenDurations = new Set();

    function addRoutes(result) {
      if (!result) return;
      result.routes.forEach((route, idx) => {
        let totalDist = 0, totalDur = 0;
        route.legs.forEach(leg => {
          totalDist += leg.distance.value;
          totalDur += leg.duration.value;
        });
        const roundDur = Math.round(totalDur / 30) * 30;
        let isDupe = false;
        for (const d of seenDurations) {
          if (Math.abs(d - roundDur) < 60) { isDupe = true; break; }
        }
        if (!isDupe) {
          allRoutes.push({ result, routeIndex: idx, route, distance: totalDist, duration: totalDur });
          seenDurations.add(roundDur);
        }
      });
    }

    addRoutes(mainResult);
    wpResults.forEach(r => addRoutes(r));

    if (allRoutes.length === 0) {
      setStatus('No se encontraron rutas caminando', true);
      searchBtn.disabled = false;
      return;
    }

    // 3. Filter: prefer routes avoiding highways/major roads (within 50% distance)
    const filtered = filterRoutes(allRoutes);
    setStatus(`<span class="loading-spinner"></span> ${filtered.length} rutas (evitando autopistas). Analizando trafico...`);

    // 4. Analyze traffic
    const routeData = [];
    for (let i = 0; i < filtered.length; i++) {
      const r = filtered[i];
      setStatus(`<span class="loading-spinner"></span> Analizando trafico: ruta ${i + 1} de ${filtered.length}...`);
      const sampledPoints = samplePathPoints(r.route, 5).slice(1, 4);
      const traffic = await getDrivingTraffic(originCoords, destCoords, sampledPoints);
      routeData.push({ ...r, traffic });
    }

    // 5. Analyze vegetation
    for (let i = 0; i < routeData.length; i++) {
      setStatus(`<span class="loading-spinner"></span> Analizando vegetacion: ruta ${i + 1} de ${routeData.length}...`);
      const veg = await analyzeVegetation(routeData[i].route);
      const distKm = routeData[i].distance / 1000;
      routeData[i].vegetation = {
        ...veg,
        greenPerKm: distKm > 0 ? Math.round(veg.totalGreen / distKm) : 0
      };
    }

    // 6. Store for re-ranking and display
    lastRouteData = routeData;
    reRankAndDisplay();

  } catch (err) {
    setStatus('Error: ' + err.message, true);
  }

  searchBtn.disabled = false;
});

// --- Geocode helper ---
function geocodeAddress(address) {
  return new Promise((resolve, reject) => {
    geocoder.geocode({ address }, (results, status) => {
      if (status === 'OK' && results[0]) {
        resolve(results[0].geometry.location);
      } else {
        reject(new Error('Geocoding failed: ' + status));
      }
    });
  });
}

// --- Display routes ---
function displayRoutes(routeData) {
  routesList.innerHTML = '';
  const weights = getWeights();

  routeData.forEach((rd, idx) => {
    const color = ROUTE_COLORS[idx % ROUTE_COLORS.length];
    const distKm = (rd.distance / 1000).toFixed(1);
    const durMin = Math.round(rd.duration / 60);
    const ratio = rd.traffic.congestionRatio;
    const trafficLabel = getTrafficLabel(ratio);
    const barPct = Math.max(10, Math.round((1 / ratio) * 100));

    // Vegetation data
    const veg = rd.vegetation || {};
    const greenPerKm = veg.greenPerKm || 0;
    const greenPct = veg.greenRatio ? Math.round(veg.greenRatio * 100) : 0;

    // Combined score for display
    const score = computeCombinedScore(rd, weights);
    const scorePct = Math.round(score * 100);

    // Draw route on map (only show first one initially)
    const renderer = new google.maps.DirectionsRenderer({
      map: idx === 0 ? map : null,
      directions: rd.result,
      routeIndex: rd.routeIndex,
      polylineOptions: {
        strokeColor: color,
        strokeWeight: 6,
        strokeOpacity: 0.85
      },
      suppressMarkers: true,
      suppressInfoWindows: true
    });
    routeRenderers.push(renderer);

    // Route card
    const card = document.createElement('div');
    card.className = 'route-card' + (idx === 0 ? ' active' : '');
    card.style.borderLeftColor = color;
    card.innerHTML = `
      <div class="card-header">
        <span class="rank">#${idx + 1}</span>
        <span class="route-name">${idx === 0 ? 'Ruta mas agradable' : 'Ruta ' + (idx + 1)}</span>
        <span class="combined-score">${scorePct}pts</span>
      </div>
      <div class="route-details">
        <span>${distKm} km</span>
        <span>${durMin} min</span>
        <span>${trafficLabel}</span>
      </div>
      <div class="route-details veg-row">
        <span class="veg-score">${greenPerKm.toLocaleString()} px verdes/km</span>
        <span class="veg-pct">${greenPct}% vegetacion</span>
      </div>
      <div class="bars-row">
        <div class="bar-group">
          <div class="bar-label">Trafico</div>
          <div class="traffic-bar"><div class="traffic-fill ${getTrafficClass(ratio)}" style="width:${barPct}%"></div></div>
        </div>
        <div class="bar-group">
          <div class="bar-label">Verde</div>
          <div class="traffic-bar veg-bar-bg"><div class="veg-fill" style="width:${greenPct}%"></div></div>
        </div>
      </div>
    `;

    card.addEventListener('click', () => {
      document.querySelectorAll('.route-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');

      routeRenderers.forEach((r, ri) => {
        r.setMap(ri === idx ? map : null);
      });

      const bounds = new google.maps.LatLngBounds();
      rd.route.overview_path.forEach(p => bounds.extend(p));
      map.fitBounds(bounds, { top: 40, bottom: 40, left: 40, right: 40 });
    });

    routesList.appendChild(card);
  });

  // Fit map to first (best) route
  if (routeData.length > 0) {
    const bounds = new google.maps.LatLngBounds();
    routeData[0].route.overview_path.forEach(p => bounds.extend(p));
    map.fitBounds(bounds, { top: 40, bottom: 40, left: 40, right: 40 });
  }
}

function setStatus(msg, isError) {
  statusEl.innerHTML = msg;
  statusEl.className = 'status' + (isError ? ' error' : '');
}

// Handle Enter key on either input
function handleEnterKey(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    // Dismiss autocomplete dropdown and trigger search
    setTimeout(() => searchBtn.click(), 200);
  }
}
originInput.addEventListener('keydown', handleEnterKey);
destinationInput.addEventListener('keydown', handleEnterKey);
