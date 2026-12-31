# Measure the speed of Jastri

`npm run tauri dev` prints slow actions and steps to the console of the window. Open it with Ctrl+Shift+I, or with Cmd+Option+I on macOS.

```
profile step="read JSON" ms=41.8
profile action=keydown+input total_ms=64 wait_ms=4 code_ms=32 draw_ms=27
```

An action is timed from the key press or click until its result is on screen. Actions under 16 ms are not printed.

Development is slower than the release. For the speed of the release, build a copy that keeps the timers and the console:

```bash
npm run profile
```

It writes `src-tauri/target/release/jastri-profile`, which is only for measuring. The release build has none of this code.
