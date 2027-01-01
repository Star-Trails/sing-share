import { Text, View } from "nsh";
import { isBusy, isDragOver, openFromDialog } from "../store";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Surface } from "../ui/Surface";

export function DropZone() {
  return (
    <Surface
      variant="dropzone"
      active={isDragOver()}
      class="min-h-[430px] flex-1 items-center justify-center gap-3 px-7 py-12"
    >
      <View class="mb-2 size-12 items-center justify-center rounded-lg bg-accent">
        <Icon name="file-json" size={26} color="primary" />
      </View>
      <Text role="header" class="text-xl font-semibold tracking-tight text-foreground">
        Drop a sing-box config here
      </Text>
      <Text class="text-sm text-subtle-foreground">or</Text>
      <View class="pt-1">
        <Button
          testID="choose-config"
          label={isBusy() ? "Opening…" : "Choose Config"}
          variant="primary"
          size="md"
          busy={isBusy()}
          onPress={openFromDialog}
        />
      </View>
      <Text class="pt-2 text-xs text-subtle-foreground">
        JSON files only · processed locally
      </Text>
    </Surface>
  );
}
