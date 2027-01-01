import { Text } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { Icon, type IconColor, type IconName } from "./Icon";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

const VARIANT_BOX: Record<ButtonVariant, string> = {
  primary:
    "border border-primary-border bg-primary shadow-sm hover:bg-primary-hover active:bg-primary-hover active:scale-[0.98]",
  secondary:
    "border border-input bg-secondary hover:bg-secondary-hover hover:border-drop-border active:bg-muted active:scale-[0.98]",
  ghost:
    "border border-transparent bg-transparent hover:bg-muted active:bg-muted/80 active:scale-[0.98]",
  danger:
    "border border-transparent bg-transparent hover:bg-status-error-bg active:bg-status-error-bg/80 active:scale-[0.98]",
};

const VARIANT_TEXT: Record<ButtonVariant, string> = {
  primary: "text-primary-foreground",
  secondary: "text-secondary-foreground",
  ghost: "text-muted-foreground",
  danger: "text-destructive",
};

const VARIANT_ICON: Record<ButtonVariant, IconColor> = {
  primary: "primary-foreground",
  secondary: "secondary-foreground",
  ghost: "muted-foreground",
  danger: "destructive",
};

const SIZE_BOX: Record<ButtonSize, string> = {
  sm: "h-8 px-3 gap-1.5 rounded-md",
  md: "h-9 px-4 gap-2 rounded-(--radius)",
};

const SIZE_TEXT: Record<ButtonSize, string> = {
  sm: "text-xs font-semibold",
  md: "text-sm font-semibold",
};

export function Button(props: {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  class?: string;
  onPress: () => void;
}) {
  const variant = () => props.variant ?? "secondary";
  const size = () => props.size ?? "md";
  return (
    <BaseButton
      testID={props.testID}
      disabled={props.disabled || props.busy}
      busy={props.busy}
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      onPress={props.onPress}
      class={`flex-row items-center justify-center transition-all duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-55 ${SIZE_BOX[size()]} ${VARIANT_BOX[variant()]} ${props.class ?? ""}`}
    >
      <If when={props.icon}>
        {(icon) => (
          <Icon
            name={icon()}
            size={size() === "sm" ? 14 : 16}
            color={VARIANT_ICON[variant()]}
          />
        )}
      </If>
      <Text class={`${SIZE_TEXT[size()]} ${VARIANT_TEXT[variant()]}`}>
        {props.label}
      </Text>
    </BaseButton>
  );
}
