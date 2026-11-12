// Checks real API responses against backend/openapi.yaml. The web app and the API share no
// types, so this is what catches a renamed or retyped field before the web app does.
import { readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse as parseYaml } from 'yaml';

interface Operation {
  responses?: Record<string, { content?: { 'application/json'?: { schema?: unknown } } }>;
}

const spec = parseYaml(readFileSync(new URL('../../openapi.yaml', import.meta.url), 'utf8')) as {
  paths: Record<string, Record<string, Operation>>;
  components: Record<string, unknown>;
};

const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormats as unknown as (a: Ajv2020) => void)(ajv);

// For responses, every documented property must be present: a renamed or dropped field then
// fails here. A property that is genuinely sometimes absent says so with `x-optional: true`.
// Request schemas keep their own `required` lists.
const strictResponses = (schema: unknown): unknown => {
  if (Array.isArray(schema)) return schema.map(strictResponses);
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema)) {
    out[k] = k === '$ref' && typeof v === 'string' && v.startsWith('#/') ? `openapi.json${v}` : strictResponses(v);
  }
  const props = (schema as { properties?: Record<string, { 'x-optional'?: boolean }> }).properties;
  if (props) {
    const always = Object.entries(props).filter(([, p]) => !p['x-optional']).map(([name]) => name);
    out['required'] = [...new Set([...(((schema as { required?: string[] }).required) ?? []), ...always])];
  }
  return out;
};

// Component schemas are shared by requests and responses; responses read the strict copy.
ajv.addSchema({ $id: 'openapi.json', components: strictResponses(spec.components) });
const rewrite = strictResponses;

const validators = new Map<string, ReturnType<typeof ajv.compile>>();

// Throws, listing every mismatch, when the body does not match the documented response.
export function assertMatchesContract(method: string, pathTemplate: string, status: number, body: unknown) {
  const op = spec.paths[pathTemplate]?.[method.toLowerCase()];
  if (!op) throw new Error(`openapi.yaml has no ${method} ${pathTemplate}`);
  let response = op.responses?.[String(status)] ?? op.responses?.default;
  // A shared response ('#/components/responses/Error') is a reference; follow it.
  const ref = (response as { $ref?: string } | undefined)?.$ref;
  if (ref?.startsWith('#/components/responses/')) response = (spec.components['responses'] as Record<string, typeof response>)[ref.slice(23)];
  if (!response) throw new Error(`openapi.yaml documents no ${status} response for ${method} ${pathTemplate} (got ${JSON.stringify(body).slice(0, 300)})`);
  const schema = response.content?.['application/json']?.schema;
  if (!schema) {
    if (body === null || body === '' || body === undefined) return;
    throw new Error(`${method} ${pathTemplate} ${status} returned a body, but none is documented`);
  }
  const key = `${method} ${pathTemplate} ${status}`;
  let validate = validators.get(key);
  if (!validate) {
    validate = ajv.compile(rewrite(schema) as object);
    validators.set(key, validate);
  }
  if (!validate(body)) {
    const problems = (validate.errors ?? []).slice(0, 10).map((e) => `  ${e.instancePath || '(body)'} ${e.message}`).join('\n');
    throw new Error(`${key} does not match openapi.yaml:\n${problems}`);
  }
}
