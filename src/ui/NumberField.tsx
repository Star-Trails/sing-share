import { Text, View } from "nsh";
import { NumberInput } from "nsh/base";
import { Icon } from "./Icon";

export function NumberField(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  testID?: string;
  onChange: (value: number) => void;
}) {
  const clamp = (raw: number | null) => {
    if (raw === null || !Number.isFinite(raw)) {
      return;
    }
    const clamped = Math.min(props.max, Math.max(props.min, Math.round(raw)));
    props.onChange(clamped);
  };

  return (
    <View class="flex-row items-center gap-2.5">
      <Text class="text-xs font-semibold tracking-wide text-muted-foreground">
        {props.label}
      </Text>
      <NumberInput
        testID={props.testID}
        value={props.value}
        min={props.min}
        max={props.max}
        step={props.step}
        accessibilityLabel={props.label}
        onChange={({ value }) => clamp(value)}
        class="h-8 flex-row items-center overflow-hidden rounded-md border border-input bg-card focus-within:outline-2 focus-within:outline-ring"
        inputClass="w-14 px-1.5 text-center text-xs font-semibold text-foreground tabular-nums"
        decrementButtonClass="h-8 w-7 items-center justify-center border-r border-border transition-colors duration-150 motion-reduce:transition-none enabled:hover:bg-muted active:bg-muted/80 disabled:opacity-35"
        incrementButtonClass="h-8 w-7 items-center justify-center border-l border-border transition-colors duration-150 motion-reduce:transition-none enabled:hover:bg-muted active:bg-muted/80 disabled:opacity-35"
        decrementButton={<Icon name="minus" size={12} color="muted-foreground" />}
        incrementButton={<Icon name="plus" size={12} color="muted-foreground" />}
        suffix={
          props.suffix ? (
            <Text class="pr-1.5 text-xs text-subtle-foreground">{props.suffix}</Text>
          ) : undefined
        }
      />
    </View>
  );
}
