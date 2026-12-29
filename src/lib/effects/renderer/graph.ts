import type { Backend, Params, Target } from "./backends/types.ts";
import type { Scene } from "../liquid-transition/motion/transition-scene.ts";

// 전환이 중단되어도 타깃 소유권을 교체한다. 마지막 출력은 다음 커밋까지
// 변경하지 않으며 프레임버퍼 읽기나 복사를 하지 않는다.
export class RenderGraph {
  previous: Target = 0;
  next: Target = 1;
  mixed: Target = 2;
  visible: Target = 1;

  freeze() {
    this.previous = this.visible;
    const targets: Target[] = [0, 1, 2];
    const freeTargets = targets.filter((target) => target !== this.previous);
    this.next = freeTargets[0];
    this.mixed = freeTargets[1];
  }

  present(backend: Backend, controls: Params, dpr: number, motion?: Scene, waiting = false) {
    let output = waiting ? this.previous : this.next;
    if (motion) {
      const { previous, next, mixed } = this;
      backend.transition(
        motion.reveal ? previous : next,
        motion.reveal ? next : previous,
        mixed,
        motion,
        dpr,
      );
      output = mixed;
    }
    backend.composite(output, controls);
    this.visible = output;
  }
}

// 타깃은 라우트가 아닌 렌더러 소유다. 필요할 때만 할당하여 정적 페이지와
// 모션 감소 설정에서는 전체 크기 텍스처 하나만 사용한다.
export class TargetPool<T> {
  private slots = new Map<Target, T>();
  private width = 0;
  private height = 0;
  private create: (width: number, height: number) => T;
  private destroy: (target: T) => void;

  constructor(create: (width: number, height: number) => T, destroy: (target: T) => void) {
    this.create = create;
    this.destroy = destroy;
  }

  resize(width: number, height: number) {
    if (width === this.width && height === this.height) return;
    this.dispose();
    this.width = width;
    this.height = height;
  }

  get(slot: Target) {
    const existing = this.slots.get(slot);
    if (existing !== undefined) return existing;
    if (!this.width || !this.height) {
      throw Error("No viewport");
    }
    const target = this.create(this.width, this.height);
    this.slots.set(slot, target);
    return target;
  }

  dispose() {
    this.slots.forEach(this.destroy);
    this.slots.clear();
    this.width = 0;
    this.height = 0;
  }
}
