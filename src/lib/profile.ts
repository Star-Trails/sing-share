import { readFile, stat, writeFile } from "fs/promises";
import { FileDialog } from "nsh/desktop";
import { basename, extname } from "path";
import { fileURLToPath } from "url";
import { decodeLocalBpf, encodeLocalBpf } from "./bpf";

const CONFIG_EXTENSION = ".json";
const BPF_EXTENSION = ".bpf";
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export interface ShareProfile {
  name: string;
  filename: string;
  bpfBytes: Uint8Array;
  size: number;
}

export function deriveProfileName(filePath: string): string {
  const file = basename(filePath);
  const ext = extname(file);
  const stem = ext ? file.slice(0, -ext.length) : file;
  return stem || "profile";
}

export function safeBpfFilename(name: string): string {
  const base = basename(name.trim());
  const clean = !base || base === "." ? "profile" : base;
  return extname(clean).toLowerCase() === BPF_EXTENSION
    ? clean
    : `${clean}${BPF_EXTENSION}`;
}

export function resolveDroppedConfigPath(uris: string[]): string | null {
  if (uris.length === 0) {
    return null;
  }
  const paths = uris.map((uri) => {
    if (uri.startsWith("file://")) {
      try {
        return fileURLToPath(uri);
      } catch {
        return uri;
      }
    }
    return uri;
  });
  const jsonPath = paths.find(
    (entry) => extname(entry).toLowerCase() === CONFIG_EXTENSION,
  );
  return jsonPath ?? paths[0] ?? null;
}

export function encodeConfigBytes(
  filePath: string,
  rawBytes: Uint8Array,
): ShareProfile {
  if (extname(filePath).toLowerCase() !== CONFIG_EXTENSION) {
    throw new Error("Choose a .json configuration file");
  }

  let text: string;
  try {
    text = utf8Decoder.decode(rawBytes);
  } catch {
    throw new Error("Configuration is not valid UTF-8");
  }

  try {
    JSON.parse(text);
  } catch {
    throw new Error("Configuration is not valid JSON");
  }

  const name = deriveProfileName(filePath);
  const bpfBytes = encodeLocalBpf(name, rawBytes);
  decodeLocalBpf(bpfBytes);

  return {
    name,
    filename: basename(filePath),
    bpfBytes,
    size: bpfBytes.length,
  };
}

export async function loadConfigFromPath(filePath: string): Promise<ShareProfile> {
  if (extname(filePath).toLowerCase() !== CONFIG_EXTENSION) {
    throw new Error("Choose a .json configuration file");
  }

  const info = await stat(filePath);
  if (!info.isFile()) {
    throw new Error("Configuration path is not a regular file");
  }

  const rawBytes = await readFile(filePath);
  try {
    return encodeConfigBytes(filePath, rawBytes);
  } finally {
    rawBytes.fill(0);
  }
}

export async function chooseConfigFile(): Promise<ShareProfile | null> {
  const chosen = await FileDialog.openFile({
    title: "Choose sing-box configuration",
    filters: [{ name: "sing-box JSON configuration", extensions: ["json"] }],
  });
  if (!chosen) {
    return null;
  }
  return loadConfigFromPath(chosen);
}

export async function saveBpfProfile(
  bpfBytes: Uint8Array,
  suggestedName: string,
): Promise<boolean> {
  decodeLocalBpf(bpfBytes);
  const chosen = await FileDialog.saveFile({
    title: "Save sing-box profile",
    fileName: safeBpfFilename(suggestedName),
    filters: [{ name: "sing-box profile", extensions: ["bpf"] }],
  });
  if (!chosen) {
    return false;
  }
  const destPath =
    extname(chosen).toLowerCase() === BPF_EXTENSION
      ? chosen
      : `${chosen}${BPF_EXTENSION}`;
  await writeFile(destPath, bpfBytes);
  return true;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  return `${(bytes / 1024).toFixed(1)} KiB`;
}
