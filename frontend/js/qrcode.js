/* Minimal, accurate, zero-dependency ISO/IEC 18004 QR Code SVG generator (Byte mode, ECC Level L, Versions 1-4).
 * Handles URLs up to 78 ASCII/UTF-8 bytes (more than enough for http://192.168.50.1 and http://play.vandana.local).
 */
(function (global) {
  'use strict';

  // GF(256) with primitive polynomial 0x11D
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function polyMul(p, q) {
    const r = new Uint8Array(p.length + q.length - 1);
    for (let i = 0; i < p.length; i++) {
      for (let j = 0; j < q.length; j++) {
        r[i + j] ^= gfMul(p[i], q[j]);
      }
    }
    return r;
  }

  function rsGenerator(degree) {
    let g = new Uint8Array([1]);
    for (let i = 0; i < degree; i++) {
      g = polyMul(g, new Uint8Array([1, EXP[i]]));
    }
    return g;
  }

  function rsEncode(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const res = new Uint8Array(data.length + ecLen);
    res.set(data);
    for (let i = 0; i < data.length; i++) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // Version specs for ECC-L (single block for V1-V4)
  const VERSIONS = [
    null,
    { size: 21, totalData: 19, ecLen: 7, maxBytes: 17, align: [] },
    { size: 25, totalData: 34, ecLen: 10, maxBytes: 32, align: [6, 18] },
    { size: 29, totalData: 55, ecLen: 15, maxBytes: 53, align: [6, 22] },
    { size: 33, totalData: 80, ecLen: 20, maxBytes: 78, align: [6, 26] },
  ];

  // Format info bits for ECC-L (01) and masks 0..7 (pre-XORed with 0x5412 per ISO spec)
  const FORMAT_BITS_L = [
    0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976,
  ];

  function encodeData(text) {
    const bytes = new TextEncoder().encode(text);
    let version = 0;
    for (let v = 1; v < VERSIONS.length; v++) {
      if (bytes.length <= VERSIONS[v].maxBytes) { version = v; break; }
    }
    if (!version) throw new Error('QR payload too long');
    const spec = VERSIONS[version];

    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };

    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);

    const maxDataBits = spec.totalData * 8;
    const terminator = Math.min(4, maxDataBits - bits.length);
    pushBits(0, terminator);
    while (bits.length % 8 !== 0) bits.push(0);

    const data = new Uint8Array(spec.totalData);
    const dataBytes = bits.length / 8;
    for (let i = 0; i < dataBytes; i++) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i * 8 + j];
      data[i] = byte;
    }
    const pads = [0xec, 0x11];
    for (let i = dataBytes, p = 0; i < spec.totalData; i++, p ^= 1) {
      data[i] = pads[p];
    }

    const ec = rsEncode(data, spec.ecLen);
    const full = new Uint8Array(data.length + ec.length);
    full.set(data);
    full.set(ec, data.length);
    return { version, spec, codewords: full };
  }

  function makeMatrix(spec) {
    const n = spec.size;
    const mod = Array.from({ length: n }, () => new Int8Array(n));
    const func = Array.from({ length: n }, () => new Uint8Array(n));

    const set = (r, c, v) => {
      if (r < 0 || c < 0 || r >= n || c >= n) return;
      mod[r][c] = v ? 1 : 0;
      func[r][c] = 1;
    };

    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr, c = c0 + dc;
          if (r < 0 || c < 0 || r >= n || c >= n) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark = inOuter && (
            dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
          );
          set(r, c, dark ? 1 : 0);
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, n - 7);
    drawFinder(n - 7, 0);

    // Alignment pattern for V2-V4
    if (spec.align.length >= 2) {
      const r0 = spec.align[1], c0 = spec.align[1];
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) === 2 || (dr === 0 && dc === 0);
          set(r0 + dr, c0 + dc, dark ? 1 : 0);
        }
      }
    }

    // Timing patterns
    for (let i = 8; i < n - 8; i++) {
      const dark = i % 2 === 0 ? 1 : 0;
      if (!func[6][i]) set(6, i, dark);
      if (!func[i][6]) set(i, 6, dark);
    }

    // Dark module
    set(n - 8, 8, 1);

    // Reserve format info slots
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        func[8][i] = 1;
        func[i][8] = 1;
      }
    }
    for (let i = 0; i < 8; i++) {
      func[8][n - 1 - i] = 1;
      if (i < 7) func[n - 1 - i][8] = 1;
    }

    return { mod, func };
  }

  function placeData(mod, func, codewords) {
    const n = mod.length;
    const totalBits = codewords.length * 8;
    let bitIdx = 0;
    let up = true;

    for (let right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let step = 0; step < n; step++) {
        const r = up ? n - 1 - step : step;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (func[r][c]) continue;
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          mod[r][c] = bit;
        }
      }
      up = !up;
    }
  }

  function applyMaskAndFormat(baseMod, func, maskId) {
    const n = baseMod.length;
    const mod = baseMod.map((row) => row.slice());
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (func[r][c]) continue;
        let invert = false;
        switch (maskId) {
          case 0: invert = (r + c) % 2 === 0; break;
          case 1: invert = r % 2 === 0; break;
          case 2: invert = c % 3 === 0; break;
          case 3: invert = (r + c) % 3 === 0; break;
          case 4: invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
          case 5: invert = ((r * c) % 2 + (r * c) % 3) === 0; break;
          case 6: invert = (((r * c) % 2 + (r * c) % 3) % 2) === 0; break;
          case 7: invert = (((r + c) % 2 + (r * c) % 3) % 2) === 0; break;
        }
        if (invert) mod[r][c] ^= 1;
      }
    }

    const fmt = FORMAT_BITS_L[maskId];
    for (let i = 0; i <= 5; i++) mod[8][i] = (fmt >>> i) & 1;
    mod[8][7] = (fmt >>> 6) & 1;
    mod[8][8] = (fmt >>> 7) & 1;
    mod[7][8] = (fmt >>> 8) & 1;
    for (let i = 9; i < 15; i++) mod[14 - i][8] = (fmt >>> i) & 1;

    for (let i = 0; i < 8; i++) mod[8][n - 1 - i] = (fmt >>> i) & 1;
    for (let i = 0; i < 7; i++) mod[n - 1 - i][8] = (fmt >>> (8 + i)) & 1;
    return mod;
  }

  function penalty(mod) {
    const n = mod.length;
    let score = 0;
    for (let r = 0; r < n; r++) {
      let run = 1;
      for (let c = 1; c < n; c++) {
        if (mod[r][c] === mod[r][c - 1]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score++;
        } else run = 1;
      }
    }
    for (let c = 0; c < n; c++) {
      let run = 1;
      for (let r = 1; r < n; r++) {
        if (mod[r][c] === mod[r - 1][c]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score++;
        } else run = 1;
      }
    }
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        const s = mod[r][c] + mod[r][c + 1] + mod[r + 1][c] + mod[r + 1][c + 1];
        if (s === 0 || s === 4) score += 3;
      }
    }
    return score;
  }

  function generateMatrix(text) {
    const { spec, codewords } = encodeData(text);
    const { mod, func } = makeMatrix(spec);
    placeData(mod, func, codewords);

    let best = null;
    let bestPenalty = Infinity;
    for (let m = 0; m < 8; m++) {
      const candidate = applyMaskAndFormat(mod, func, m);
      const p = penalty(candidate);
      if (p < bestPenalty) {
        bestPenalty = p;
        best = candidate;
      }
    }
    return best;
  }

  function renderSvg(text, quietZone = 2) {
    const matrix = generateMatrix(text);
    const n = matrix.length;
    const size = n + quietZone * 2;
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) {
          d += `M${c + quietZone},${r + quietZone}h1v1h-1z`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#0b1120"/></svg>`;
  }

  const api = { generateMatrix, renderSvg };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.VandanaQR = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
