import { createCanvas, loadImage } from 'canvas';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const texDir = path.join(__dirname, 'public', 'textures');

// Scene 1: 堂食 (1 tile per face, 1024x1024)
const scene1Faces = {
  px: path.join(texDir, 'l1_r_1_1.jpg'), // right
  nx: path.join(texDir, 'l1_l_1_1.jpg'), // left
  py: path.join(texDir, 'l1_u_1_1.jpg'), // up
  ny: path.join(texDir, 'l1_d_1_1.jpg'), // down
  pz: path.join(texDir, 'l1_f_1_1.jpg'), // front
  nz: path.join(texDir, 'l1_b_1_1.jpg'), // back
};

// Scene 2: 后厨 (2x2 tiles per face, each 1024x1024 → 2048x2048)
const scene2Tiles = {
  px: [ // right
    [path.join(texDir, 'l2_r_1_1.jpg'), path.join(texDir, 'l2_r_1_2.jpg')],
    [path.join(texDir, 'l2_r_2_1.jpg'), path.join(texDir, 'l2_r_2_2.jpg')],
  ],
  nx: [ // left
    [path.join(texDir, 'l2_l_1_1.jpg'), path.join(texDir, 'l2_l_1_2.jpg')],
    [path.join(texDir, 'l2_l_2_1.jpg'), path.join(texDir, 'l2_l_2_2.jpg')],
  ],
  py: [ // up
    [path.join(texDir, 'l2_u_1_1.jpg'), path.join(texDir, 'l2_u_1_2.jpg')],
    [path.join(texDir, 'l2_u_2_1.jpg'), path.join(texDir, 'l2_u_2_2.jpg')],
  ],
  ny: [ // down
    [path.join(texDir, 'l2_d_1_1.jpg'), path.join(texDir, 'l2_d_1_2.jpg')],
    [path.join(texDir, 'l2_d_2_1.jpg'), path.join(texDir, 'l2_d_2_2.jpg')],
  ],
  pz: [ // front
    [path.join(texDir, 'l2_f_1_1.jpg'), path.join(texDir, 'l2_f_1_2.jpg')],
    [path.join(texDir, 'l2_f_2_1.jpg'), path.join(texDir, 'l2_f_2_2.jpg')],
  ],
  nz: [ // back
    [path.join(texDir, 'l2_b_1_1.jpg'), path.join(texDir, 'l2_b_1_2.jpg')],
    [path.join(texDir, 'l2_b_2_1.jpg'), path.join(texDir, 'l2_b_2_2.jpg')],
  ],
};

async function stitchTiles(tileGrid) {
  const rows = tileGrid.length;
  const cols = tileGrid[0].length;
  const firstTile = await loadImage(tileGrid[0][0]);
  const tileSize = firstTile.width;

  const canvas = createCanvas(cols * tileSize, rows * tileSize);
  const ctx = canvas.getContext('2d');

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const img = await loadImage(tileGrid[r][c]);
      ctx.drawImage(img, c * tileSize, r * tileSize);
    }
  }
  return canvas;
}

function cubeFaceToEquirectangular(faceImages, outputWidth, outputHeight) {
  const canvas = createCanvas(outputWidth, outputHeight);
  const ctx = canvas.getContext('2d');
  const faceSize = faceImages.px.width;

  const faces = {};
  for (const [key, img] of Object.entries(faceImages)) {
    const fc = createCanvas(faceSize, faceSize);
    const fctx = fc.getContext('2d');
    fctx.drawImage(img, 0, 0, faceSize, faceSize);
    faces[key] = fctx.getImageData(0, 0, faceSize, faceSize);
  }

  const output = ctx.createImageData(outputWidth, outputHeight);

  for (let y = 0; y < outputHeight; y++) {
    for (let x = 0; x < outputWidth; x++) {
      const lon = (x / outputWidth) * 2 * Math.PI;
      const lat = (y / outputHeight) * Math.PI;

      const dx = Math.cos(lat) * Math.sin(lon);
      const dy = -Math.cos(lat) * Math.cos(lon);
      const dz = Math.sin(lat);

      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      const absZ = Math.abs(dz);

      let faceData, u, v;

      if (absY >= absX && absY >= absZ) {
        if (dy > 0) {
          faceData = faces.nz;
          u = (-dx / absY + 1) / 2;
          v = (-dz / absY + 1) / 2;
        } else {
          faceData = faces.pz;
          u = (dx / absY + 1) / 2;
          v = (-dz / absY + 1) / 2;
        }
      } else if (absX >= absY && absX >= absZ) {
        if (dx > 0) {
          faceData = faces.px;
          u = (dy / absX + 1) / 2;
          v = (-dz / absX + 1) / 2;
        } else {
          faceData = faces.nx;
          u = (-dy / absX + 1) / 2;
          v = (-dz / absX + 1) / 2;
        }
      } else {
        if (dz > 0) {
          faceData = faces.py;
          u = (dx / absZ + 1) / 2;
          v = (dy / absZ + 1) / 2;
        } else {
          faceData = faces.ny;
          u = (dx / absZ + 1) / 2;
          v = (-dy / absZ + 1) / 2;
        }
      }

      const fx = Math.min(Math.floor(u * faceSize), faceSize - 1);
      const fy = Math.min(Math.floor(v * faceSize), faceSize - 1);
      const srcIdx = (fy * faceSize + fx) * 4;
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

async function main() {
  // Scene 1: 堂食 — single tile per face
  console.log('Processing Scene 1 (堂食)...');
  const s1faces = {};
  for (const [key, filePath] of Object.entries(scene1Faces)) {
    s1faces[key] = await loadImage(filePath);
  }
  const s1pano = cubeFaceToEquirectangular(s1faces, 2048, 1024);
  const s1out = path.join(texDir, 'pano-dining.jpg');
  const s1stream = s1pano.createJPEGStream({ quality: 0.92 });
  const s1file = fs.createWriteStream(s1out);
  s1stream.pipe(s1file);
  await new Promise(r => s1file.on('finish', r));
  console.log(`  Saved: ${s1out}`);

  // Scene 2: 后厨 — 2x2 tiles per face
  console.log('Processing Scene 2 (后厨)...');
  const s2faces = {};
  for (const [key, tileGrid] of Object.entries(scene2Tiles)) {
    s2faces[key] = await stitchTiles(tileGrid);
  }
  const s2pano = cubeFaceToEquirectangular(s2faces, 4096, 2048);
  const s2out = path.join(texDir, 'pano-kitchen.jpg');
  const s2stream = s2pano.createJPEGStream({ quality: 0.92 });
  const s2file = fs.createWriteStream(s2out);
  s2stream.pipe(s2file);
  await new Promise(r => s2file.on('finish', r));
  console.log(`  Saved: ${s2out}`);

  console.log('Done!');
}

main().catch(console.error);
