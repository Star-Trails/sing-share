import { cleanup, effect, keymap, mount, platform, Scroll, Text, View } from "nsh";
import { Application, isAvailable, Menu, Window } from "nsh/desktop";
import { resolve } from "path";
import { DropZone } from "./src/components/DropZone";
import { ShareView } from "./src/components/ShareView";
import { TitleBar } from "./src/components/TitleBar";
import { resolveDroppedConfigPath } from "./src/lib/profile";
import {
  activeProfile,
  clearProfile,
  errorMessage,
  isDragOver,
  loadFromPath,
  openFromDialog,
  saveActiveBpf,
  setDragOver,
  sliceCount,
  statusMessage,
  togglePaused,
} from "./src/store";
import { Banner } from "./src/ui/Banner";

function openLaunchArguments(args: string[], cwd: string): void {
  const candidate = args.find((arg) => arg.length > 0 && !arg.startsWith("-"));
  if (!candidate) {
    return;
  }
  const resolved = cwd ? resolve(cwd, candidate) : candidate;
  loadFromPath(resolved);
}

function setupDesktopIntegration(): void {
  if (!isAvailable) {
    return;
  }

  const isMac = platform.os === "macos";
  effect(() => {
    const hasProfile = !!activeProfile();
    const canPause = hasProfile && sliceCount() > 1;
    Menu.setApplicationMenu([
      ...(isMac
        ? [
            {
              label: "sing-share",
              submenu: [
                { role: "about" as const },
                { type: "separator" as const },
                { role: "hide" as const },
                { role: "hideOthers" as const },
                { role: "showAll" as const },
                { type: "separator" as const },
                { role: "quit" as const },
              ],
            },
          ]
        : []),
      {
        label: "File",
        submenu: [
          {
            label: "Open Config…",
            shortcut: "mod+o",
            onSelect: openFromDialog,
          },
          {
            label: "Save BPF…",
            shortcut: "mod+s",
            disabled: !hasProfile,
            onSelect: () => void saveActiveBpf(),
          },
          { type: "separator" },
          {
            label: "Stop Sharing",
            shortcut: "escape",
            disabled: !hasProfile,
            onSelect: clearProfile,
          },
          ...(!isMac ? [{ type: "separator" as const }, { role: "quit" as const }] : []),
        ],
      },
      {
        label: "Edit",
        submenu: [
          { role: "undo" },
          { role: "redo" },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "selectAll" },
        ],
      },
      {
        label: "View",
        submenu: [
          {
            label: "Pause / Resume",
            shortcut: "mod+p",
            disabled: !canPause,
            onSelect: togglePaused,
          },
        ],
      },
      {
        label: "Window",
        submenu: [{ role: "minimize" }, { role: "close" }],
      },
    ]);
  });

  const initial = Application.launch();
  openLaunchArguments(initial.args, initial.cwd);

  const stopOpenFiles = Application.on("openFiles", ({ paths }) => {
    const first = paths.find((entry) => entry.toLowerCase().endsWith(".json")) ?? paths[0];
    if (first) {
      loadFromPath(first);
    }
  });
  const stopSecondInstance = Application.on("secondInstance", ({ args, cwd }) => {
    openLaunchArguments(args, cwd);
  });
  const stopQuit = Application.on("quit", () => {
    clearProfile();
  });

  cleanup(() => {
    stopOpenFiles();
    stopSecondInstance();
    stopQuit();
  });
}

export function SingShareApp() {
  keymap.bind("mod+o", openFromDialog);
  keymap.bind("mod+s", () => {
    if (activeProfile()) {
      void saveActiveBpf();
    }
  });
  keymap.bind("mod+p", togglePaused);
  keymap.bind("escape", () => {
    if (activeProfile()) {
      clearProfile();
    }
  });

  setupDesktopIntegration();

  return (
    <View
      testID="drop-root"
      onFileDragEnter={() => setDragOver(true)}
      onFileDragLeave={() => setDragOver(false)}
      onFileDrop={(event) => {
        setDragOver(false);
        const dropped = resolveDroppedConfigPath(event.uris);
        if (dropped) {
          loadFromPath(dropped);
        }
      }}
      class="relative flex-1 bg-background"
    >
      <TitleBar />

      <Scroll class="flex-1" contentClass="grow px-6 py-5 gap-3">
        <If when={activeProfile()} else={<DropZone />}>
          {(profile) => <ShareView profile={profile()} />}
        </If>

        <If when={errorMessage()}>
          {(message) => <Banner variant="error" message={message()} />}
        </If>
        <If when={!errorMessage() && statusMessage()}>
          <Banner variant="success" message={statusMessage()} />
        </If>
      </Scroll>

      <If when={activeProfile() && isDragOver()}>
        <View
          style={{ pointerEvents: "none" }}
          class="absolute inset-x-0 bottom-9 top-12 items-center justify-center bg-drop-active/95 transition-colors duration-150 motion-reduce:transition-none"
        >
          <Text class="text-base font-semibold text-primary">
            Drop to replace profile
          </Text>
        </View>
      </If>

      <View class="h-9 flex-row items-center justify-between border-t border-border px-6">
        <Text class="text-[11px] text-subtle-foreground">
          No uploads. No telemetry.
        </Text>
        <Text class="text-[11px] text-subtle-foreground">
          QRS fountain transfer
        </Text>
      </View>
    </View>
  );
}

mount(() => (
  <Window
    id="main"
    title="sing-share"
    defaultSize={{ width: 560, height: 740 }}
    minSize={{ width: 480, height: 640 }}
  >
    <SingShareApp />
  </Window>
));
