// Generates sample equirectangular panorama images for demo purposes.
// Run: node generate-demo.js
import { createCanvas } from 'canvas';
import fs from 'fs';

const W = 4096;
const H = 2048;

function generatePanorama(filename, palette) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, H * 0.5);
  skyGrad.addColorStop(0, palette.skyTop);
  skyGrad.addColorStop(1, palette.skyBottom);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H * 0.5);

  // Floor gradient
  const floorGrad = ctx.createLinearGradient(0, H * 0.5, 0, H);
  floorGrad.addColorStop(0, palette.floorTop);
  floorGrad.addColorStop(1, palette.floorBottom);
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, H * 0.5, W, H * 0.5);

  // Horizon line
  ctx.strokeStyle = palette.horizon;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, H * 0.5);
  ctx.lineTo(W, H * 0.5);
  ctx.stroke();

  // Grid lines (simulate room walls/floor tiles)
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.3;

  // Vertical lines
  for (let i = 0; i < 24; i++) {
    const x = (W / 24) * i;
    ctx.beginPath();
    ctx.moveTo(x, H * 0.25);
    ctx.lineTo(x, H * 0.75);
    ctx.stroke();
  }

  // Horizontal lines
  for (let i = 0; i < 8; i++) {
    const y = H * 0.25 + ((H * 0.5) / 8) * i;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Scene label
  ctx.fillStyle = palette.label;
  ctx.font = 'bold 72px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(palette.title, W / 2, H / 2);

  // Decorative circles
  for (let i = 0; i < palette.circles; i++) {
    const cx = Math.random() * W;
    const cy = H * 0.15 + Math.random() * H * 0.2;
    const r = 20 + Math.random() * 40;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = palette.circleFill;
    ctx.globalAlpha = 0.15;
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const buffer = canvas.toBuffer('image/jpeg', { quality: 0.85 });
  fs.writeFileSync(filename, buffer);
  console.log(`Generated: ${filename} (${(buffer.length / 1024).toFixed(0)}KB)`);
}

generatePanorama('public/textures/scene-living.jpg', {
  skyTop: '#1a1a2e',
  skyBottom: '#16213e',
  floorTop: '#2a2a3a',
  floorBottom: '#1a1a28',
  horizon: '#e94560',
  grid: '#ffffff',
  label: '#e94560',
  circleFill: '#e94560',
  title: 'Living Room',
  circles: 8,
});

generatePanorama('public/textures/scene-bedroom.jpg', {
  skyTop: '#0f3460',
  skyBottom: '#16213e',
  floorTop: '#1a1a28',
  floorBottom: '#0a0a14',
  horizon: '#00b4d8',
  grid: '#ffffff',
  label: '#00b4d8',
  circleFill: '#00b4d8',
  title: 'Bedroom',
  circles: 6,
});

generatePanorama('public/textures/scene-kitchen.jpg', {
  skyTop: '#2d3436',
  skyBottom: '#3d4446',
  floorTop: '#2a2a2a',
  floorBottom: '#1a1a1a',
  horizon: '#f39c12',
  grid: '#ffffff',
  label: '#f39c12',
  circleFill: '#f39c12',
  title: 'Kitchen',
  circles: 10,
});
