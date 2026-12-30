/** Checks a value against the part of JSON Schema that our prompts and tools use. */

export interface JsonSchema {
  type?: string | string[];
  description?: string;
  enum?: unknown[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
  minItems?: number;
  maxItems?: number;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
}

const typeOf = (value: unknown): string => (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value);

const hasType = (value: unknown, type: string): boolean => (type === 'integer' ? Number.isInteger(value) : typeOf(value) === type);

/** Every mismatch with its place, for example "claims[0].paid must be number or null, not string". Empty when the value fits. */
export function schemaErrors(schema: JsonSchema, value: unknown, path = ''): string[] {
  const at = path || 'The answer';
  const types = schema.type === undefined ? [] : [schema.type].flat();
  if (types.length > 0 && !types.some((type) => hasType(value, type))) return [`${at} must be ${types.join(' or ')}, not ${typeOf(value)}`];
  if (schema.enum && !schema.enum.includes(value)) return [`${at} must be one of ${schema.enum.map((option) => JSON.stringify(option)).join(', ')}`];

  if (typeof value === 'string') {
    if (value.length < (schema.minLength ?? 0)) return [`${at} must have at least ${schema.minLength} characters`];
    if (value.length > (schema.maxLength ?? Infinity)) return [`${at} must have at most ${schema.maxLength} characters`];
  }
  if (typeof value === 'number') {
    if (value < (schema.minimum ?? -Infinity)) return [`${at} must be at least ${schema.minimum}`];
    if (value > (schema.maximum ?? Infinity)) return [`${at} must be at most ${schema.maximum}`];
  }
  if (Array.isArray(value)) {
    if (value.length < (schema.minItems ?? 0)) return [`${at} must have at least ${schema.minItems} items`];
    if (value.length > (schema.maxItems ?? Infinity)) return [`${at} must have at most ${schema.maxItems} items`];
    return schema.items ? value.flatMap((item, index) => schemaErrors(schema.items!, item, `${path}[${index}]`)) : [];
  }
  if (value !== null && typeof value === 'object') return objectErrors(schema, value as Record<string, unknown>, path);
  return [];
}

function objectErrors({ properties = {}, required = [], additionalProperties }: JsonSchema, value: Record<string, unknown>, path: string): string[] {
  const nameOf = (key: string) => (path ? `${path}.${key}` : key);
  return [
    ...required.filter((key) => value[key] === undefined).map((key) => `${nameOf(key)} is missing`),
    ...(additionalProperties === false ? Object.keys(value).filter((key) => !Object.hasOwn(properties, key)).map((key) => `${nameOf(key)} is not expected`) : []),
    ...Object.entries(properties).flatMap(([key, schema]) => (value[key] === undefined ? [] : schemaErrors(key === 'cites' ? { ...schema, minItems: 0 } : schema, value[key], nameOf(key)))),
  ];
}
