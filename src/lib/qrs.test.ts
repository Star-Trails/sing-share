import { Buffer } from "buffer";
import { expect, test } from "nsh/test";
import { gunzipSync, inflateSync } from "zlib";
import {
  decodeLocalBpf,
  decodeUvarint,
  encodeLocalBpf,
  MESSAGE_TYPE_PROFILE_CONTENT,
  PROFILE_FORMAT_VERSION,
} from "./bpf";
import { encodeConfigBytes, safeBpfFilename } from "./profile";
import {
  appendFileHeaderMeta,
  binaryToBlock,
  crc32Checksum,
  createQrsEncoder,
  DEFAULT_MAX_DEGREE,
  encodeBlockToQrsString,
  QRS_URL_PREFIX,
  readFileHeaderMeta,
  type EncodedBlock,
} from "./qrs";

const encoder = new TextEncoder();
const strictUtf8 = new TextDecoder("utf-8", { fatal: true });

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Independent reference decoder mirroring SagerNet/sing-box-for-apple
 * (`EncodedBlock.fromQRSString` + `LubyTransformDecoder` + strict UTF-8 `BinaryMeta`)
 * and SagerNet/sing-box-for-android (`extractQRSPayload` + `QRSDecoder` + `parseQRSFileFormat`).
 */
function parseSfiQrsString(content: string): EncodedBlock {
  let base64 = content;
  const hashIndex = content.indexOf("#");
  if (content.startsWith("http") && hashIndex !== -1) {
    base64 = content.slice(hashIndex + 1);
  }
  const raw = Buffer.from(base64, "base64");
  const binary = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  if (binary.length < 20) {
    throw new Error(`QRS payload too short: ${binary.length}`);
  }
  const view = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
  const degree = view.getUint32(0, true);
  if (degree <= 0 || degree > 1000) {
    throw new Error(`Invalid SFA/SFI degree: ${degree}`);
  }
  const headerSize = 4 + 4 * degree + 12;
  if (binary.length < headerSize) {
    throw new Error(`QRS header truncated: ${binary.length} < ${headerSize}`);
  }
  const k = view.getUint32(4 + 4 * degree, true);
  if (k <= 0 || k > 100000) {
    throw new Error(`Invalid SFA/SFI k: ${k}`);
  }
  return binaryToBlock(binary);
}

function xorInto(target: Uint8Array, source: Uint8Array): void {
  const len = Math.min(target.length, source.length);
  for (let i = 0; i < len; i += 1) {
    target[i] = target[i]! ^ source[i]!;
  }
}

class ReferenceLtDecoder {
  private k = 0;
  private bytes = 0;
  private checksum = 0;
  private sliceSize = 0;
  private solved = new Map<number, Uint8Array>();
  private pending: Array<{ indices: Set<number>; data: Uint8Array }> = [];

  addBlock(block: EncodedBlock): boolean {
    if (this.k === 0) {
      this.k = block.k;
      this.bytes = block.bytes;
      this.checksum = block.checksum;
      this.sliceSize = block.data.length;
    } else if (block.checksum !== this.checksum) {
      throw new Error("Checksum changed mid-stream");
    }

    const item = {
      indices: new Set(block.indices),
      data: block.data.slice(),
    };
    this.reduceAndPropagate(item);
    return this.solved.size === this.k;
  }

  private reduceAndPropagate(initial: {
    indices: Set<number>;
    data: Uint8Array;
  }): void {
    const queue = [initial];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const index of Array.from(current.indices)) {
        const known = this.solved.get(index);
        if (known) {
          xorInto(current.data, known);
          current.indices.delete(index);
        }
      }
      if (current.indices.size === 0) {
        continue;
      }
      if (current.indices.size === 1) {
        const index = current.indices.values().next().value as number;
        if (!this.solved.has(index)) {
          this.solved.set(index, current.data);
          for (let i = this.pending.length - 1; i >= 0; i -= 1) {
            const waiting = this.pending[i]!;
            if (waiting.indices.has(index)) {
              this.pending.splice(i, 1);
              queue.push(waiting);
            }
          }
        }
      } else {
        this.pending.push(current);
      }
    }
  }

  assembleAndDecompress(): Uint8Array {
    if (this.solved.size !== this.k) {
      throw new Error("Decoder incomplete");
    }
    const assembled = new Uint8Array(this.bytes);
    for (let i = 0; i < this.k; i += 1) {
      const slice = this.solved.get(i)!;
      const start = i * this.sliceSize;
      const count = Math.min(this.sliceSize, this.bytes - start);
      if (count > 0) {
        assembled.set(slice.subarray(0, count), start);
      }
    }
    try {
      const raw = inflateSync(assembled);
      const decompressed = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
      if (crc32Checksum(decompressed, this.k) === this.checksum) {
        return decompressed;
      }
    } catch {
      // Fall through to uncompressed check, matching SFI/SFA.
    }
    if (crc32Checksum(assembled, this.k) === this.checksum) {
      return assembled;
    }
    throw new Error("Checksum mismatch");
  }
}

function parseSfiBinaryMeta(buffer: Uint8Array): {
  data: Uint8Array;
  filename?: string;
  contentType: string;
} {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const metaLen = view.getUint32(0, false);
  const metaBytes = buffer.subarray(4, 4 + metaLen);
  const metaJson = strictUtf8.decode(metaBytes);
  const meta = JSON.parse(metaJson) as {
    filename?: string;
    contentType?: string;
  };
  const dataOffset = 4 + metaLen;
  const dataLen = view.getUint32(dataOffset, false);
  return {
    data: buffer.slice(dataOffset + 4, dataOffset + 4 + dataLen),
    filename: meta.filename,
    contentType: meta.contentType ?? "application/octet-stream",
  };
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test("BPF encodes exact sing-box local-profile wire layout", () => {
  const name = "新加坡";
  const config = encoder.encode('{\n  "outbounds": [{"tag": "日本"}]\n}\n');
  const encoded = encodeLocalBpf(name, config);

  expect(encoded[0]).toBe(MESSAGE_TYPE_PROFILE_CONTENT);
  expect(encoded[1]).toBe(PROFILE_FORMAT_VERSION);

  const raw = gunzipSync(encoded.subarray(2));
  const payload = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);

  const nameLen = decodeUvarint(payload, 0);
  expect(nameLen.value).toBe(encoder.encode(name).length);
  const nameText = strictUtf8.decode(
    payload.subarray(nameLen.nextOffset, nameLen.nextOffset + nameLen.value),
  );
  expect(nameText).toBe(name);

  const typeOffset = nameLen.nextOffset + nameLen.value;
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  expect(view.getInt32(typeOffset, false)).toBe(0);

  const configLen = decodeUvarint(payload, typeOffset + 4);
  expect(configLen.value).toBe(config.length);
  const configBytes = payload.subarray(
    configLen.nextOffset,
    configLen.nextOffset + configLen.value,
  );
  expect(bytesEqual(configBytes, config)).toBe(true);
  expect(configLen.nextOffset + configLen.value).toBe(payload.length);
});

test("BPF round-trip rejects invalid UTF-8, header bytes, and trailing data", () => {
  const name = "界".repeat(50);
  const config = encoder.encode('{"备注":"秘密🔐","value":1}');
  const valid = encodeLocalBpf(name, config);
  const decoded = decodeLocalBpf(valid);
  expect(decoded.name).toBe(name);
  expect(bytesEqual(decoded.config, config)).toBe(true);

  expect(() => encodeLocalBpf("ok", Uint8Array.from([0xff]))).toThrow();
  expect(() => encodeLocalBpf("\ud800", encoder.encode("{}"))).toThrow();

  const wrongType = valid.slice();
  wrongType[0] = 0x02;
  const wrongVersion = valid.slice();
  wrongVersion[1] = 0x00;

  expect(() => decodeLocalBpf(Uint8Array.from([0x03]))).toThrow();
  expect(() => decodeLocalBpf(wrongType)).toThrow();
  expect(() => decodeLocalBpf(wrongVersion)).toThrow();
  expect(() => decodeLocalBpf(Uint8Array.from([0x03, 0x01, 0x00]))).toThrow();
});

test("QRS decoder matches SFI official TypeScript compatibility vector", () => {
  const tsBlockBase64 = "AQAAAAAAAAABAAAABQAAALt8DL6rze8SNAAAAAAA";
  const block = parseSfiQrsString(tsBlockBase64);
  const decoder = new ReferenceLtDecoder();
  expect(decoder.addBlock(block)).toBe(true);
  const decoded = decoder.assembleAndDecompress();
  expect(bytesEqual(decoded, Uint8Array.from([0xab, 0xcd, 0xef, 0x12, 0x34]))).toBe(
    true,
  );
});

test("QRS metadata stays pure ASCII and survives strict UTF-8 Swift decoding", () => {
  const bpf = encodeLocalBpf(
    "新加坡-节点",
    encoder.encode('{"remarks":"秘密🔐"}'),
  );
  const merged = appendFileHeaderMeta(bpf, {
    filename: "新加坡-节点.bpf",
    contentType: "application/octet-stream",
  });
  const view = new DataView(merged.buffer, merged.byteOffset, merged.byteLength);
  const metaLen = view.getUint32(0, false);
  const metaBytes = merged.subarray(4, 4 + metaLen);
  for (let i = 0; i < metaBytes.length; i += 1) {
    expect(metaBytes[i]! <= 0x7f).toBe(true);
  }

  const parsedSfi = parseSfiBinaryMeta(merged);
  expect(parsedSfi.filename).toBe("新加坡-节点.bpf");
  expect(parsedSfi.contentType).toBe("application/octet-stream");
  expect(bytesEqual(parsedSfi.data, bpf)).toBe(true);

  const parsedOwn = readFileHeaderMeta(merged);
  expect(parsedOwn.filename).toBe("新加坡-节点.bpf");
  expect(bytesEqual(parsedOwn.data, bpf)).toBe(true);
});

test("QRS single-frame and large multi-slice streams decode cleanly with SFI/SFA rules", () => {
  // Single-frame ASCII profile
  const smallConfig = encoder.encode('{"log":{"level":"warn"}}');
  const smallBpf = encodeLocalBpf("office", smallConfig);
  const smallEncoder = createQrsEncoder(smallBpf, "office.bpf", {
    sliceSize: 500,
    random: seededRandom(7),
  });
  expect(smallEncoder.k).toBe(1);
  const smallQrs = encodeBlockToQrsString(smallEncoder.nextBlock());
  expect(smallQrs.startsWith(QRS_URL_PREFIX)).toBe(true);
  const smallFrame = smallEncoder.nextQrFrame();
  expect(smallFrame.size > 0).toBe(true);
  expect(smallFrame.degree).toBe(1);
  const smallDec = new ReferenceLtDecoder();
  expect(smallDec.addBlock(parseSfiQrsString(smallQrs))).toBe(true);
  const smallMeta = parseSfiBinaryMeta(smallDec.assembleAndDecompress());
  expect(smallMeta.filename).toBe("office.bpf");
  expect(bytesEqual(decodeLocalBpf(smallMeta.data).config, smallConfig)).toBe(true);
  smallEncoder.dispose();
  expect(() => smallEncoder.nextBlock()).toThrow();

  // Multi-slice non-ASCII profile with high entropy to guarantee k >= 10
  const rng = seededRandom(42);
  const rules = Array.from({ length: 320 }, (_, index) => {
    const token =
      Math.floor(rng() * 0xffffffff).toString(16).padStart(8, "0") +
      Math.floor(rng() * 0xffffffff).toString(16).padStart(8, "0");
    return { domain_suffix: [`node-${index}-${token}.example.test`], outbound: "proxy" };
  });
  const largeConfig = encoder.encode(
    JSON.stringify({
      log: { level: "info" },
      备注: "新加坡节点🔐",
      route: { rules },
    }),
  );
  const largeBpf = encodeLocalBpf("新加坡节点", largeConfig);
  const largeEncoder = createQrsEncoder(largeBpf, "新加坡节点.bpf", {
    sliceSize: 200,
    random: seededRandom(99),
  });
  expect(largeEncoder.k >= 10).toBe(true);

  const decoder = new ReferenceLtDecoder();
  let complete = false;
  let frames = 0;
  while (!complete && frames < largeEncoder.k * 6) {
    const block = largeEncoder.nextBlock();
    expect(block.indices.length >= 1).toBe(true);
    expect(block.indices.length <= DEFAULT_MAX_DEGREE).toBe(true);
    const qrs = encodeBlockToQrsString(block);
    expect(qrs.startsWith(QRS_URL_PREFIX)).toBe(true);
    complete = decoder.addBlock(parseSfiQrsString(qrs));
    frames += 1;
  }
  expect(complete).toBe(true);

  const rebuiltMeta = parseSfiBinaryMeta(decoder.assembleAndDecompress());
  expect(rebuiltMeta.filename).toBe("新加坡节点.bpf");
  const rebuiltProfile = decodeLocalBpf(rebuiltMeta.data);
  expect(rebuiltProfile.name).toBe("新加坡节点");
  expect(bytesEqual(rebuiltProfile.config, largeConfig)).toBe(true);
  largeEncoder.dispose();
});

test("profile helpers validate extension, UTF-8, JSON, and safe BPF filenames", () => {
  const valid = encodeConfigBytes("/tmp/sg-node.json", encoder.encode('{"a":1}'));
  expect(valid.name).toBe("sg-node");
  expect(valid.filename).toBe("sg-node.json");
  expect(valid.size).toBe(valid.bpfBytes.length);

  expect(() => encodeConfigBytes("/tmp/note.txt", encoder.encode("{}"))).toThrow();
  expect(() => encodeConfigBytes("/tmp/bad.json", encoder.encode("nope"))).toThrow();
  expect(() => encodeConfigBytes("/tmp/utf8.json", Uint8Array.from([0xff]))).toThrow();
  expect(safeBpfFilename("  /path/to/my-node  ")).toBe("my-node.bpf");
  expect(safeBpfFilename("   ")).toBe("profile.bpf");
});
