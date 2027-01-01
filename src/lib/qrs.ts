import { Buffer } from "buffer";
import { encode } from "uqr";
import { deflateSync } from "zlib";

export const QRS_URL_PREFIX = "https://qrss.netlify.app/#";
export const DEFAULT_FPS = 10;
export const MIN_FPS = 1;
export const MAX_FPS = 60;
export const DEFAULT_SLICE_SIZE = 500;
export const MIN_SLICE_SIZE = 100;
export const MAX_SLICE_SIZE = 1500;
export const DEFAULT_MAX_DEGREE = 32;
export const ROBUST_C = 0.2;
export const ROBUST_DELTA = 0.5;
export const QR_BORDER_MODULES = 4;

const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export interface FileHeaderMeta {
  filename?: string;
  contentType?: string;
}

export interface EncodedBlock {
  k: number;
  bytes: number;
  checksum: number;
  indices: number[];
  data: Uint8Array;
}

export interface QrsQrFrame {
  data: boolean[][];
  size: number;
  version: number;
  degree: number;
  k: number;
  frameIndex: number;
}

export interface QrsEncoderOptions {
  sliceSize?: number;
  maxDegree?: number;
  urlPrefix?: string;
  random?: () => number;
}

export interface QrsEncoder {
  readonly k: number;
  readonly checksum: number;
  readonly compressedBytes: number;
  readonly sliceSize: number;
  readonly maxDegree: number;
  nextBlock(): EncodedBlock;
  nextQrFrame(): QrsQrFrame;
  dispose(): void;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let crc = i;
    for (let j = 0; j < 8; j += 1) {
      crc = (crc & 1) !== 0 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
    table[i] = crc >>> 0;
  }
  return table;
})();

/**
 * Serialises JSON using pure 7-bit ASCII by escaping every code unit above
 * 0x7F as \uXXXX. This stays valid UTF-8 for Swift JSONDecoder in
 * sing-box-for-apple and valid ISO-8859-1 for Kotlin/JavaScript parsers.
 */
export function toAsciiJson(value: unknown): string {
  const raw = JSON.stringify(value);
  let escaped = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code > 0x7f) {
      escaped += `\\u${code.toString(16).padStart(4, "0")}`;
    } else {
      escaped += raw.charAt(i);
    }
  }
  return escaped;
}

export function appendFileHeaderMeta(
  data: Uint8Array,
  meta: FileHeaderMeta,
): Uint8Array {
  const json = toAsciiJson(meta);
  const metaBytes = new Uint8Array(json.length);
  for (let i = 0; i < json.length; i += 1) {
    metaBytes[i] = json.charCodeAt(i);
  }

  const merged = new Uint8Array(8 + metaBytes.length + data.length);
  const view = new DataView(merged.buffer, merged.byteOffset, merged.byteLength);
  view.setUint32(0, metaBytes.length, false);
  merged.set(metaBytes, 4);
  view.setUint32(4 + metaBytes.length, data.length, false);
  merged.set(data, 8 + metaBytes.length);
  return merged;
}

export function readFileHeaderMeta(buffer: Uint8Array): {
  data: Uint8Array;
  filename?: string;
  contentType: string;
} {
  if (buffer.length < 8) {
    throw new Error("Invalid QRS file header buffer");
  }
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const metaLength = view.getUint32(0, false);
  if (4 + metaLength + 4 > buffer.length) {
    throw new Error("QRS metadata length exceeds buffer");
  }
  const metaBytes = buffer.subarray(4, 4 + metaLength);
  const dataLengthOffset = 4 + metaLength;
  const dataLength = view.getUint32(dataLengthOffset, false);
  const dataOffset = dataLengthOffset + 4;
  if (dataOffset + dataLength !== buffer.length) {
    throw new Error("QRS file payload length mismatch");
  }

  const metaText = utf8Decoder.decode(metaBytes);
  const parsed = JSON.parse(metaText) as FileHeaderMeta;
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("QRS metadata is not a JSON object");
  }

  return {
    data: buffer.slice(dataOffset, dataOffset + dataLength),
    filename: parsed.filename,
    contentType: parsed.contentType ?? "application/octet-stream",
  };
}

/**
 * IEEE CRC-32 XORed with k (matching luby-transform, SFI, SFA, and SFW).
 */
export function crc32Checksum(data: Uint8Array, k: number): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ data[i]!) & 0xff]!;
  }
  return (crc ^ k ^ 0xffffffff) >>> 0;
}

function normalizeDistribution(pmf: number[]): number[] {
  const sum = pmf.reduce((acc, value) => acc + value, 0);
  if (!(sum > 0)) {
    return pmf;
  }
  return pmf.map((value) => value / sum);
}

export function idealSolitonPmf(k: number): number[] {
  if (!(k >= 1)) {
    return [];
  }
  const pmf = new Array<number>(k).fill(0);
  pmf[0] = 1 / k;
  for (let d = 2; d <= k; d += 1) {
    pmf[d - 1] = 1 / (d * (d - 1));
  }
  return pmf;
}

/**
 * Robust Soliton distribution (matching luby-transform 0.3.0).
 */
export function robustSolitonPmf(
  k: number,
  c = ROBUST_C,
  delta = ROBUST_DELTA,
): number[] {
  const rho = idealSolitonPmf(k);
  const r = c * Math.log(k / delta) * Math.sqrt(k);
  if (!(r > 0) || !Number.isFinite(r)) {
    return rho;
  }
  const spike = Math.max(1, Math.floor(k / r));
  const combined = rho.map((p, index) => {
    const d = index + 1;
    let tau = 0;
    if (d < spike) {
      tau = r / (d * k);
    } else if (d === spike) {
      tau = Math.max(0, (r * Math.log(r / delta)) / k);
    }
    return p + tau;
  });
  return normalizeDistribution(combined);
}

/**
 * Drops degrees above maxDegree, folding tail mass into maxDegree.
 */
export function truncateDistribution(pmf: number[], maxDegree: number): number[] {
  if (pmf.length === 0) {
    return [];
  }
  const cap = Math.min(pmf.length, maxDegree >= 1 ? Math.floor(maxDegree) : 1);
  const truncated = pmf.slice(0, cap);
  let tail = 0;
  for (let i = cap - 1; i < pmf.length; i += 1) {
    tail += pmf[i]!;
  }
  truncated[cap - 1] = tail;
  return normalizeDistribution(truncated);
}

function createDegreeSampler(
  pmf: number[],
  random: () => number,
): () => number {
  const cdf = new Array<number>(pmf.length);
  let cumulative = 0;
  for (let i = 0; i < pmf.length; i += 1) {
    cumulative += pmf[i]!;
    cdf[i] = cumulative;
  }

  return () => {
    const draw = random();
    let low = 0;
    let high = cdf.length - 1;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (draw < cdf[mid]!) {
        high = mid;
      } else {
        low = mid + 1;
      }
    }
    return low + 1;
  };
}

function sampleIndices(
  k: number,
  degree: number,
  random: () => number,
): number[] {
  const target = Math.min(k, Math.max(1, degree));
  const pool = new Array<number>(k);
  for (let i = 0; i < k; i += 1) {
    pool[i] = i;
  }
  for (let i = 0; i < target; i += 1) {
    const swapIndex = i + Math.floor(random() * (k - i));
    const current = pool[i]!;
    pool[i] = pool[swapIndex]!;
    pool[swapIndex] = current;
  }
  return pool.slice(0, target);
}

/**
 * Serialises an encoded block into QRS's little-endian wire format:
 * degree(u32 LE) + indices(u32 LE * degree) + k(u32 LE) + bytes(u32 LE) + checksum(u32 LE) + data.
 */
export function blockToBinary(block: EncodedBlock): Uint8Array {
  const headerWords = 4 + block.indices.length;
  const headerLength = headerWords * 4;
  const binary = new Uint8Array(headerLength + block.data.length);
  const view = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);

  let offset = 0;
  view.setUint32(offset, block.indices.length, true);
  offset += 4;
  for (const index of block.indices) {
    view.setUint32(offset, index, true);
    offset += 4;
  }
  view.setUint32(offset, block.k, true);
  offset += 4;
  view.setUint32(offset, block.bytes, true);
  offset += 4;
  view.setUint32(offset, block.checksum >>> 0, true);
  offset += 4;
  binary.set(block.data, offset);

  return binary;
}

export function binaryToBlock(binary: Uint8Array): EncodedBlock {
  if (binary.length < 16) {
    throw new Error("QRS block is truncated");
  }
  const view = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
  const degree = view.getUint32(0, true);
  const headerLength = (4 + degree) * 4;
  if (degree === 0 || binary.length < headerLength) {
    throw new Error("QRS block header is invalid");
  }

  let offset = 4;
  const indices: number[] = [];
  for (let i = 0; i < degree; i += 1) {
    indices.push(view.getUint32(offset, true));
    offset += 4;
  }
  const k = view.getUint32(offset, true);
  offset += 4;
  const bytes = view.getUint32(offset, true);
  offset += 4;
  const checksum = view.getUint32(offset, true);
  offset += 4;
  const data = binary.slice(offset);

  return { k, bytes, checksum, indices, data };
}

export function encodeBlockToQrsString(
  block: EncodedBlock,
  urlPrefix = QRS_URL_PREFIX,
): string {
  const binary = blockToBinary(block);
  const base64 = Buffer.from(
    binary.buffer,
    binary.byteOffset,
    binary.byteLength,
  ).toString("base64");
  return `${urlPrefix}${base64}`;
}

export function createQrsEncoder(
  bpfBytes: Uint8Array,
  filename: string,
  options: QrsEncoderOptions = {},
): QrsEncoder {
  const sliceSize = Math.min(
    MAX_SLICE_SIZE,
    Math.max(MIN_SLICE_SIZE, Math.floor(options.sliceSize ?? DEFAULT_SLICE_SIZE)),
  );
  const urlPrefix = options.urlPrefix ?? QRS_URL_PREFIX;
  const random = options.random ?? Math.random;

  const merged = appendFileHeaderMeta(bpfBytes, {
    filename,
    contentType: "application/octet-stream",
  });
  const compressedRaw = deflateSync(merged);
  const compressed = new Uint8Array(
    compressedRaw.buffer,
    compressedRaw.byteOffset,
    compressedRaw.byteLength,
  );
  const compressedBytes = compressed.length;
  const k = Math.max(1, Math.ceil(compressedBytes / sliceSize));
  const maxDegree = Math.min(
    k,
    Math.max(1, Math.floor(options.maxDegree ?? DEFAULT_MAX_DEGREE)),
  );
  const checksum = crc32Checksum(merged, k);

  const slices: Uint8Array[] = [];
  for (let offset = 0; offset < compressedBytes; offset += sliceSize) {
    const slice = new Uint8Array(sliceSize);
    slice.set(compressed.subarray(offset, Math.min(offset + sliceSize, compressedBytes)));
    slices.push(slice);
  }
  if (slices.length === 0) {
    slices.push(new Uint8Array(sliceSize));
  }

  const sampleDegree =
    k > 1
      ? createDegreeSampler(
          truncateDistribution(robustSolitonPmf(k), maxDegree),
          random,
        )
      : null;

  let disposed = false;
  let frameIndex = 0;

  function ensureActive(): void {
    if (disposed) {
      throw new Error("QRS encoder has been disposed");
    }
  }

  function nextBlock(): EncodedBlock {
    ensureActive();
    const indices =
      k === 1 || !sampleDegree ? [0] : sampleIndices(k, sampleDegree(), random);
    const data = new Uint8Array(sliceSize);
    for (const index of indices) {
      const slice = slices[index]!;
      for (let i = 0; i < sliceSize; i += 1) {
        data[i] = data[i]! ^ slice[i]!;
      }
    }
    return { k, bytes: compressedBytes, checksum, indices, data };
  }

  function nextQrFrame(): QrsQrFrame {
    const block = nextBlock();
    const text = encodeBlockToQrsString(block, urlPrefix);
    const qr = encode(text, { ecc: "L", border: QR_BORDER_MODULES });
    const current = frameIndex;
    frameIndex += 1;
    return {
      data: qr.data,
      size: qr.size,
      version: qr.version,
      degree: block.indices.length,
      k,
      frameIndex: current,
    };
  }

  function dispose(): void {
    if (disposed) {
      return;
    }
    disposed = true;
    merged.fill(0);
    compressed.fill(0);
    for (const slice of slices) {
      slice.fill(0);
    }
  }

  return {
    k,
    checksum,
    compressedBytes,
    sliceSize,
    maxDegree,
    nextBlock,
    nextQrFrame,
    dispose,
  };
}
