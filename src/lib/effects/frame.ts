let nextId = 0;
let flushing = false;
let animationFrame: number | null = null;
const renderQueue = new Map<number, FrameRequestCallback>();
const motionQueue = new Map<number, FrameRequestCallback>();

function runCallbacks(queue: Map<number, FrameRequestCallback>, now: number) {
  // 콜백이 같은 큐에 추가한 작업은 다음 프레임까지 남겨 둔다.
  const lastId = nextId;
  for (const [id, callback] of queue) {
    if (id > lastId) break;
    queue.delete(id);
    try {
      callback(now);
    } catch (error) {
      console.error("Effects frame failed", error);
    }
  }
}

function renderFrame(now: number) {
  // 렌더러가 렌즈 위치를 측정하기 전에 DOM 변환을 반영한다.
  flushing = true;
  runCallbacks(motionQueue, now);
  runCallbacks(renderQueue, now);
  flushing = false;
  animationFrame = null;
  if (renderQueue.size || motionQueue.size) {
    animationFrame = requestAnimationFrame(renderFrame);
  }
}

function enqueue(queue: Map<number, FrameRequestCallback>, callback: FrameRequestCallback) {
  const id = ++nextId;
  queue.set(id, callback);
  animationFrame ??= requestAnimationFrame(renderFrame);
  return id;
}

export function requestEffectsFrame(callback: FrameRequestCallback) {
  return enqueue(renderQueue, callback);
}

export function requestMotionFrame(callback: FrameRequestCallback) {
  return enqueue(motionQueue, callback);
}

export function cancelEffectsFrame(id: number) {
  renderQueue.delete(id);
  motionQueue.delete(id);
  if (!flushing && !motionQueue.size && !renderQueue.size && animationFrame !== null) {
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
  }
}
