import { Image, token } from "nsh";

export type IconName =
  | "file-json"
  | "download"
  | "play"
  | "pause"
  | "square"
  | "minus"
  | "plus"
  | "alert"
  | "check";

export type IconColor =
  | "foreground"
  | "muted-foreground"
  | "primary"
  | "primary-foreground"
  | "secondary-foreground"
  | "destructive"
  | "status-live-foreground"
  | "status-success-foreground";

const PATHS: Record<IconName, string> = {
  "file-json":
    '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z"/><polyline points="14 2 14 8 20 8"/><path d="M10 12a1 1 0 0 0-1 1v1a1 1 0 0 1-1 1 1 1 0 0 1 1 1v1a1 1 0 0 0 1 1"/><path d="M14 18a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1 1 1 0 0 1-1-1v-1a1 1 0 0 0-1-1"/>',
  download:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  pause:
    '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  square: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  minus: '<line x1="5" x2="19" y1="12" y2="12"/>',
  plus: '<line x1="12" x2="12" y1="5" y2="19"/><line x1="5" x2="19" y1="12" y2="12"/>',
  alert:
    '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
};

const SVG_CACHE = new Map<IconName, string>();

function svgUri(name: IconName): string {
  const cached = SVG_CACHE.get(name);
  if (cached) {
    return cached;
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" ` +
    `fill="none" stroke="#000" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">` +
    `${PATHS[name]}</svg>`;
  const uri = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  SVG_CACHE.set(name, uri);
  return uri;
}

export function Icon(props: {
  name: IconName;
  size?: number;
  color?: IconColor;
  class?: string;
}) {
  return (
    <Image
      src={svgUri(props.name)}
      class={props.class}
      style={{
        pointerEvents: "none",
        width: props.size ?? 16,
        height: props.size ?? 16,
        tintColor: token(props.color ?? "foreground"),
      }}
    />
  );
}
