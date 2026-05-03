import { createCanvas, loadImage } from 'canvas';
import fs from 'fs';
import path from 'path';
import https from 'https';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Download image to buffer
function fetchBuffer(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    }).on('error', reject);
  });
}

// Convert 6-face cube strip (256x1536) to equirectangular panorama
function cubeStripToEquirectangular(cubeImg, outputWidth, outputHeight) {
  const faceSize = cubeImg.width; // 256
  const canvas = createCanvas(outputWidth, outputHeight);
  const ctx = canvas.getContext('2d');

  // Face order in strip: front, right, back, left, top, bottom
  const faces = [];
  for (let i = 0; i < 6; i++) {
    const faceCanvas = createCanvas(faceSize, faceSize);
    const faceCtx = faceCanvas.getContext('2d');
    faceCtx.drawImage(cubeImg, 0, i * faceSize, faceSize, faceSize, 0, 0, faceSize, faceSize);
    faces.push(faceCtx.getImageData(0, 0, faceSize, faceSize));
  }

  const output = ctx.createImageData(outputWidth, outputHeight);

  for (let y = 0; y < outputHeight; y++) {
    for (let x = 0; x < outputWidth; x++) {
      // Equirectangular to spherical
      const lon = (x / outputWidth) * 2 * Math.PI - Math.PI;
      const lat = (y / outputHeight) * Math.PI - Math.PI / 2;

      // Spherical to 3D
      const dx = Math.cos(lat) * Math.sin(lon);
      const dy = Math.sin(lat);
      const dz = Math.cos(lat) * Math.cos(lon);

      // Determine which face and get pixel
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      const absZ = Math.abs(dz);

      let faceIdx, u, v;

      if (absX >= absY && absX >= absZ) {
        if (dx > 0) {
          faceIdx = 1; // right
          u = (-dz / absX + 1) / 2;
          v = (-dy / absX + 1) / 2;
        } else {
          faceIdx = 3; // left
          u = (dz / absX + 1) / 2;
          v = (-dy / absX + 1) / 2;
        }
      } else if (absY >= absX && absY >= absZ) {
        if (dy > 0) {
          faceIdx = 4; // top
          u = (dx / absY + 1) / 2;
          v = (dz / absY + 1) / 2;
        } else {
          faceIdx = 5; // bottom
          u = (dx / absY + 1) / 2;
          v = (-dz / absY + 1) / 2;
        }
      } else {
        if (dz > 0) {
          faceIdx = 0; // front
          u = (dx / absZ + 1) / 2;
          v = (-dy / absZ + 1) / 2;
        } else {
          faceIdx = 2; // back
          u = (-dx / absZ + 1) / 2;
          v = (-dy / absZ + 1) / 2;
        }
      }

      const faceX = Math.min(Math.floor(u * faceSize), faceSize - 1);
      const faceY = Math.min(Math.floor(v * faceSize), faceSize - 1);
      const faceData = faces[faceIdx];
      const srcIdx = (faceY * faceSize + faceX) * 4;
      const dstIdx = (y * outputWidth + x) * 4;

      output.data[dstIdx] = faceData.data[srcIdx];
      output.data[dstIdx + 1] = faceData.data[srcIdx + 1];
      output.data[dstIdx + 2] = faceData.data[srcIdx + 2];
      output.data[dstIdx + 3] = 255;
    }
  }

  ctx.putImageData(output, 0, 0);
  return canvas;
}

const scenes = [
  {
    name: 'scene-dining',
    cubeStripUrl: 'https://vrpic.justeasy.cn/pano/20201009/32-105827_5f7fd1d3394c4.tiles/preview.jpg',
  },
  {
    name: 'scene-kitchen-real',
    cubeStripUrl: 'https://vrpic.justeasy.cn/pano/20201009/32-110131_5f7fd28b8cefe.tiles/preview.jpg',
  },
];

async function main() {
  const outDir = path.join(__dirname, 'public', 'textures');

  for (const scene of scenes) {
    console.log(`Processing ${scene.name}...`);
    const buf = await fetchBuffer(scene.cubeStripUrl);
    const cubeImg = await loadImage(buf);

    console.log(`  Cube strip: ${cubeImg.width}x${cubeImg.height}`);
    const equirect = cubeStripToEquirectangular(cubeImg, 1024, 512);

    const outPath = path.join(outDir, `${scene.name}.jpg`);
    const out = fs.createWriteStream(outPath);
    const stream = equirect.createJPEGStream({ quality: 0.9 });
    stream.pipe(out);

    await new Promise((resolve, reject) => {
      out.on('finish', resolve);
      out.on('error', reject);
    });

    console.log(`  Saved: ${outPath}`);
  }

  console.log('Done!');
}

main().catch(console.error);
