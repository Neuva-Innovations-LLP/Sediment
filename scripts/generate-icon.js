// Renders the Sediment app icon: an ember dot (the idea) resting above
// waved layers of sediment, the top layer edged with one ember line.
// Usage: node scripts/generate-icon.js assets
const path = require('path');
const { PNG } = require(require.resolve('pngjs', { paths: [process.cwd()] }));

const outDir = process.argv[2];
const BG = [7, 19, 26];
const EMBER = [255, 106, 43];
const BANDS = [
  [232, 196, 138],
  [184, 134, 90],
  [116, 82, 62],
  [58, 46, 44],
];
const BASES = [0.585, 0.675, 0.765, 0.86];
const GAP = 0.011;
const LINE = 0.016;
const DOT = { u: 0.5, v: 0.375, r: 0.088 };

function boundary(i, u) {
  return BASES[i] + 0.026 * Math.sin(2 * Math.PI * 1.05 * u + 0.6 + i * 0.85) + 0.011 * Math.sin(2 * Math.PI * 2.2 * u + i * 1.9);
}

// Colour at a design point; returns [r,g,b,a] or null for empty.
function sample(u, v, mono) {
  const dd = Math.hypot(u - DOT.u, v - DOT.v);
  if (dd <= DOT.r) return mono ? [255, 255, 255, 255] : [...EMBER, 255];
  const top = boundary(0, u);
  if (v >= top - LINE && v < top) return mono ? [255, 255, 255, 255] : [...EMBER, 255];
  if (v >= top && v < top + GAP) return null;
  for (let i = 0; i < BANDS.length; i++) {
    const a = boundary(i, u);
    const b = i + 1 < BANDS.length ? boundary(i + 1, u) : Infinity;
    if (v >= a + (i === 0 ? GAP : 0) && v < b - GAP) return mono ? [255, 255, 255, 255] : [...BANDS[i], 255];
  }
  return null;
}

// Soft glow around the dot (only on the coloured icons).
function glow(u, v) {
  const dd = Math.hypot(u - DOT.u, v - DOT.v);
  const t = (dd - DOT.r) / (DOT.r * 1.9);
  if (t <= 0 || t >= 1) return 0;
  return 0.32 * (1 - t) * (1 - t);
}

/**
 * size: pixels. frame: [offset, scale] mapping pixel fraction → design units.
 * background: true paints BG, false leaves it transparent.
 */
function render(size, { frame = [0, 1], background = true, mono = false, glowOn = true }) {
  const png = new PNG({ width: size, height: size });
  const ss = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const fx = (x + (sx + 0.5) / ss) / size;
          const fy = (y + (sy + 0.5) / ss) / size;
          const u = (fx - frame[0]) / frame[1];
          const v = (fy - frame[0]) / frame[1];
          let c = sample(u, v, mono);
          if (!c) {
            if (background) {
              const k = glowOn ? glow(u, v) : 0;
              c = [BG[0] + (EMBER[0] - BG[0]) * k, BG[1] + (EMBER[1] - BG[1]) * k, BG[2] + (EMBER[2] - BG[2]) * k, 255];
            } else if (glowOn && !mono) {
              const k = glow(u, v);
              c = [...EMBER, 255 * k];
            } else c = [0, 0, 0, 0];
          }
          // premultiplied accumulate
          r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3];
        }
      }
      const i = (y * size + x) * 4;
      png.data[i + 3] = Math.round(a / (ss * ss));
      png.data[i] = a ? Math.round(r / a) : 0;
      png.data[i + 1] = a ? Math.round(g / a) : 0;
      png.data[i + 2] = a ? Math.round(b / a) : 0;
    }
  }
  return png;
}

function save(png, name, colorType = 6) {
  const fs = require('fs');
  fs.writeFileSync(path.join(outDir, name), PNG.sync.write(png, { colorType }));
  console.log('wrote', name);
}

// Full-bleed icon (iOS masks the corners itself). Slight inset so the dot isn't crowded.
save(render(1024, { frame: [0, 1] }), 'icon.png', 2);
save(render(48, { frame: [0, 1] }), 'favicon.png', 2);
// Android adaptive: the visible area is the centre 72/108 of the layer; keep the dot well inside it.
const ADAPTIVE = [1 / 6 - 0.02, 2 / 3 + 0.04];
save(render(512, { frame: ADAPTIVE, background: false }), 'android-icon-foreground.png');
const bg = new PNG({ width: 512, height: 512 });
for (let i = 0; i < bg.data.length; i += 4) { bg.data[i] = BG[0]; bg.data[i + 1] = BG[1]; bg.data[i + 2] = BG[2]; bg.data[i + 3] = 255; }
save(bg, 'android-icon-background.png', 2);
save(render(432, { frame: ADAPTIVE, background: false, mono: true, glowOn: false }), 'android-icon-monochrome.png');
save(render(1024, { frame: [0.15, 0.7], background: false }), 'splash-icon.png');
