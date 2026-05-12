import { createCanvas, loadImage } from 'canvas';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const texDir = path.join(__dirname, 'public', 'textures');

const FACE_NAMES = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];

const scene1Faces = {
  px: path.join(texDir, 'l1_r_1_1.jpg'),
  nx: path.join(texDir, 'l1_l_1_1.jpg'),
  py: path.join(texDir, 'l1_u_1_1.jpg'),
  ny: path.join(texDir, 'l1_d_1_1.jpg'),
  pz: path.join(texDir, 'l1_f_1_1.jpg'),
  nz: path.join(texDir, 'l1_b_1_1.jpg'),
};

const scene2Tiles = {
  px: [
    [path.join(texDir, 'l2_r_1_1.jpg'), path.join(texDir, 'l2_r_1_2.jpg')],
    [path.join(texDir, 'l2_r_2_1.jpg'), path.join(texDir, 'l2_r_2_2.jpg')],
  ],
  nx: [
    [path.join(texDir, 'l2_l_1_1.jpg'), path.join(texDir, 'l2_l_1_2.jpg')],
    [path.join(texDir, 'l2_l_2_1.jpg'), path.join(texDir, 'l2_l_2_2.jpg')],
  ],
  py: [
    [path.join(texDir, 'l2_u_1_1.jpg'), path.join(texDir, 'l2_u_1_2.jpg')],
    [path.join(texDir, 'l2_u_2_1.jpg'), path.join(texDir, 'l2_u_2_2.jpg')],
  ],
  ny: [
    [path.join(texDir, 'l2_d_1_1.jpg'), path.join(texDir, 'l2_d_1_2.jpg')],
    [path.join(texDir, 'l2_d_2_1.jpg'), path.join(texDir, 'l2_d_2_2.jpg')],
  ],
  pz: [
    [path.join(texDir, 'l2_f_1_1.jpg'), path.join(texDir, 'l2_f_1_2.jpg')],
    [path.join(texDir, 'l2_f_2_1.jpg'), path.join(texDir, 'l2_f_2_2.jpg')],
  ],
  nz: [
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

function saveCanvasAsJPEG(canvas, filePath, quality = 0.95) {
  return new Promise((resolve, reject) => {
    const stream = canvas.createJPEGStream({ quality });
    const file = fs.createWriteStream(filePath);
    stream.pipe(file);
    file.on('finish', resolve);
    file.on('error', reject);
  });
}

async function main() {
  const cubeDir1 = path.join(texDir, 'cube-dining');
  const cubeDir2 = path.join(texDir, 'cube-kitchen');
  fs.mkdirSync(cubeDir1, { recursive: true });
  fs.mkdirSync(cubeDir2, { recursive: true });

  console.log('Generating cube faces for Scene 1 (堂食)...');
  for (const face of FACE_NAMES) {
    const img = await loadImage(scene1Faces[face]);
    const canvas = createCanvas(img.width, img.height);
    canvas.getContext('2d').drawImage(img, 0, 0);
    const outPath = path.join(cubeDir1, `${face}.jpg`);
    await saveCanvasAsJPEG(canvas, outPath);
    console.log(`  ${face}: ${img.width}x${img.height} -> ${outPath}`);
  }

  console.log('Generating cube faces for Scene 2 (后厨)...');
  for (const face of FACE_NAMES) {
    const stitched = await stitchTiles(scene2Tiles[face]);
    const outPath = path.join(cubeDir2, `${face}.jpg`);
    await saveCanvasAsJPEG(stitched, outPath);
    console.log(`  ${face}: ${stitched.width}x${stitched.height} -> ${outPath}`);
  }

  // Also generate thumbnails from front face
  for (const [name, dir] of [['dining', cubeDir1], ['kitchen', cubeDir2]]) {
    const frontFace = await loadImage(path.join(dir, 'pz.jpg'));
    const thumbSize = 192;
    const canvas = createCanvas(thumbSize, thumbSize);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(frontFace, 0, 0, thumbSize, thumbSize);
    const thumbPath = path.join(texDir, `thumb-${name}.jpg`);
    await saveCanvasAsJPEG(canvas, thumbPath, 0.85);
    console.log(`  Thumbnail: ${thumbPath}`);
  }

  console.log('Done! Cube faces ready for CubeTextureLoader.');
}

main().catch(console.error);
