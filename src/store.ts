import { announce, signal } from "nsh";
import {
  chooseConfigFile,
  loadConfigFromPath,
  saveBpfProfile,
  type ShareProfile,
} from "./lib/profile";
import {
  DEFAULT_FPS,
  DEFAULT_SLICE_SIZE,
  MAX_FPS,
  MAX_SLICE_SIZE,
  MIN_FPS,
  MIN_SLICE_SIZE,
} from "./lib/qrs";

const activeProfileSignal = signal<ShareProfile | null>(null);
const fpsSignal = signal(DEFAULT_FPS);
const sliceSizeSignal = signal(DEFAULT_SLICE_SIZE);
const sliceCountSignal = signal(1);
const pausedSignal = signal(false);
const busySignal = signal(false);
const savingSignal = signal(false);
const dragOverSignal = signal(false);
const errorMessageSignal = signal("");
const statusMessageSignal = signal("");

let loadSequence = 0;

export const activeProfile = () => activeProfileSignal();
export const fps = () => fpsSignal();
export const sliceSize = () => sliceSizeSignal();
export const sliceCount = () => sliceCountSignal();
export const paused = () => pausedSignal();
export const isBusy = () => busySignal();
export const isSaving = () => savingSignal();
export const isDragOver = () => dragOverSignal();
export const errorMessage = () => errorMessageSignal();
export const statusMessage = () => statusMessageSignal();

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function replaceProfile(next: ShareProfile): void {
  const previous = activeProfileSignal();
  previous?.bpfBytes.fill(0);
  pausedSignal.set(false);
  statusMessageSignal.set("");
  errorMessageSignal.set("");
  activeProfileSignal.set(next);
  announce(`Loaded profile ${next.name}`);
}

export function clearProfile(): void {
  loadSequence += 1;
  const previous = activeProfileSignal();
  previous?.bpfBytes.fill(0);
  activeProfileSignal.set(null);
  sliceCountSignal.set(1);
  pausedSignal.set(false);
  statusMessageSignal.set("");
  errorMessageSignal.set("");
  busySignal.set(false);
  savingSignal.set(false);
  dragOverSignal.set(false);
}

async function runLoad(loader: () => Promise<ShareProfile | null>): Promise<void> {
  const sequence = ++loadSequence;
  busySignal.set(true);
  errorMessageSignal.set("");
  statusMessageSignal.set("");
  try {
    const next = await loader();
    if (sequence !== loadSequence || !next) {
      return;
    }
    replaceProfile(next);
  } catch (error) {
    if (sequence === loadSequence) {
      const message = errorText(error);
      errorMessageSignal.set(message);
      announce(message);
    }
  } finally {
    if (sequence === loadSequence) {
      busySignal.set(false);
    }
  }
}

export function openFromDialog(): void {
  void runLoad(() => chooseConfigFile());
}

export function loadFromPath(filePath: string): void {
  void runLoad(() => loadConfigFromPath(filePath));
}

export async function saveActiveBpf(): Promise<void> {
  const profile = activeProfileSignal();
  if (!profile || savingSignal()) {
    return;
  }
  savingSignal.set(true);
  errorMessageSignal.set("");
  statusMessageSignal.set("");
  try {
    const saved = await saveBpfProfile(profile.bpfBytes, `${profile.name}.bpf`);
    if (saved) {
      statusMessageSignal.set("BPF saved");
      announce("BPF saved");
    }
  } catch (error) {
    const message = errorText(error);
    errorMessageSignal.set(message);
    announce(message);
  } finally {
    savingSignal.set(false);
  }
}

export function setFps(value: number): void {
  if (!Number.isFinite(value)) {
    return;
  }
  fpsSignal.set(Math.min(MAX_FPS, Math.max(MIN_FPS, Math.round(value))));
}

export function setSliceSize(value: number): void {
  if (!Number.isFinite(value)) {
    return;
  }
  sliceSizeSignal.set(
    Math.min(MAX_SLICE_SIZE, Math.max(MIN_SLICE_SIZE, Math.round(value))),
  );
}

export function setSliceCount(count: number): void {
  sliceCountSignal.set(Math.max(1, count));
}

export function togglePaused(): void {
  if (!activeProfileSignal() || sliceCountSignal() <= 1) {
    return;
  }
  pausedSignal.update((value) => !value);
}

export function setDragOver(active: boolean): void {
  dragOverSignal.set(active);
}

export function reportQrsError(message: string): void {
  const text = `Could not generate QRS frames: ${message}`;
  errorMessageSignal.set(text);
  announce(text);
}
