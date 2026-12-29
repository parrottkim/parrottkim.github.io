// 선언과 내장 함수 표기만 변환한다. 샘플링, 좌표 방향과 바인딩은 백엔드가 정한다.
export function glsl(source: string) {
  return source
    .replace(/fn (\w+)\(([^)]*)\) -> (\w+)/g, "$3 $1($2)")
    .replace(/(?:let |var )?(\w+): (\w+)/g, "$2 $1")
    .replace(/\bvec([234])f\b/g, "vec$1")
    .replaceAll("mat3x3f", "mat3")
    .replaceAll("f32", "float")
    .replaceAll("i32", "int")
    .replaceAll("u32", "uint")
    .replaceAll("atan2(", "atan(");
}
