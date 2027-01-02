export const curvature = 0.6;
export const spacing = 1.05;
export const perspective = 1200;
export const projectCount = 7;

export function galleryPose(offset: number, width: number) {
  const angle = offset * curvature * 0.72;
  const radius = width * spacing / (curvature * 0.72);
  return { x: radius * Math.sin(angle), z: radius * (Math.cos(angle) - 1), angle };
}
