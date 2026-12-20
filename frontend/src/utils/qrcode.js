/**
 * Bộ tạo ma trận QR Code chuẩn ISO/IEC 18004 (Byte mode, ECC Level L, Version 1–5)
 * Chạy 100% thuần JavaScript không cần Internet, đảm bảo quét được bằng camera điện thoại
 * ngay trong mạng LAN nội bộ theo yêu cầu dự án.
 */

const VERSIONS = [
  null,
  { size: 21, dataBytes: 19, eccBytes: 7, align: [] },
  { size: 25, dataBytes: 34, eccBytes: 10, align: [6, 18] },
  { size: 29, dataBytes: 55, eccBytes: 15, align: [6, 22] },
  { size: 33, dataBytes: 80, eccBytes: 20, align: [6, 26] },
  { size: 37, dataBytes: 108, eccBytes: 26, align: [6, 30] },
];

// Bảng GF(256) đa thức nguyên thủy 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function reedSolomonGenerator(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function reedSolomonRemainder(data, degree) {
  const gen = reedSolomonGenerator(degree);
  const rem = new Uint8Array(degree);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < degree - 1; j += 1) {
      rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
    }
    rem[degree - 1] = gfMul(gen[degree], factor);
  }
  return rem;
}

function computeFormatBits(eccLevelBits, maskIndex) {
  const data = (eccLevelBits << 3) | maskIndex;
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) {
      rem ^= 0x537 << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

export function generateQrMatrix(text) {
  const utf8 = new TextEncoder().encode(String(text || ''));
  let version = 1;
  while (version <= 5 && utf8.length + 2 > VERSIONS[version].dataBytes) {
    version += 1;
  }
  const spec = VERSIONS[Math.min(version, 5)];
  const payload = utf8.slice(0, spec.dataBytes - 2);

  // Đóng gói bit: Mode 0100 (Byte) + độ dài 8 bit + dữ liệu + terminator + pad 0xEC/0x11
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);

  const maxDataBits = spec.dataBytes * 8;
  const termLen = Math.min(4, maxDataBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCodewords = new Uint8Array(spec.dataBytes);
  for (let i = 0; i < bits.length / 8; i += 1) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) byte = (byte << 1) | bits[i * 8 + b];
    dataCodewords[i] = byte;
  }
  let padIdx = bits.length / 8;
  let toggle = true;
  while (padIdx < spec.dataBytes) {
    dataCodewords[padIdx] = toggle ? 0xec : 0x11;
    toggle = !toggle;
    padIdx += 1;
  }

  const eccCodewords = reedSolomonRemainder(dataCodewords, spec.eccBytes);
  const allCodewords = new Uint8Array(spec.dataBytes + spec.eccBytes);
  allCodewords.set(dataCodewords, 0);
  allCodewords.set(eccCodewords, spec.dataBytes);

  const size = spec.size;
  const modules = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));

  const setFunctionModule = (r, c, dark) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r][c] = Boolean(dark);
    isFunc[r][c] = true;
  };

  const drawFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const isCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunctionModule(top + dr, left + dc, inOuter && (isBorder || isCore));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    setFunctionModule(6, i, i % 2 === 0);
    setFunctionModule(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const coords = spec.align;
  for (let i = 0; i < coords.length; i += 1) {
    for (let j = 0; j < coords.length; j += 1) {
      if (
        (i === 0 && j === 0) ||
        (i === 0 && j === coords.length - 1) ||
        (i === coords.length - 1 && j === 0)
      ) {
        continue;
      }
      const cr = coords[i];
      const cc = coords[j];
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunctionModule(cr + dr, cc + dc, dark);
        }
      }
    }
  }

  // Dark module + đặt chỗ vùng Format Info
  setFunctionModule(size - 8, 8, true);
  for (let i = 0; i <= 8; i += 1) {
    if (!isFunc[8][i]) setFunctionModule(8, i, false);
    if (!isFunc[i][8]) setFunctionModule(i, 8, false);
  }
  for (let i = 0; i < 8; i += 1) {
    if (!isFunc[8][size - 1 - i]) setFunctionModule(8, size - 1 - i, false);
    if (!isFunc[size - 1 - i][8]) setFunctionModule(size - 1 - i, 8, false);
  }

  // Đổ chuỗi bit dữ liệu + ECC theo đường zig-zag từ phải sang trái
  let bitIdx = 0;
  const totalBits = allCodewords.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (!isFunc[r][c]) {
          let dark = false;
          if (bitIdx < totalBits) {
            dark = ((allCodewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx += 1;
          }
          // Áp dụng Mask 0: (r + c) % 2 === 0
          if ((r + c) % 2 === 0) dark = !dark;
          modules[r][c] = dark;
        }
      }
    }
    upward = !upward;
  }

  // Ghi Format Info chuẩn ISO/IEC 18004 cho Level L (0b01) và Mask 0 (0) -> 0x77C4
  const formatBits = computeFormatBits(0b01, 0);
  const getFmtBit = (i) => ((formatBits >> i) & 1) === 1;

  // Bản sao 1 (quanh góc trên-trái: bit 0 tại (0,8) -> bit 14 tại (8,0))
  for (let i = 0; i <= 5; i += 1) modules[i][8] = getFmtBit(i);
  modules[7][8] = getFmtBit(6);
  modules[8][8] = getFmtBit(7);
  modules[8][7] = getFmtBit(8);
  for (let i = 9; i < 15; i += 1) modules[8][14 - i] = getFmtBit(i);

  // Bản sao 2 (góc trên-phải bit 0..7 & góc dưới-trái bit 8..14)
  for (let i = 0; i <= 7; i += 1) modules[8][size - 1 - i] = getFmtBit(i);
  for (let i = 8; i < 15; i += 1) modules[size - 15 + i][8] = getFmtBit(i);

  return modules;
}
