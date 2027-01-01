import { Text, View } from "nsh";
import { Icon } from "./Icon";

export function Banner(props: {
  variant: "error" | "success";
  message: string;
}) {
  const isError = () => props.variant === "error";
  return (
    <View
      selectable
      role={isError() ? "alert" : "status"}
      class={`flex-row items-center gap-2 rounded-md border px-3 py-2 ${
        isError()
          ? "border-status-error-border bg-status-error-bg"
          : "border-status-success-border bg-status-success-bg"
      }`}
    >
      <Icon
        name={isError() ? "alert" : "check"}
        size={14}
        color={isError() ? "destructive" : "status-success-foreground"}
      />
      <Text
        class={`flex-1 text-xs ${
          isError() ? "text-destructive" : "text-status-success-foreground"
        }`}
      >
        {props.message}
      </Text>
    </View>
  );
}
