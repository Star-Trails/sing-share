import { Text, View } from "nsh";
import { currentWindow } from "nsh/desktop";
import { Badge } from "../ui/Badge";

export function TitleBar() {
  const win = currentWindow();
  const bar = () => win.titleBar();

  return (
    <View
      desktop={{ windowDrag: true }}
      style={{
        height: bar().height || 48,
        paddingLeft: bar().left + 20,
        paddingRight: bar().right + 20,
      }}
      class="flex-row items-center gap-2.5 border-b border-border bg-background"
    >
      <View
        accessibilityElementsHidden
        class="size-6 flex-row items-end justify-center gap-0.5 rounded-sm bg-primary p-1"
      >
        <View class="h-1.5 w-1 rounded-xs bg-primary-foreground" />
        <View class="h-3 w-1 rounded-xs bg-primary-foreground" />
        <View class="h-2.5 w-1 rounded-xs bg-primary-foreground" />
      </View>
      <Text class="text-sm font-semibold tracking-tight text-foreground">
        sing-share
      </Text>
      <View class="flex-1" />
      <Badge label="LOCAL" variant="neutral" />
    </View>
  );
}
