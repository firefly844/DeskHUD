(() => {
  "use strict";

  // ISO/IEC 18004 QR Code Model 2 (Byte mode, ECC Level M, Versions 1..6)
  // Version specs: size, totalCodewords, dataCodewords, ecPerBlock, blocks, maxBytes, alignCenter
  const VERSION_SPECS = [
    null,
    { version: 1, size: 21, totalCodewords: 26,  dataCodewords: 16,  ecPerBlock: 10, blocks: 1, maxBytes: 14,  align: null },
    { version: 2, size: 25, totalCodewords: 44,  dataCodewords: 28,  ecPerBlock: 16, blocks: 1, maxBytes: 26,  align: 18 },
    { version: 3, size: 29, totalCodewords: 70,  dataCodewords: 44,  ecPerBlock: 26, blocks: 1, maxBytes: 42,  align: 22 },
    { version: 4, size: 33, totalCodewords: 100, dataCodewords: 64,  ecPerBlock: 18, blocks: 2, maxBytes: 62,  align: 26 },
    { version: 5, size: 37, totalCodewords: 134, dataCodewords: 86,  ecPerBlock: 24, blocks: 2, maxBytes: 84,  align: 30 },
    { version: 6, size: 41, totalCodewords: 172, dataCodewords: 108, ecPerBlock: 16, blocks: 4, maxBytes: 106, align: 34 },
  ];

  // GF(256) with primitive polynomial 0x11d (x^8 + x^4 + x^3 + x^2 + 1)
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (() => {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function buildRsGenerator(degree) {
    let poly = new Uint8Array([1]);
    for (let i = 0; i < degree; i++) {
      const next = new Uint8Array(poly.length + 1);
      const root = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  const RS_GENERATORS = new Map();
  function getRsGenerator(degree) {
    if (!RS_GENERATORS.has(degree)) {
      RS_GENERATORS.set(degree, buildRsGenerator(degree));
    }
    return RS_GENERATORS.get(degree);
  }

  function computeRsRemainder(dataBlock, ecCount) {
    const gen = getRsGenerator(ecCount);
    const buf = new Uint8Array(dataBlock.length + ecCount);
    buf.set(dataBlock, 0);
    for (let i = 0; i < dataBlock.length; i++) {
      const factor = buf[i];
      if (factor !== 0) {
        for (let j = 0; j <= ecCount; j++) {
          buf[i + j] ^= gfMul(gen[j], factor);
        }
      }
    }
    return buf.slice(dataBlock.length);
  }

  function utf8Bytes(text) {
    const str = String(text == null ? "" : text);
    if (typeof TextEncoder === "function") {
      return new TextEncoder().encode(str);
    }
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if ((c & 0xfc00) === 0xd800 && i + 1 < str.length && (str.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
        const c2 = str.charCodeAt(++i);
        const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return new Uint8Array(out);
  }

  function selectVersion(byteLen) {
    for (let v = 1; v <= 6; v++) {
      if (byteLen <= VERSION_SPECS[v].maxBytes) return VERSION_SPECS[v];
    }
    throw new Error("DeskHudQr: payload exceeds Version 6-M limit (106 bytes), got " + byteLen + " bytes");
  }

  function encodeDataCodewords(bytes, spec) {
    const totalBits = spec.dataCodewords * 8;
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) {
        bits.push((val >>> i) & 1);
      }
    };

    // Byte mode indicator (0100) + 8-bit character count
    pushBits(0x4, 4);
    pushBits(bytes.length, 8);
    for (let i = 0; i < bytes.length; i++) {
      pushBits(bytes[i], 8);
    }

    // Terminator (up to 4 zero bits)
    const termLen = Math.min(4, totalBits - bits.length);
    for (let i = 0; i < termLen; i++) bits.push(0);

    // Pad to byte boundary
    while (bits.length % 8 !== 0) bits.push(0);

    // Convert to bytes and pad with 0xEC / 0x11
    const codewords = new Uint8Array(spec.dataCodewords);
    const byteCount = bits.length / 8;
    for (let i = 0; i < byteCount; i++) {
      let b = 0;
      for (let j = 0; j < 8; j++) {
        b = (b << 1) | bits[i * 8 + j];
      }
      codewords[i] = b;
    }
    for (let i = byteCount; i < spec.dataCodewords; i++) {
      codewords[i] = ((i - byteCount) & 1) === 0 ? 0xec : 0x11;
    }
    return codewords;
  }

  function interleaveCodewords(dataCodewords, spec) {
    const blockDataLen = spec.dataCodewords / spec.blocks;
    const dataBlocks = [];
    const ecBlocks = [];
    for (let b = 0; b < spec.blocks; b++) {
      const start = b * blockDataLen;
      const dBlock = dataCodewords.slice(start, start + blockDataLen);
      dataBlocks.push(dBlock);
      ecBlocks.push(computeRsRemainder(dBlock, spec.ecPerBlock));
    }

    const out = new Uint8Array(spec.totalCodewords);
    let idx = 0;
    for (let i = 0; i < blockDataLen; i++) {
      for (let b = 0; b < spec.blocks; b++) {
        out[idx++] = dataBlocks[b][i];
      }
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
      for (let b = 0; b < spec.blocks; b++) {
        out[idx++] = ecBlocks[b][i];
      }
    }
    return out;
  }

  function createGrid(size, fillVal) {
    const g = new Array(size);
    for (let r = 0; r < size; r++) {
      g[r] = new Uint8Array(size);
      if (fillVal) g[r].fill(fillVal);
    }
    return g;
  }

  function drawFinderAndSeparator(modules, isFunc, top, left, size) {
    for (let dy = -1; dy <= 7; dy++) {
      const r = top + dy;
      if (r < 0 || r >= size) continue;
      for (let dx = -1; dx <= 7; dx++) {
        const c = left + dx;
        if (c < 0 || c >= size) continue;
        const inFinder = dy >= 0 && dy <= 6 && dx >= 0 && dx <= 6;
        let dark = 0;
        if (inFinder) {
          if (dy === 0 || dy === 6 || dx === 0 || dx === 6 || (dy >= 2 && dy <= 4 && dx >= 2 && dx <= 4)) {
            dark = 1;
          }
        }
        modules[r][c] = dark;
        isFunc[r][c] = 1;
      }
    }
  }

  function drawAlignment(modules, isFunc, cr, cc) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const dist = Math.max(Math.abs(dy), Math.abs(dx));
        modules[cr + dy][cc + dx] = dist !== 1 ? 1 : 0;
        isFunc[cr + dy][cc + dx] = 1;
      }
    }
  }

  function setupFunctionModules(spec) {
    const size = spec.size;
    const modules = createGrid(size, 0);
    const isFunc = createGrid(size, 0);

    // 3 Finder patterns + separators
    drawFinderAndSeparator(modules, isFunc, 0, 0, size);
    drawFinderAndSeparator(modules, isFunc, 0, size - 7, size);
    drawFinderAndSeparator(modules, isFunc, size - 7, 0, size);

    // Timing patterns (row 6 and col 6)
    for (let i = 8; i < size - 8; i++) {
      const bit = (i & 1) === 0 ? 1 : 0;
      modules[6][i] = bit;
      isFunc[6][i] = 1;
      modules[i][6] = bit;
      isFunc[i][6] = 1;
    }

    // Alignment pattern for versions 2..6
    if (spec.align !== null) {
      drawAlignment(modules, isFunc, spec.align, spec.align);
    }

    // Dark module (always 1 at row 4*v + 9 = size - 8, col 8)
    modules[size - 8][8] = 1;
    isFunc[size - 8][8] = 1;

    // Reserve format information strips
    for (let i = 0; i <= 8; i++) {
      isFunc[8][i] = 1;
      isFunc[i][8] = 1;
    }
    for (let i = size - 8; i < size; i++) {
      isFunc[8][i] = 1;
    }
    for (let i = size - 7; i < size; i++) {
      isFunc[i][8] = 1;
    }

    return { modules, isFunc };
  }

  function placeDataCodewords(modules, isFunc, allCodewords, size) {
    const totalBits = allCodewords.length * 8;
    let bitIndex = 0;

    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const upward = ((right + 1) & 2) === 0;
      for (let vert = 0; vert < size; vert++) {
        const r = upward ? (size - 1 - vert) : vert;
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          if (isFunc[r][c]) continue;
          let bit = 0;
          if (bitIndex < totalBits) {
            bit = (allCodewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1;
            bitIndex++;
          }
          modules[r][c] = bit;
        }
      }
    }
  }

  function maskCondition(maskId, r, c) {
    switch (maskId) {
      case 0: return ((r + c) & 1) === 0;
      case 1: return (r & 1) === 0;
      case 2: return (c % 3) === 0;
      case 3: return ((r + c) % 3) === 0;
      case 4: return (((r >> 1) + Math.floor(c / 3)) & 1) === 0;
      case 5: return ((r * c) & 1) + ((r * c) % 3) === 0;
      case 6: return ((((r * c) & 1) + ((r * c) % 3)) & 1) === 0;
      case 7: return ((((r + c) & 1) + ((r * c) % 3)) & 1) === 0;
      default: return false;
    }
  }

  // BCH(15,5) format information for ECC Level M (formatBits = 0b00) XOR 0x5412
  function computeFormatBits(maskId) {
    const data5 = (0x00 << 3) | (maskId & 7);
    let rem = data5;
    for (let i = 0; i < 10; i++) {
      rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    }
    return ((data5 << 10) | rem) ^ 0x5412;
  }

  function drawFormatBits(modules, size, maskId) {
    const bits = computeFormatBits(maskId);
    const getBit = (i) => (bits >>> i) & 1;

    // First copy around top-left finder
    for (let i = 0; i <= 5; i++) modules[i][8] = getBit(i);
    modules[7][8] = getBit(6);
    modules[8][8] = getBit(7);
    modules[8][7] = getBit(8);
    for (let i = 9; i < 15; i++) modules[8][14 - i] = getBit(i);

    // Second copy around top-right and bottom-left finders
    for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = getBit(i);
    for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = getBit(i);

    // Always-dark module
    modules[size - 8][8] = 1;
  }

  function applyMaskClone(baseModules, isFunc, size, maskId) {
    const out = new Array(size);
    for (let r = 0; r < size; r++) {
      const row = new Uint8Array(size);
      const baseRow = baseModules[r];
      const funcRow = isFunc[r];
      for (let c = 0; c < size; c++) {
        row[c] = (!funcRow[c] && maskCondition(maskId, r, c)) ? (baseRow[c] ^ 1) : baseRow[c];
      }
      out[r] = row;
    }
    drawFormatBits(out, size, maskId);
    return out;
  }

  function evaluatePenalty(modules, size) {
    let penalty = 0;

    // Rule 1 & Rule 3 along rows and columns
    for (let r = 0; r < size; r++) {
      let runColor = -1;
      let runLen = 0;
      let hist = 0;
      const row = modules[r];
      for (let c = 0; c < size; c++) {
        const v = row[c];
        if (v === runColor) {
          runLen++;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else {
          runColor = v;
          runLen = 1;
        }
        hist = ((hist << 1) | v) & 0x7ff;
        if (c >= 10 && (hist === 0x5d0 || hist === 0x05d)) {
          penalty += 40;
        }
      }
    }

    for (let c = 0; c < size; c++) {
      let runColor = -1;
      let runLen = 0;
      let hist = 0;
      for (let r = 0; r < size; r++) {
        const v = modules[r][c];
        if (v === runColor) {
          runLen++;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else {
          runColor = v;
          runLen = 1;
        }
        hist = ((hist << 1) | v) & 0x7ff;
        if (r >= 10 && (hist === 0x5d0 || hist === 0x05d)) {
          penalty += 40;
        }
      }
    }

    // Rule 2: 2x2 blocks of same color
    for (let r = 0; r < size - 1; r++) {
      const r0 = modules[r];
      const r1 = modules[r + 1];
      for (let c = 0; c < size - 1; c++) {
        const v = r0[c];
        if (v === r0[c + 1] && v === r1[c] && v === r1[c + 1]) {
          penalty += 3;
        }
      }
    }

    // Rule 4: Proportion of dark modules
    let darkCount = 0;
    for (let r = 0; r < size; r++) {
      const row = modules[r];
      for (let c = 0; c < size; c++) {
        if (row[c]) darkCount++;
      }
    }
    const total = size * size;
    const k = Math.floor(Math.abs(darkCount * 20 - total * 10) / total);
    penalty += k * 10;

    return penalty;
  }

  function encodeMatrix(text) {
    const bytes = utf8Bytes(text);
    const spec = selectVersion(bytes.length);
    const dataCodewords = encodeDataCodewords(bytes, spec);
    const allCodewords = interleaveCodewords(dataCodewords, spec);

    const { modules: baseModules, isFunc } = setupFunctionModules(spec);
    placeDataCodewords(baseModules, isFunc, allCodewords, spec.size);

    let bestMask = 0;
    let bestScore = Infinity;
    let bestGrid = null;
    for (let m = 0; m < 8; m++) {
      const candidate = applyMaskClone(baseModules, isFunc, spec.size, m);
      const score = evaluatePenalty(candidate, spec.size);
      if (score < bestScore) {
        bestScore = score;
        bestMask = m;
        bestGrid = candidate;
      }
    }

    // Return plain Array<Array<number>> (0 or 1)
    const matrix = new Array(spec.size);
    for (let r = 0; r < spec.size; r++) {
      matrix[r] = Array.from(bestGrid[r]);
    }
    return matrix;
  }

  function renderSvg(text, opts) {
    const o = opts && typeof opts === "object" ? opts : {};
    const margin = Number.isFinite(o.margin) && o.margin >= 0 ? Math.floor(o.margin) : 4;
    const darkColor = o.darkColor || "#07090e";
    const lightColor = o.lightColor || "#ffffff";
    const pxSize = Number.isFinite(o.size) && o.size > 0 ? Math.floor(o.size) : 168;

    const matrix = encodeMatrix(text);
    const n = matrix.length;
    const total = n + margin * 2;

    const pathParts = [];
    for (let r = 0; r < n; r++) {
      const row = matrix[r];
      let c = 0;
      while (c < n) {
        if (row[c]) {
          let run = 1;
          while (c + run < n && row[c + run]) run++;
          pathParts.push(`M${c + margin},${r + margin}h${run}v1h-${run}z`);
          c += run;
        } else {
          c++;
        }
      }
    }

    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pxSize}" height="${pxSize}" shape-rendering="crispEdges" role="img" aria-label="LAN QR-Code">`,
      `<rect width="${total}" height="${total}" fill="${lightColor}"/>`,
      `<path d="${pathParts.join("")}" fill="${darkColor}"/>`,
      `</svg>`,
    ].join("");
  }

  window.DeskHudQr = {
    encodeMatrix,
    renderSvg,
  };
})();
