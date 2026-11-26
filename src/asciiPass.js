import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// From empty to dense: brighter cells get denser characters.
const GLYPHS = ' .:-=+*#%@';
const GLYPH_PX = 48;

/** Draw every glyph side by side on one canvas, used as a texture atlas by the shader. */
function createGlyphAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = GLYPH_PX * GLYPHS.length;
  canvas.height = GLYPH_PX;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'black';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'white';
  ctx.font = `bold ${GLYPH_PX * 0.85}px ui-monospace, Consolas, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  [...GLYPHS].forEach((glyph, i) => ctx.fillText(glyph, GLYPH_PX * (i + 0.5), GLYPH_PX * 0.55));

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/**
 * ASCII filter: splits the screen into square cells, measures the brightness
 * of the rendered image at each cell, and draws a character whose density
 * matches it, tinted with the colour underneath (so palettes carry over).
 */
export function createAsciiPass() {
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      tGlyphs: { value: createGlyphAtlas() },
      glyphCount: { value: GLYPHS.length },
      resolution: { value: new THREE.Vector2(1, 1) },
      cellSize: { value: 10 },
      background: { value: new THREE.Color(0x000000) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform sampler2D tGlyphs;
      uniform float glyphCount;
      uniform vec2 resolution;
      uniform float cellSize;
      uniform vec3 background;
      varying vec2 vUv;

      float luma(vec3 c) {
        return dot(c, vec3(0.299, 0.587, 0.114));
      }

      void main() {
        vec2 cells = resolution / cellSize;
        vec2 cell = floor(vUv * cells);

        // Sample a 3x3 grid inside the cell and keep the brightest sample:
        // one sample per cell would miss thin lines and single particles.
        vec3 brightest = vec3(0.0);
        float peakLuma = 0.0;
        for (int i = 0; i < 3; i++) {
          for (int j = 0; j < 3; j++) {
            vec2 offset = (vec2(float(i), float(j)) + 0.5) / 3.0;
            vec3 c = texture2D(tDiffuse, (cell + offset) / cells).rgb;
            float l = luma(c);
            if (l > peakLuma) {
              peakLuma = l;
              brightest = c;
            }
          }
        }

        // The scenes are mostly dark: lift the brightness curve, then subtract
        // a floor so the coloured background stays empty instead of turning into dots.
        float brightness = clamp((pow(peakLuma, 0.6) - 0.14) * 1.7, 0.0, 0.999);
        float glyph = floor(brightness * glyphCount);

        vec2 inCell = fract(vUv * cells);
        float ink = texture2D(tGlyphs, vec2((glyph + inCell.x) / glyphCount, inCell.y)).r;

        // Keep the hue of what is underneath, at full strength, so characters stay vivid.
        float peak = max(max(brightest.r, brightest.g), brightest.b);
        vec3 tint = brightest / max(peak, 0.0001);
        vec3 inkColor = tint * (0.5 + brightness);

        gl_FragColor = vec4(mix(background, inkColor, ink), 1.0);
      }
    `,
  });
  // ShaderPass clones its uniforms (including the atlas texture); make sure
  // the clone is uploaded to the GPU.
  pass.uniforms.tGlyphs.value.needsUpdate = true;

  return {
    pass,
    setCellSize(size) {
      pass.uniforms.cellSize.value = size;
    },
    setResolution(width, height) {
      pass.uniforms.resolution.value.set(width, height);
    },
    setBackground(color) {
      pass.uniforms.background.value.set(color);
    },
  };
}
