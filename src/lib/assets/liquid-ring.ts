import liquidRing from "#lib/assets/liquid-ring.svg?raw";

// 정적 로고와 링 마스크가 같은 윤곽을 사용한다.
const path = liquidRing.match(/<path\b[^>]*\sd="([^"]+)"/)?.[1];
if (!path) {
  throw new Error("Missing liquid ring path");
}
export const ringPath = path;
