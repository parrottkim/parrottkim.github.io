const keys = [
  "--background",
  "--border",
  "--muted",
  "--foreground",
  "--glass-button-label",
  "--glass-header-label",
];

const themeDuration = 420;
const inkThreshold = 0.56;

// 테마가 도중에 바뀌어도 같은 색을 거치도록 하늘의 절대 위상을 사용한다.
function glassInk(night: number, hero: boolean) {
  // 긴 황혼에도 버튼 문구가 중간 회색에 머무는 시간은 짧게 유지한다.
  const fade = hero ? (night - 0.51) / 0.1 : (night - 0.25) / 0.58;
  const progress = Math.max(0, Math.min(1, fade));
  return progress * progress * (3 - 2 * progress);
}

export function readColor(css: CSSStyleDeclaration, key: string) {
  const raw = css.getPropertyValue(key).trim().slice(1);
  const hex = raw.length === 3 ? [...raw].map((channel) => channel + channel).join("") : raw;
  return [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16));
}

function readPalette(root: HTMLElement) {
  const css = getComputedStyle(root);
  return keys.map((key) => readColor(css, key));
}

export class MaterialTheme {
  private root = document.documentElement;
  private dark = Number(this.root.dataset.theme === "dark");
  private palette = readPalette(this.root);
  private start = this.palette;
  private end = this.palette;
  private elapsed = 1;
  private from = this.dark;
  night = this.dark;

  get moving() {
    return this.elapsed < 1;
  }

  clear() {
    for (const key of keys) {
      this.root.style.removeProperty(key);
    }
    this.root.style.removeProperty("--glass-icon");
  }

  advance(deltaTime: number, reduced: boolean, sky?: number) {
    const target = Number(this.root.dataset.theme === "dark");
    if (target !== this.dark) {
      this.clear();
      this.dark = target;
      this.start = this.palette;
      this.end = readPalette(this.root);
      this.from = this.night;
      this.elapsed = 0;
    }

    if (!this.moving) return false;

    // 홈에서는 하늘의 밝기를 따라가고 다른 페이지에서는 시간으로 계산한다.
    const span = target - this.from;
    if (reduced || span === 0) {
      this.elapsed = 1;
    } else if (sky !== undefined) {
      this.elapsed = Math.min(1, Math.max(0, (sky - this.from) / span));
    } else {
      this.elapsed = Math.min(1, this.elapsed + deltaTime / themeDuration);
    }

    const hero = sky !== undefined;
    const previousInk = glassInk(this.night, hero);
    const progress = this.elapsed;
    const blend = sky === undefined ? progress * progress * (3 - 2 * progress) : progress;
    this.night = this.from + span * blend;

    if (!this.moving) {
      this.clear();
      this.palette = this.end;
      return true;
    }

    const ink = glassInk(this.night, hero);
    const startInk = glassInk(this.from, hero);
    const labelBlend = target === startInk ? 1 : (ink - startInk) / (target - startInk);
    this.root.style.setProperty("--glass-icon", String(ink));

    // 본문은 대비가 낮아지는 중간색을 건너뛴다.
    this.palette = this.start.map((color, index) => {
      const key = keys[index];
      let amount = blend;
      if (key.startsWith("--glass-")) {
        amount = labelBlend;
      } else if (key === "--foreground") {
        const dark = this.night >= inkThreshold;
        amount = Number(dark === Boolean(target));
      }

      const end = this.end[index];
      const mixed = color.map((channel, i) => Math.round(channel + (end[i] - channel) * amount));
      const hex = mixed.map((value) => value.toString(16).padStart(2, "0")).join("");
      this.root.style.setProperty(key, "#" + hex);
      return mixed;
    });

    return previousInk !== ink;
  }
}
