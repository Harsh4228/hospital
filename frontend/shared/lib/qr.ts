// A small QR code encoder (byte mode, error correction level M, versions 1 to 10) for printed
// labels: MRNs, pass numbers, bed codes, sample IDs. No dependency; returns the module matrix.
// Follows ISO/IEC 18004: data codewords, Reed-Solomon blocks, mask chosen by penalty score.

const EC_M: { total: number; ecPerBlock: number; blocks: [number, number][] }[] = [
  // [count, data codewords per block]
  { total: 26, ecPerBlock: 10, blocks: [[1, 16]] },
  { total: 44, ecPerBlock: 16, blocks: [[1, 28]] },
  { total: 70, ecPerBlock: 26, blocks: [[1, 44]] },
  { total: 100, ecPerBlock: 18, blocks: [[2, 32]] },
  { total: 134, ecPerBlock: 24, blocks: [[2, 43]] },
  { total: 172, ecPerBlock: 16, blocks: [[4, 27]] },
  { total: 196, ecPerBlock: 18, blocks: [[4, 31]] },
  { total: 242, ecPerBlock: 22, blocks: [[2, 38], [2, 39]] },
  { total: 292, ecPerBlock: 22, blocks: [[3, 36], [2, 37]] },
  { total: 346, ecPerBlock: 26, blocks: [[4, 43], [1, 44]] },
];
const ALIGN: number[][] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

// GF(256) arithmetic for Reed-Solomon.
const EXP = new Array<number>(512);
const LOG = new Array<number>(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!;
})();
const mul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : EXP[LOG[a]! + LOG[b]!]!);

function rsRemainder(data: number[], degree: number) {
  let gen = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(gen.length + 1).fill(0);
    gen.forEach((c, j) => {
      next[j] = next[j]! ^ c;
      next[j + 1] = next[j + 1]! ^ mul(c, EXP[i]!);
    });
    gen = next;
  }
  const rem = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem.shift()!;
    rem.push(0);
    for (let i = 0; i < degree; i++) rem[i] = rem[i]! ^ mul(gen[i + 1]!, factor);
  }
  return rem;
}

function bchFormat(bits: number) {
  let v = bits << 10;
  for (let i = 14; i >= 10; i--) if ((v >> i) & 1) v ^= 0x537 << (i - 10);
  return ((bits << 10) | v) ^ 0x5412;
}

function bchVersion(version: number) {
  let v = version << 12;
  for (let i = 17; i >= 12; i--) if ((v >> i) & 1) v ^= 0x1f25 << (i - 12);
  return (version << 12) | v;
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function penalty(m: boolean[][]) {
  const n = m.length;
  let score = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      let run = 1;
      for (let j = 1; j < n; j++) {
        const same = pass === 0 ? m[i]![j] === m[i]![j - 1] : m[j]![i] === m[j - 1]![i];
        if (same) run++;
        else {
          if (run >= 5) score += run - 2;
          run = 1;
        }
      }
      if (run >= 5) score += run - 2;
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) {
    const v = m[i]![j];
    if (v === m[i]![j + 1] && v === m[i + 1]![j] && v === m[i + 1]![j + 1]) score += 3;
  }
  const dark = m.flat().filter(Boolean).length;
  score += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
  return score;
}

export function qrMatrix(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  const version = EC_M.findIndex((v) => {
    const dataCap = v.blocks.reduce((s, [count, size]) => s + count * size, 0);
    return 4 + (bytes.length > 255 ? 16 : 8) + bytes.length * 8 <= dataCap * 8;
  }) + 1;
  if (version === 0) throw new Error("Text too long for a label QR code");
  const spec = EC_M[version - 1]!;
  const dataCap = spec.blocks.reduce((s, [count, size]) => s + count * size, 0);

  // Bit stream: mode 0100 (byte), length (8 bits up to version 9, 16 from 10), data, terminator, padding.
  const bits: number[] = [];
  const put = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  put(0b0100, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, dataCap * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let pad = 0; data.length < dataCap; pad++) data.push(pad % 2 ? 0x11 : 0xec);

  // Split into blocks, add error correction, interleave.
  const blocks: { data: number[]; ec: number[] }[] = [];
  let offset = 0;
  for (const [count, size] of spec.blocks) {
    for (let i = 0; i < count; i++) {
      const d = data.slice(offset, offset + size);
      offset += size;
      blocks.push({ data: d, ec: rsRemainder(d, spec.ecPerBlock) });
    }
  }
  const codewords: number[] = [];
  const maxData = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < maxData; i++) for (const b of blocks) if (i < b.data.length) codewords.push(b.data[i]!);
  for (let i = 0; i < spec.ecPerBlock; i++) for (const b of blocks) codewords.push(b.ec[i]!);

  // Function patterns.
  const n = version * 4 + 17;
  const grid: (boolean | null)[][] = Array.from({ length: n }, () => new Array<boolean | null>(n).fill(null));
  const reserved: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const set = (r: number, c: number, v: boolean) => {
    grid[r]![c] = v;
    reserved[r]![c] = true;
  };
  const finder = (r: number, c: number) => {
    for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) {
      const rr = r + i;
      const cc = c + j;
      if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
      const inRing = i >= 0 && i <= 6 && j >= 0 && j <= 6 && (i === 0 || i === 6 || j === 0 || j === 6);
      const inCore = i >= 2 && i <= 4 && j >= 2 && j <= 4;
      set(rr, cc, inRing || inCore);
    }
  };
  finder(0, 0);
  finder(0, n - 7);
  finder(n - 7, 0);
  for (let i = 8; i < n - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  const centres = ALIGN[version - 1]!;
  for (const r of centres) for (const c of centres) {
    if ((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6)) continue;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
  }
  set(n - 8, 8, true);
  for (let i = 0; i < 9; i++) {
    reserved[8]![i] = true;
    reserved[i]![8] = true;
  }
  for (let i = 0; i < 8; i++) {
    reserved[8]![n - 1 - i] = true;
    reserved[n - 1 - i]![8] = true;
  }
  if (version >= 7) for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
    reserved[i]![n - 11 + j] = true;
    reserved[n - 11 + j]![i] = true;
  }

  // Data placement in the zigzag order.
  const dataBits = codewords.flatMap((cw) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => ((cw >> i) & 1) === 1));
  let k = 0;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < n; step++) {
      const upward = ((n - 1 - col) >> 1) % 2 === 0;
      const r = upward ? n - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (reserved[r]![c]) continue;
        grid[r]![c] = k < dataBits.length ? dataBits[k]! : false;
        k++;
      }
    }
  }

  // Try each mask, keep the lowest penalty.
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  MASKS.forEach((mask, maskIndex) => {
    const m = grid.map((row, r) => row.map((v, c) => (reserved[r]![c] ? !!v : !!v !== mask(r, c))));
    const format = bchFormat((0b00 << 3) | maskIndex); // level M = 00
    const bit = (i: number) => ((format >> i) & 1) === 1;
    // First copy, around the top-left finder.
    for (let i = 0; i <= 5; i++) m[i]![8] = bit(i);
    m[7]![8] = bit(6);
    m[8]![8] = bit(7);
    m[8]![7] = bit(8);
    for (let i = 9; i < 15; i++) m[8]![14 - i] = bit(i);
    // Second copy, split between the top-right and bottom-left finders.
    for (let i = 0; i < 8; i++) m[8]![n - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) m[n - 15 + i]![8] = bit(i);
    m[n - 8]![8] = true;
    if (version >= 7) {
      const vb = bchVersion(version);
      for (let i = 0; i < 18; i++) {
        const bit = ((vb >> i) & 1) === 1;
        m[Math.floor(i / 3)]![n - 11 + (i % 3)] = bit;
        m[n - 11 + (i % 3)]![Math.floor(i / 3)] = bit;
      }
    }
    const score = penalty(m);
    if (score < bestScore) {
      bestScore = score;
      best = m;
    }
  });
  return best!;
}

// An SVG path ("M x y h1 v1 h-1 z" per dark module) for a quiet-zoned QR code of the given text.
export function qrSvgPath(text: string, quiet = 4) {
  const m = qrMatrix(text);
  let d = "";
  m.forEach((row, r) => row.forEach((dark, c) => {
    if (dark) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  }));
  return { path: d, size: m.length + quiet * 2 };
}
