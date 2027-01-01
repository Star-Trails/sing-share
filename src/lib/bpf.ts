import { gunzipSync, gzipSync } from "zlib";

export const MESSAGE_TYPE_PROFILE_CONTENT = 0x03;
export const PROFILE_FORMAT_VERSION = 0x01;
export const PROFILE_TYPE_LOCAL = 0;

const utf8Decoder = new TextDecoder("utf-8", { fatal: true });
const utf8Encoder = new TextEncoder();

export interface LocalProfile {
  name: string;
  config: Uint8Array;
}

function assertValidUnicodeString(value: string, label: string): void {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) {
        throw new Error(`${label} is not valid UTF-8`);
      }
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      throw new Error(`${label} is not valid UTF-8`);
    }
  }
}

function assertValidUtf8(bytes: Uint8Array, label: string): string {
  try {
    return utf8Decoder.decode(bytes);
  } catch {
    throw new Error(`${label} is not valid UTF-8`);
  }
}

export function encodeUvarint(value: number): Uint8Array {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid unsigned varint value: ${value}`);
  }
  const bytes: number[] = [];
  let remaining = value;
  while (remaining >= 0x80) {
    bytes.push((remaining % 0x80) | 0x80);
    remaining = Math.floor(remaining / 0x80);
  }
  bytes.push(remaining);
  return Uint8Array.from(bytes);
}

export function decodeUvarint(
  data: Uint8Array,
  offset: number,
): { value: number; nextOffset: number } {
  let value = 0;
  let multiplier = 1;
  let index = offset;

  for (let count = 0; count < 10; count += 1) {
    if (index >= data.length) {
      throw new Error("Unexpected end of BPF payload while reading varint");
    }
    const byte = data[index]!;
    index += 1;

    if (count === 9 && byte > 0x01) {
      throw new Error("BPF varint overflows uint64");
    }

    const low = byte & 0x7f;
    if (low > 0) {
      const add = low * multiplier;
      if (!Number.isSafeInteger(add) || !Number.isSafeInteger(value + add)) {
        throw new Error("BPF varint exceeds safe integer range");
      }
      value += add;
    }

    if ((byte & 0x80) === 0) {
      if (count > 0 && byte === 0) {
        throw new Error("BPF varint is not canonically encoded");
      }
      return { value, nextOffset: index };
    }

    multiplier *= 128;
  }

  throw new Error("BPF varint exceeds maximum length");
}

function writeInt32BE(target: Uint8Array, offset: number, value: number): void {
  const view = new DataView(target.buffer, target.byteOffset, target.byteLength);
  view.setInt32(offset, value, false);
}

function readInt32BE(source: Uint8Array, offset: number): number {
  if (offset + 4 > source.length) {
    throw new Error("Unexpected end of BPF payload while reading profile type");
  }
  const view = new DataView(source.buffer, source.byteOffset, source.byteLength);
  return view.getInt32(offset, false);
}

function toUint8Array(value: Uint8Array): Uint8Array {
  return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
}

/**
 * Encodes a local profile using sing-box's BPF wire format.
 * Matches SagerNet/sing-box experimental/libbox/profile_import.go.
 */
export function encodeLocalBpf(name: string, configBytes: Uint8Array): Uint8Array {
  assertValidUnicodeString(name, "Profile name");
  assertValidUtf8(configBytes, "Configuration");

  const nameBytes = utf8Encoder.encode(name);
  const nameLenPrefix = encodeUvarint(nameBytes.length);
  const configLenPrefix = encodeUvarint(configBytes.length);

  const payloadLength =
    nameLenPrefix.length +
    nameBytes.length +
    4 +
    configLenPrefix.length +
    configBytes.length;
  const payload = new Uint8Array(payloadLength);

  try {
    let offset = 0;
    payload.set(nameLenPrefix, offset);
    offset += nameLenPrefix.length;
    payload.set(nameBytes, offset);
    offset += nameBytes.length;
    writeInt32BE(payload, offset, PROFILE_TYPE_LOCAL);
    offset += 4;
    payload.set(configLenPrefix, offset);
    offset += configLenPrefix.length;
    payload.set(configBytes, offset);

    const compressed = toUint8Array(gzipSync(payload));
    const output = new Uint8Array(2 + compressed.length);
    output[0] = MESSAGE_TYPE_PROFILE_CONTENT;
    output[1] = PROFILE_FORMAT_VERSION;
    output.set(compressed, 2);
    return output;
  } finally {
    payload.fill(0);
    nameBytes.fill(0);
  }
}

/**
 * Verifies and decodes a sing-box local-profile BPF payload.
 */
export function decodeLocalBpf(data: Uint8Array): LocalProfile {
  if (data.length < 2) {
    throw new Error("BPF message is truncated");
  }
  if (data[0] !== MESSAGE_TYPE_PROFILE_CONTENT) {
    throw new Error(
      `Unsupported BPF message type 0x${data[0]!.toString(16).padStart(2, "0")}`,
    );
  }
  if (data[1] !== PROFILE_FORMAT_VERSION) {
    throw new Error(
      `Unsupported BPF profile version 0x${data[1]!.toString(16).padStart(2, "0")}`,
    );
  }

  let payload: Uint8Array;
  try {
    payload = toUint8Array(gunzipSync(data.subarray(2)));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Open gzip payload: ${detail}`);
  }

  let offset = 0;
  const nameLen = decodeUvarint(payload, offset);
  offset = nameLen.nextOffset;
  if (offset + nameLen.value > payload.length) {
    throw new Error("BPF profile name exceeds payload length");
  }
  const nameBytes = payload.subarray(offset, offset + nameLen.value);
  offset += nameLen.value;

  const profileType = readInt32BE(payload, offset);
  offset += 4;
  if (profileType !== PROFILE_TYPE_LOCAL) {
    throw new Error(`Unsupported profile type ${profileType}`);
  }

  const configLen = decodeUvarint(payload, offset);
  offset = configLen.nextOffset;
  if (offset + configLen.value > payload.length) {
    throw new Error("BPF configuration exceeds payload length");
  }
  const config = payload.slice(offset, offset + configLen.value);
  offset += configLen.value;

  if (offset !== payload.length) {
    throw new Error("Unexpected trailing data after local profile");
  }

  const name = assertValidUtf8(nameBytes, "Profile name");
  assertValidUtf8(config, "Configuration");

  return { name, config };
}
