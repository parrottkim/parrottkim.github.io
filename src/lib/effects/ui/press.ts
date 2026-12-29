import { requestMotionFrame, cancelEffectsFrame } from "../frame.ts";
import { springs, stepSpring } from "./spring-motion.ts";

export function press(node: HTMLElement) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const isLiquidButton = node.classList.contains("liquid-button");
  let state = { position: 0, velocity: 0 };
  let pressed = false;
  let pointerId: number | undefined;
  const keys = new Set<string>();
  let frame = 0;
  let lastTime = 0;

  function applyScale(amount: number) {
    // 긴 버튼을 눌러도 좌우로 줄어드는 폭은 12px 이내로 제한한다.
    const horizontal = isLiquidButton ? Math.min(0.055, 12 / Math.max(1, node.offsetWidth)) : 0.085;
    const vertical = isLiquidButton ? 0.09 : 0.085;
    const scaleX = 1 - amount * horizontal;
    const scaleY = 1 - amount * vertical;

    node.style.scale = amount ? `${scaleX} ${scaleY}` : "";
    node.dispatchEvent(new CustomEvent("glassmotion", { bubbles: true, detail: isLiquidButton }));
  }

  function animate(now: number) {
    frame = 0;
    const spring = pressed ? springs.press : springs.release;
    const target = Number(pressed);
    state = stepSpring(state, target, (now - lastTime) / 1000, spring);
    lastTime = now;
    applyScale(state.position);
    if (state.velocity || state.position !== target) {
      frame = requestMotionFrame(animate);
    }
  }

  function setPressed(isPressed: boolean) {
    if (reduced.matches || isPressed === pressed) return;
    pressed = isPressed;
    if (frame) return;

    lastTime = performance.now();
    // 한 프레임보다 짧은 탭도 눌림이 보이도록 초기 속도를 준다.
    if (isPressed) {
      state.velocity = Math.max(9, state.velocity);
    }
    frame = requestMotionFrame(animate);
  }

  function reset() {
    cancelEffectsFrame(frame);
    frame = 0;
    pointerId = undefined;
    keys.clear();
    pressed = false;
    state = { position: 0, velocity: 0 };
    applyScale(0);
  }

  function release() {
    pointerId = undefined;
    keys.clear();
    setPressed(false);
  }

  function handlePointerUp(event: PointerEvent) {
    if (pointerId !== event.pointerId) return;
    pointerId = undefined;
    setPressed(keys.size > 0);
  }

  function handlePointerDown(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || pointerId !== undefined) return;
    pointerId = event.pointerId;
    setPressed(true);
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" && !(event.key === " " && node.tagName === "BUTTON")) return;
    keys.add(event.key);
    setPressed(true);
  }

  function handleKeyUp(event: KeyboardEvent) {
    if (!keys.delete(event.key)) return;
    setPressed(pointerId !== undefined || keys.size > 0);
  }

  node.addEventListener("pointerdown", handlePointerDown, options);
  node.addEventListener("keydown", handleKeyDown, options);
  node.addEventListener("keyup", handleKeyUp, options);
  node.addEventListener("blur", release, options);
  window.addEventListener("pointerup", handlePointerUp, options);
  window.addEventListener("pointercancel", handlePointerUp, options);
  window.addEventListener("blur", release, options);
  reduced.addEventListener("change", reset, options);

  return () => {
    controller.abort();
    cancelEffectsFrame(frame);
    node.style.scale = "";
  };
}
