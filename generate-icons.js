const sharp = require('sharp');
const path = require('path');

function createSVG(size) {
  const r = size * 0.15;
  const sw = Math.max(size * 0.04, 2);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${r}" fill="#1a1a2e"/>
  <circle cx="${size*0.5}" cy="${size*0.38}" r="${size*0.16}" fill="none" stroke="#00d4aa" stroke-width="${sw}"/>
  <line x1="${size*0.5}" y1="${size*0.54}" x2="${size*0.5}" y2="${size*0.78}" stroke="#00d4aa" stroke-width="${sw}" stroke-linecap="round"/>
  <polygon points="${size*0.43},${size*0.74} ${size*0.5},${size*0.85} ${size*0.57},${size*0.74}" fill="#00d4aa"/>
  <text x="${size*0.5}" y="${size*0.44}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="bold" font-size="${size*0.2}" fill="#00d4aa">R</text>
</svg>`);
}

async function generate() {
  const dir = path.join(__dirname, 'public', 'icons');
  await sharp(createSVG(192)).png().toFile(path.join(dir, 'icon-192.png'));
  await sharp(createSVG(512)).png().toFile(path.join(dir, 'icon-512.png'));
  console.log('Icons generated successfully');
}

generate().catch(console.error);
