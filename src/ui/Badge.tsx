import { Text, View } from "nsh";

export type BadgeVariant = "neutral" | "live" | "paused";

const BOX_STYLES: Record<BadgeVariant, string> = {
  neutral: "border-input bg-transparent",
  live: "border-status-live-border bg-status-live-bg",
  paused: "border-status-paused-border bg-status-paused-bg",
};

const TEXT_STYLES: Record<BadgeVariant, string> = {
  neutral: "text-muted-foreground",
  live: "text-status-live-foreground",
  paused: "text-status-paused-foreground",
};

export function Badge(props: {
  label: string;
  variant?: BadgeVariant;
  dot?: boolean;
}) {
  const variant = () => props.variant ?? "neutral";
  return (
    <View
      class={`flex-row items-center gap-1.5 rounded-sm border px-2 py-0.5 ${BOX_STYLES[variant()]}`}
    >
      <If when={props.dot}>
        <View
          class={`size-1.5 rounded-full ${variant() === "live" ? "bg-status-live" : "bg-muted-foreground"}`}
        />
      </If>
      <Text class={`text-[10px] font-bold tracking-widest ${TEXT_STYLES[variant()]}`}>
        {props.label}
      </Text>
    </View>
  );
}
