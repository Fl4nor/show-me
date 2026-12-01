// ELK's bundled worker expects these browser globals even in synchronous mode.
// The renderer never runs the worker's queued callbacks.
Object.assign(globalThis, {
  global: globalThis,
  __require: undefined,
  console: { log() {}, warn() {}, error() {} },
  setTimeout() { return 0; },
  clearTimeout() {},
  atob(text: string) {
    const bytes = Uint8Array.fromBase64(text);
    let decoded = "";
    for (let i = 0; i < bytes.length; i += 8192) {
      decoded += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    return decoded;
  },
});
