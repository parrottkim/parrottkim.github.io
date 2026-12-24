// Application-owned frame callbacks only; liquid-gl owns its internal loop.
let nextId = 0;
let native: number | null = null;
const pending = new Map<number, FrameRequestCallback>();
function flush(now: number) {
  native = null;
  const ids = [...pending.keys()];
  for (const id of ids) {
    const callback = pending.get(id);
    if (!callback) continue;
    pending.delete(id);
    try { callback(now); } catch (error) { console.error("Effects frame failed", error); }
  }
  if (pending.size && native === null) native = requestAnimationFrame(flush);
}
export function requestEffectsFrame(callback: FrameRequestCallback): number {
  const id = ++nextId;
  pending.set(id, callback);
  if (native === null) native = requestAnimationFrame(flush);
  return id;
}
export function cancelEffectsFrame(id: number) {
  pending.delete(id);
  if (!pending.size && native !== null) {
    cancelAnimationFrame(native);
    native = null;
  }
}
