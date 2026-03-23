require('dotenv').config();
const express = require('express');
const fetch = require('node-fetch');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.GOOGLE_MAPS_API_KEY;

app.use(express.static(path.join(__dirname, 'public')));

// Serve the API key to the frontend
app.get('/api/config', (req, res) => {
  if (!API_KEY) {
    return res.status(500).json({ error: 'GOOGLE_MAPS_API_KEY not set in .env' });
  }
  res.json({ apiKey: API_KEY });
});

// Proxy satellite images from Google Static Maps to avoid CORS/tainted canvas
app.get('/api/satellite', async (req, res) => {
  const { lat, lng, zoom, size } = req.query;
  if (!lat || !lng) {
    return res.status(400).json({ error: 'Missing lat or lng' });
  }
  const z = zoom || 18;
  const s = size || '200x200';
  const url = `https://maps.googleapis.com/maps/api/staticmap?center=${lat},${lng}&zoom=${z}&size=${s}&maptype=satellite&key=${API_KEY}`;

  try {
    const response = await fetch(url);
    if (!response.ok) {
      return res.status(response.status).send('Google API error');
    }
    res.set('Content-Type', response.headers.get('content-type'));
    res.set('Cache-Control', 'public, max-age=86400');
    const buffer = await response.buffer();
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Rutero running at http://localhost:${PORT}`);
});
