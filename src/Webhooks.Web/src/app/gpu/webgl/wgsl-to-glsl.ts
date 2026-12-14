interface TypedName {
  name: string;
  type: string;
  attribute?: { kind: 'builtin' | 'location'; value: string };
}

const GLSL_PRELUDE = [
  '#version 300 es',
  'precision highp float;',
  'precision highp int;',
  'precision highp sampler2D;',
  ...['float', 'vec2', 'vec3', 'vec4'].map(
    (type) =>
      `${type} select(${type} whenFalse, ${type} whenTrue, bool condition) { return condition ? whenTrue : whenFalse; }`,
  ),
].join('\n');

const GLSL_TYPE_NAMES: Record<string, string> = {
  f32: 'float',
  i32: 'int',
  u32: 'uint',
  vec2f: 'vec2',
  vec3f: 'vec3',
  vec4f: 'vec4',
  vec2i: 'ivec2',
  mat4x4f: 'mat4',
};

const BUILTIN_INPUTS: Record<string, string> = {
  vertex_index: 'uint(gl_VertexID)',
  instance_index: 'uint(gl_InstanceID)',
  position: 'gl_FragCoord',
};

const TYPED_NAME_PATTERN = /^(?:@(builtin|location)\((\w+)\)\s*)?(\w+)\s*:\s*([\w<>]+)$/;
const STRUCT_PATTERN = /struct\s+(\w+)\s*\{([^}]*)\};?/g;
const ENTRY_POINT_PATTERN = /@(vertex|fragment)\s+fn\s+main\s*\(/;
const FUNCTION_PATTERN = /fn\s+(\w+)\s*\(([^)]*)\)\s*(?:->\s*(\w+)\s*)?\{/g;
const UNTRANSLATED_PATTERN = /\b(?:fn|let|var)\s|@\w+/;

export function translateWgslToGlsl(wgsl: string): string {
  const structs = new Map<string, TypedName[]>();
  let glsl = translateResourceBindings(wgsl);
  glsl = translateStructs(glsl, structs);
  glsl = translateEntryPoint(glsl, structs);
  glsl = translateFunctions(glsl);
  glsl = translateDeclarations(glsl);
  glsl = translateTextureCalls(glsl);
  glsl = translateTypeNames(glsl);
  glsl = removeTrailingCommas(glsl);
  assertFullyTranslated(glsl);
  return `${GLSL_PRELUDE}\n${glsl}`;
}

function translateResourceBindings(wgsl: string): string {
  const binding = String.raw`@group\(\d+\)\s*@binding\(\d+\)\s*var`;
  return wgsl
    .replace(
      new RegExp(String.raw`${binding}<uniform>\s+(\w+)\s*:\s*(\w+)\s*;`, 'g'),
      'layout(std140) uniform $2Block {\n  $2 $1;\n};',
    )
    .replace(
      new RegExp(String.raw`${binding}\s+(\w+)\s*:\s*texture_2d<f32>\s*;`, 'g'),
      'uniform sampler2D $1;',
    )
    .replace(new RegExp(String.raw`${binding}\s+\w+\s*:\s*sampler\s*;\n?`, 'g'), '');
}

function translateStructs(wgsl: string, structs: Map<string, TypedName[]>): string {
  return wgsl.replace(STRUCT_PATTERN, (_match, name: string, body: string) => {
    const fields = splitList(body).map(parseTypedName);
    structs.set(name, fields);
    const glslFields = fields.map((field) => `  ${field.type} ${field.name};`).join('\n');
    return `struct ${name} {\n${glslFields}\n};`;
  });
}

function translateEntryPoint(wgsl: string, structs: Map<string, TypedName[]>): string {
  const match = ENTRY_POINT_PATTERN.exec(wgsl);
  if (!match) throw new Error('WGSL shader has no @vertex or @fragment entry point.');

  const parametersStart = match.index + match[0].length;
  const parametersEnd = findClosing(wgsl, parametersStart - 1, '(', ')');
  const parameters = splitList(wgsl.slice(parametersStart, parametersEnd)).map(parseTypedName);
  const bodyStart = wgsl.indexOf('{', parametersEnd);
  const bodyEnd = findClosing(wgsl, bodyStart, '{', '}');
  const body = wgsl.slice(bodyStart + 1, bodyEnd);
  const returnType = wgsl
    .slice(parametersEnd + 1, bodyStart)
    .replace(/->|@location\(\d+\)/g, '')
    .trim();

  const entryPoint =
    match[1] === 'vertex'
      ? vertexEntryPoint(parameters, returnType, requireStruct(structs, returnType), body)
      : fragmentEntryPoint(parameters, structs, body);
  return wgsl.slice(0, match.index) + entryPoint + wgsl.slice(bodyEnd + 1);
}

function vertexEntryPoint(
  parameters: TypedName[],
  outputType: string,
  outputFields: TypedName[],
  body: string,
): string {
  const attributeInputs = parameters
    .filter(isLocation)
    .map((input) => `layout(location = ${input.attribute!.value}) in ${input.type} ${input.name};`);
  const builtinInputs = parameters
    .filter(isBuiltin)
    .map((input) => `  ${input.type} ${input.name} = ${builtinInput(input)};`);
  const varyings = outputFields
    .filter(isLocation)
    .map((output) => `out ${output.type} ${varyingName(output)};`);
  const writeOutputs = outputFields
    .map(
      (output) =>
        `${isBuiltin(output) ? 'gl_Position' : varyingName(output)} = vertexResult.${output.name};`,
    )
    .join(' ');

  const mainBody = replaceReturns(
    body,
    (value) => `{ ${outputType} vertexResult = ${value}; ${writeOutputs} return; }`,
  );
  return [...attributeInputs, ...varyings, 'void main() {', ...builtinInputs, mainBody, '}'].join(
    '\n',
  );
}

function fragmentEntryPoint(
  parameters: TypedName[],
  structs: Map<string, TypedName[]>,
  body: string,
): string {
  const input = parameters[0];
  const inputFields = input ? requireStruct(structs, input.type) : [];
  const varyings = inputFields
    .filter(isLocation)
    .map((field) => `in ${field.type} ${varyingName(field)};`);
  const fieldValues = inputFields.map((field) =>
    isBuiltin(field) ? builtinInput(field) : varyingName(field),
  );
  const unpackInput = input
    ? [`  ${input.type} ${input.name} = ${input.type}(${fieldValues.join(', ')});`]
    : [];

  const mainBody = replaceReturns(body, (value) => `{ fragColor = ${value}; return; }`);
  return [...varyings, 'out vec4 fragColor;', 'void main() {', ...unpackInput, mainBody, '}'].join(
    '\n',
  );
}

function translateFunctions(wgsl: string): string {
  return wgsl.replace(
    FUNCTION_PATTERN,
    (_match, name: string, parameterList: string, returnType?: string) => {
      const parameters = splitList(parameterList)
        .map(parseTypedName)
        .map((parameter) => `${parameter.type} ${parameter.name}`);
      return `${returnType ?? 'void'} ${name}(${parameters.join(', ')}) {`;
    },
  );
}

function translateDeclarations(wgsl: string): string {
  return wgsl
    .replace(
      /\b(?:let|var)\s+(\w+)\s*:\s*array<(\w+),\s*(\d+)>\s*=\s*array<\w+,\s*\d+>\(/g,
      '$2 $1[$3] = $2[$3](',
    )
    .replace(/\bconst\s+(\w+)\s*:\s*(\w+)\s*=/g, 'const $2 $1 =')
    .replace(/\b(?:let|var)\s+(\w+)\s*:\s*(\w+)\s*(?=[=;])/g, '$2 $1 ');
}

function translateTextureCalls(wgsl: string): string {
  return wgsl
    .replace(/textureSampleLevel\(\s*(\w+)\s*,\s*\w+\s*,/g, 'textureLod($1,')
    .replace(/textureLoad\(/g, 'texelFetch(')
    .replace(/textureDimensions\(\s*(\w+)\s*\)/g, 'textureSize($1, 0)');
}

function translateTypeNames(wgsl: string): string {
  return wgsl.replace(
    /\b(f32|i32|u32|vec[234]f|vec2i|mat4x4f)\b/g,
    (type) => GLSL_TYPE_NAMES[type],
  );
}

function removeTrailingCommas(source: string): string {
  return source.replace(/,(\s*)\)/g, '$1)');
}

function assertFullyTranslated(glsl: string): void {
  const untranslatedLine = glsl.split('\n').find((line) => UNTRANSLATED_PATTERN.test(line));
  if (untranslatedLine) {
    throw new Error(`WGSL could not be translated to GLSL: "${untranslatedLine.trim()}"`);
  }
}

function parseTypedName(text: string): TypedName {
  const match = TYPED_NAME_PATTERN.exec(text);
  if (!match) throw new Error(`Unsupported WGSL declaration: "${text}"`);
  const [, attributeKind, attributeValue, name, type] = match;
  const attribute = attributeKind
    ? { kind: attributeKind as 'builtin' | 'location', value: attributeValue }
    : undefined;
  return { name, type, attribute };
}

function requireStruct(structs: Map<string, TypedName[]>, name: string): TypedName[] {
  const fields = structs.get(name);
  if (!fields) throw new Error(`WGSL entry point uses unknown struct "${name}".`);
  return fields;
}

function replaceReturns(body: string, replacement: (value: string) => string): string {
  return body.replace(/\breturn\s+([^;]+);/g, (_match, value: string) => replacement(value.trim()));
}

function builtinInput(field: TypedName): string {
  const glslBuiltin = BUILTIN_INPUTS[field.attribute!.value];
  if (!glslBuiltin) throw new Error(`Unsupported WGSL builtin "${field.attribute!.value}".`);
  return glslBuiltin;
}

function varyingName(field: TypedName): string {
  return `varying${field.attribute!.value}`;
}

function isLocation(field: TypedName): boolean {
  return field.attribute?.kind === 'location';
}

function isBuiltin(field: TypedName): boolean {
  return field.attribute?.kind === 'builtin';
}

function splitList(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function findClosing(source: string, openIndex: number, open: string, close: string): number {
  let depth = 0;
  for (let index = openIndex; index < source.length; index++) {
    if (source[index] === open) depth++;
    if (source[index] === close && --depth === 0) return index;
  }
  throw new Error(`Unbalanced "${open}" in WGSL source.`);
}
