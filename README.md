# sing-share

`sing-share` converts a local sing-box JSON configuration into a local-profile BPF payload and streams it as animated QRS fountain-code QR frames in a native desktop window.

```text
sing-box JSON → BPF → QRS/Luby fountain stream → Canvas QR
```

Everything stays in process. The application does not upload profiles, open network connections, or spawn subprocesses.

## Use

- Start `sing-share`, then choose or drop a `.json` configuration, or open one from your file manager.
- Start with a file directly: `sing-share path/to/config.json`.
- Scan continuously with sing-box or another QRS-compatible scanner until transfer completes. Single-slice payloads display a static frame.
- **Pause / Resume** pauses or resumes multi-slice playback.
- **Save BPF** writes the exact bytes carried by the active QR stream.
- **Stop** stops frame generation and clears the active buffers.

FPS is adjustable from `1` to `60` (default `10`). Slice size is adjustable from `100` to `1500` bytes (default `500`).

## Architecture

- Built in TypeScript/TSX on [Native Shell (NSH)](https://nsh.dev). QR frames render on `<Canvas>` with `uqr` (error correction level `L`, 4-module quiet zone).
- BPF encoding tracks [`experimental/libbox/profile_import.go`](https://github.com/SagerNet/sing-box/blob/testing/experimental/libbox/profile_import.go) (`0x03 0x01` followed by a gzip-compressed local profile).
- QRS framing uses ASCII-escaped JSON file metadata, zlib deflate compression, IEEE CRC-32 checksums, a Robust Soliton degree distribution capped at 32, and the `https://qrss.netlify.app/#` payload prefix.

## Build

Prerequisites:

- [NSH CLI](https://nsh.dev) `>= 0.12`
- [pnpm](https://pnpm.io)

Install dependencies and run or package:

```sh
pnpm install --frozen-lockfile
nsh run
nsh package --target windows   # or macos / linux
```

## Verification

```sh
nsh check
nsh build
nsh test
```

The test suite covers BPF wire encoding and validation, ASCII metadata round-trips for non-ASCII filenames, QRS single-frame and multi-slice decoding, and headless UI flows.

## Security

- `nsh.json` declares no `network`, `process`, or `fs.write` capabilities; `FileDialog.saveFile` grants write access only to the path chosen in the save dialog.
- Active JSON, intermediate compression, and QRS slice buffers are zeroed when sharing stops, is replaced, or exits.

## License

MIT
