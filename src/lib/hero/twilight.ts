// 새벽 0부터 월출 1까지의 시계에서 진행 방향만 바꿔 중단 시에도 빛이 이어진다.
export const twilightClock = /* glsl */ `
  uniform float progress, sweep, viewportWidth;
  float sunsetBloom() {
    return smoothstep(0.04, 0.46, progress)
         * (1.0 - smoothstep(0.46, 0.96, progress));
  }
  float localTime(float travel) {
    float x = gl_FragCoord.x / viewportWidth;
    float delay = travel * (0.5 + sweep * (0.5 - x));
    return clamp((progress - delay) / (1.0 - travel), 0.0, 1.0);
  }
`;

export const atmosphere = /* glsl */ `
  vec3 skyColor(vec3 day, vec3 ray) {
    float t = localTime(0.30);
    float horizon = 1.0 - smoothstep(0.08, 0.62, ray.y);
    float cloud = smoothstep(0.25, 0.85, dot(day, vec3(0.21, 0.72, 0.07)));
    // 태양 원반과 같은 월드 방향에서 거리를 측정한다.
    vec3 delta = ray - lightDirection;
    float d = length(delta);
    float bloom = sunsetBloom();
    float radius = mix(0.075, 0.62, bloom);
    float vertical = mix(2.6, 1.45, horizon);
    vec3 scatter = delta * vec3(1.0, vertical, 1.0) / radius;
    float warmth = bloom * exp(-dot(scatter, scatter));
    float blueHour = smoothstep(0.16, 0.78, t);
    float night = smoothstep(0.50, 1.0, t);

    vec3 sunset = day * mix(vec3(0.78, 0.52, 0.75), vec3(1.5, 0.46, 0.2), horizon);
    vec3 color = mix(day, day * vec3(0.15, 0.19, 0.44), blueHour);
    color = mix(color, day * vec3(0.025, 0.05, 0.12), night);

    color = mix(color, sunset, warmth * (0.55 + 0.45 * cloud));

    float halo = 0.45 * exp(-9.0 * d) + 0.35 * exp(-42.0 * d);
    vec3 glow = mix(vec3(1.0, 0.74, 0.51), vec3(0.12, 0.22, 0.44), blueHour);
    color = mix(color, glow, halo);
    color += vec3(0.74, 0.19, 0.045) * bloom * exp(-7.0 * d);
    float disk = 1.0 - smoothstep(0.014, 0.016 + fwidth(d), d);
    vec3 diskColor = mix(vec3(1.0, 0.98, 0.89), vec3(0.74, 0.86, 1.0), blueHour);
    return mix(color, diskColor, disk);
  }
`;

// 직사광이 산 위로 물러나면서 달빛이 닿기 직전에 바위가 잠시 따뜻해진다.
export const terrainLighting = /* glsl */ `
  // 화면 좌우 위치 대신 지형의 높이와 사면 방향으로 그늘이 드는 순서를 정한다.
  float t = progress;
  float altitude = smoothstep(0.03, 0.94, terrainExposure.x);
  float exposure = smoothstep(-0.45, 0.65, terrainExposure.y);
  float sunset = 0.22 + 0.30 * altitude + 0.10 * exposure;
  float daylight = 1.0 - smoothstep(sunset - 0.21, sunset + 0.16, t);
  float alpenglow = smoothstep(sunset - 0.28, sunset - 0.04, t)
                  * (1.0 - smoothstep(sunset - 0.04, sunset + 0.19, t))
                  * altitude * (0.35 + 0.65 * exposure);
  float moonlight = smoothstep(0.62 - 0.09 * altitude, 1.0 - 0.09 * altitude, t);
  terrainNight = smoothstep(0.08, 0.82, t - 0.16 * altitude);
  // 그늘진 설원은 하늘의 푸른빛을 받고 높은 능선에는 잔광이 남는다.
  float shade = (1.0 - daylight) * (1.0 - moonlight);
  terrainTint = mix(vec3(1.0), vec3(0.55, 0.70, 1.0), shade);
  terrainTint = mix(terrainTint, vec3(1.55, 0.78, 0.55), alpenglow);
`;

// 보조광 계산 전 그림자가 있는 태양광에만 적용한다.
// 눈 표면의 미세한 결이 반짝이지 않도록 메시 법선을 쓴다.
export const ridgeBacklight = /* glsl */ `
  #if UNROLLED_LOOP_INDEX == 0
    float facing = abs(dot(normalize(vNormal), geometryViewDir));
    float rim = 1.0 - smoothstep(0.0, 0.32, facing);
    float alignment = smoothstep(0.78, 0.995, dot(-geometryViewDir, directLight.direction));
    float ridge = smoothstep(0.18, 0.68, terrainExposure.x);
    float strength = (0.38 + 0.95 * sunsetBloom()) * (1.0 - moonlight);
    reflectedLight.directSpecular += directLight.color * rim * rim * ridge * alignment * strength;
  #endif
`;
