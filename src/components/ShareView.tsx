import { Text, View } from "nsh";
import { formatBytes, type ShareProfile } from "../lib/profile";
import { MAX_FPS, MAX_SLICE_SIZE, MIN_FPS, MIN_SLICE_SIZE } from "../lib/qrs";
import {
  clearProfile,
  fps,
  isSaving,
  paused,
  reportQrsError,
  saveActiveBpf,
  setFps,
  setSliceCount,
  setSliceSize,
  sliceCount,
  sliceSize,
  togglePaused,
} from "../store";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { NumberField } from "../ui/NumberField";
import { QRCanvas } from "./QRCanvas";

export function ShareView(props: { profile: ShareProfile }) {
  const isSingleFrame = () => sliceCount() <= 1;
  const badgeLabel = () => {
    if (isSingleFrame()) {
      return "SINGLE";
    }
    return paused() ? "PAUSED" : "LIVE";
  };
  const badgeVariant = () => {
    if (isSingleFrame() || paused()) {
      return "paused" as const;
    }
    return "live" as const;
  };
  const metaLine = () => {
    const count = sliceCount();
    const sliceLabel = count === 1 ? "1 slice" : `${count} slices`;
    return `${props.profile.filename} · ${formatBytes(props.profile.size)} BPF · ${sliceLabel}`;
  };

  return (
    <View testID="active-share" class="flex-1 items-center gap-4">
      <View class="w-full flex-row items-start justify-between gap-3">
        <View class="min-w-0 flex-1 gap-0.5">
          <Text
            testID="profile-name"
            role="header"
            class="truncate text-xl font-semibold tracking-tight text-foreground"
          >
            {props.profile.name}
          </Text>
          <Text class="truncate text-xs text-muted-foreground">{metaLine()}</Text>
        </View>
        <Badge
          label={badgeLabel()}
          variant={badgeVariant()}
          dot={!isSingleFrame() && !paused()}
        />
      </View>

      <View class="w-full flex-1 items-center justify-center py-1">
        <QRCanvas
          bpfBytes={props.profile.bpfBytes}
          filename={`${props.profile.name}.bpf`}
          fps={fps()}
          sliceSize={sliceSize()}
          paused={paused()}
          onSliceCount={setSliceCount}
          onError={reportQrsError}
        />
      </View>

      <Text class="text-xs text-muted-foreground">
        {isSingleFrame()
          ? "Single-frame QRS · scan once to import"
          : "Scan continuously until transfer completes"}
      </Text>

      <View class="w-full gap-3.5">
        <View class="flex-row items-center justify-between gap-2">
          <View class="flex-row items-center gap-2">
            <Button
              testID="save-bpf"
              label={isSaving() ? "Saving…" : "Save BPF"}
              variant="secondary"
              size="md"
              icon="download"
              busy={isSaving()}
              onPress={() => void saveActiveBpf()}
            />
            <If when={!isSingleFrame()}>
              <Button
                testID="toggle-pause"
                label={paused() ? "Resume" : "Pause"}
                variant="ghost"
                size="md"
                icon={paused() ? "play" : "pause"}
                onPress={togglePaused}
              />
            </If>
          </View>
          <Button
            testID="stop-share"
            label="Stop"
            variant="danger"
            size="md"
            icon="square"
            onPress={clearProfile}
          />
        </View>

        <View class="flex-row items-center justify-between gap-3 border-t border-border pt-3.5">
          <NumberField
            testID="fps-input"
            label="FPS"
            value={fps()}
            min={MIN_FPS}
            max={MAX_FPS}
            step={1}
            onChange={setFps}
          />
          <NumberField
            testID="slice-size-input"
            label="Slice Size"
            value={sliceSize()}
            min={MIN_SLICE_SIZE}
            max={MAX_SLICE_SIZE}
            step={50}
            suffix="B"
            onChange={setSliceSize}
          />
        </View>
      </View>
    </View>
  );
}
