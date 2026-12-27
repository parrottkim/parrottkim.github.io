// A local clock runs from dawn (0) to moonrise (1). Only the travel direction
// reverses on a new sweep, so an interrupted transition retraces the same light.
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
    float t = localTime(0.46);
    float horizon = 1.0 - smoothstep(0.08, 0.62, ray.y);
    float cloud = smoothstep(0.25, 0.85, dot(day, vec3(0.21, 0.72, 0.07)));
    // Measure distance from the same world-space direction as the solar disk.
    // The inner glow blooms first, then scatters farther along the horizon.
    vec3 delta = ray - lightDirection;
    float d = length(delta);
    float bloom = sunsetBloom();
    float radius = mix(0.075, 0.62, bloom);
    float vertical = mix(2.6, 1.45, horizon);
    vec3 scatter = delta * vec3(1.0, vertical, 1.0) / radius;
    float warmth = bloom * exp(-dot(scatter, scatter));
    float blueHour = smoothstep(0.22, 0.76, t);
    float night = smoothstep(0.54, 1.0, t);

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

// Ambient light changes across the valley slowly. Direct sunlight retreats
// uphill, leaving a short warm interval on exposed rock before moonlight.
export const terrainLighting = /* glsl */ `
  float t = localTime(0.32);
  float altitude = smoothstep(0.03, 0.94, terrainExposure.x);
  float exposure = smoothstep(-0.45, 0.65, terrainExposure.y);
  float sunset = 0.24 + 0.38 * altitude + 0.12 * exposure;
  float daylight = 1.0 - smoothstep(sunset - 0.16, sunset + 0.10, t);
  float alpenglow = smoothstep(sunset - 0.24, sunset - 0.04, t)
                  * (1.0 - smoothstep(sunset - 0.04, sunset + 0.13, t))
                  * altitude * (0.35 + 0.65 * exposure);
  float moonlight = smoothstep(0.54, 0.98, t);
  terrainNight = smoothstep(0.06 + 0.12 * altitude, 0.86 + 0.12 * altitude, t);
`;

// Apply only to the shadowed sun, before the fill light is evaluated.
// Use mesh normals so fine snow texture doesn't produce sparkling edges.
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
