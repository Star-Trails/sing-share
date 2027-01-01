import { Canvas, cleanup, effect, signal, token, View } from "nsh";
import {
  createQrsEncoder,
  type QrsEncoder,
  type QrsQrFrame,
} from "../lib/qrs";

export function QRCanvas(props: {
  bpfBytes: Uint8Array;
  filename: string;
  fps: number;
  sliceSize: number;
  paused: boolean;
  onSliceCount: (count: number) => void;
  onError: (message: string) => void;
}) {
  const currentFrame = signal<QrsQrFrame | null>(null);
  const localSliceCount = signal(0);
  let encoder: QrsEncoder | null = null;

  const advance = () => {
    if (!encoder) {
      return;
    }
    try {
      currentFrame.set(encoder.nextQrFrame());
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      encoder.dispose();
      encoder = null;
      localSliceCount.set(0);
      currentFrame.set(null);
      props.onError(message);
    }
  };

  effect(() => {
    const bytes = props.bpfBytes;
    const filename = props.filename;
    const sliceSize = props.sliceSize;

    try {
      encoder = createQrsEncoder(bytes, filename, { sliceSize });
      localSliceCount.set(encoder.k);
      props.onSliceCount(encoder.k);
      currentFrame.set(encoder.nextQrFrame());
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      encoder?.dispose();
      encoder = null;
      localSliceCount.set(0);
      currentFrame.set(null);
      props.onError(message);
    }

    cleanup(() => {
      encoder?.dispose();
      encoder = null;
      localSliceCount.set(0);
    });
  });

  effect(() => {
    const fps = props.fps;
    const paused = props.paused;
    const k = localSliceCount();
    if (!encoder || k <= 1 || paused) {
      return;
    }
    const intervalMs = Math.max(16, Math.round(1000 / Math.max(1, fps)));
    const timer = setInterval(advance, intervalMs);
    cleanup(() => clearInterval(timer));
  });

  return (
    <View class="aspect-square w-full max-w-[360px] items-center justify-center rounded-lg border border-border bg-qr-surface p-4 shadow-md">
      <Canvas
        testID="qr-canvas"
        role="image"
        accessibilityLabel="Animated QRS code for the current sing-box profile"
        class="h-full w-full bg-qr-surface"
        draw={(cx, { width, height }) => {
          const surfaceColor = token("qr-surface");
          const inkColor = token("qr-ink");

          cx.fillStyle = surfaceColor;
          cx.fillRect(0, 0, width, height);

          const frame = currentFrame();
          if (!frame || width <= 0 || height <= 0) {
            return;
          }

          const side = Math.min(width, height);
          const originX = (width - side) / 2;
          const originY = (height - side) / 2;
          const scale = side / frame.size;

          cx.fillStyle = inkColor;
          for (let row = 0; row < frame.size; row += 1) {
            const cells = frame.data[row];
            if (!cells) {
              continue;
            }
            const y0 = originY + Math.floor(row * scale);
            const y1 = originY + Math.ceil((row + 1) * scale);
            const h = y1 - y0;
            for (let col = 0; col < frame.size; col += 1) {
              if (!cells[col]) {
                continue;
              }
              const x0 = originX + Math.floor(col * scale);
              const x1 = originX + Math.ceil((col + 1) * scale);
              cx.fillRect(x0, y0, x1 - x0, h);
            }
          }
        }}
      />
    </View>
  );
}
