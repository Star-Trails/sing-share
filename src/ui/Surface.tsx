import type { JSX } from "nsh";
import { View } from "nsh";

export function Surface(props: {
  variant?: "card" | "dropzone";
  active?: boolean;
  class?: string;
  children?: JSX.Element;
}) {
  const isDropzone = () => props.variant === "dropzone";
  return (
    <View
      class={`transition-colors duration-150 motion-reduce:transition-none ${
        isDropzone()
          ? props.active
            ? "rounded-lg border border-dashed border-primary bg-drop-active"
            : "rounded-lg border border-dashed border-drop-border bg-surface-subtle"
          : "rounded-lg border border-border bg-card shadow-sm"
      } ${props.class ?? ""}`}
    >
      {props.children}
    </View>
  );
}
