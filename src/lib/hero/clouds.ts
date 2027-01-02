// 모든 구름층이 원본 스카이박스의 색과 윤곽을 공유한다.
export const cloudLayers = /* glsl */ `
  const float cloudOpacity = 0.78;

  vec3 cloudBand(vec2 uv) {
    // 원본에 포함된 플레어를 같은 높이의 맑은 하늘로 대체한다.
    float keep = smoothstep(0.14, 0.21, abs(fract(uv.x) - 0.64));
    vec3 clearSky = textureLod(clouds, vec2(0.83, uv.y), 2.4).rgb;
    return mix(clearSky, textureLod(clouds, uv, 2.4).rgb, keep);
  }

  vec3 overlayCloud(vec3 sky, vec2 uv, float strength) {
    vec3 cloud = cloudBand(uv);
    float density = smoothstep(0.04, 0.32, cloud.r - 0.55 * cloud.b);
    return mix(sky, cloud, strength * density * smoothstep(0.50, 0.57, uv.y));
  }

  vec3 cloudSky(float longitude, float height) {
    float u = longitude + 0.472;
    float y = 0.5 + 1.2 * height;
    vec3 clearSky = textureLod(clouds, vec2(0.83, y), 2.4).rgb;
    vec3 sky = cloudBand(vec2(u, y));

    // 정면은 유지하고 뒤쪽에서만 층의 높이와 간격을 달리한다.
    // 경도에 고정된 배치이므로 이동 중 윤곽이 변하지 않는다.
    float rear = smoothstep(0.17, 0.25, abs(fract(longitude + 0.5) - 0.5));
    float x = fract(longitude);
    if (rear > 0.0) {
      // 높이 솟는 구름과 낮고 넓은 구름이 번갈아 지나간다.
      sky = overlayCloud(sky, vec2(1.65 * x - 0.23, 0.49 + 1.32 * height), 0.72 * rear);
      sky = overlayCloud(sky, vec2(0.97 - 2.35 * x, 0.47 + 2.76 * height), 0.51 * rear);
    }
    vec2 upper = vec2(3.0 * u + 0.44, 0.44 + 2.1 * height);
    upper.y += rear * (0.16 * x - 0.09);
    sky = overlayCloud(sky, upper, 0.58);
    return mix(clearSky, sky, cloudOpacity);
  }
`;
