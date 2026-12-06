import { env } from '../../config/env.ts';
import { AppError } from '../../common/errors.ts';

// One function, aiProvider.complete(...), behind which a driver talks to a model (decision 0021).
// The 'anthropic' driver calls the Claude Messages API with fetch; the 'fake' driver is for tests.
// Nothing here logs the prompt or the answer: both carry patient data.

export const DEFAULT_AI_MODEL = 'claude-opus-5-5';
export const AI_TIMEOUT_MS = 90_000;

export interface AiCompletionRequest {
  system: string;
  prompt: string;
  // JSON Schema the answer must follow (structured outputs).
  schema: Record<string, unknown>;
}

export interface AiCompletion {
  text: string;
  inputTokens: number;
  outputTokens: number;
  model: string;
}

export interface AiDriver {
  readonly name: string;
  // Whether the driver has what it needs (the API key) to send anything.
  readonly ready: boolean;
  readonly model: string;
  complete(request: AiCompletionRequest): Promise<AiCompletion>;
}

// AI_MODEL comes from env.ts once the wave 7 snippet is pasted; until then the default applies.
export const aiModel = () => (env as { AI_MODEL?: string }).AI_MODEL || DEFAULT_AI_MODEL;

const providerError = (status: number, code: string, message: string) => new AppError(status, code, message, null);

interface MessagesResponse {
  model?: string;
  stop_reason?: string | null;
  content?: { type: string; text?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number };
}

export const anthropicDriver: AiDriver = {
  name: 'anthropic',
  get ready() {
    return Boolean(env.ANTHROPIC_API_KEY);
  },
  get model() {
    return aiModel();
  },
  async complete({ system, prompt, schema }) {
    if (!env.ANTHROPIC_API_KEY) throw providerError(409, 'AI_FEATURES_OFF', 'AI helpers need ANTHROPIC_API_KEY to be set.');
    let res: Response;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
          // If the model declines, the API retries on a fallback model it picks by refusal category.
          'anthropic-beta': 'server-side-fallback-2026-07-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: aiModel(),
          max_tokens: 16000,
          system,
          messages: [{ role: 'user', content: prompt }],
          // Drafting from given facts is routine work; the answer must match the schema.
          output_config: { effort: 'low', format: { type: 'json_schema', schema } },
          fallbacks: 'default',
        }),
        signal: AbortSignal.timeout(AI_TIMEOUT_MS),
      });
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'TimeoutError' || name === 'AbortError') throw providerError(504, 'AI_TIMEOUT', 'The AI service took too long. Try again.');
      throw providerError(502, 'AI_PROVIDER_ERROR', 'Could not reach the AI service. Try again.');
    }
    // The body of an error response is not read into the error: keep it out of logs entirely.
    if (res.status === 429 || res.status === 529) throw providerError(503, 'AI_BUSY', 'The AI service is busy. Try again in a minute.');
    if (res.status === 401 || res.status === 403) throw providerError(502, 'AI_PROVIDER_AUTH', 'The AI service rejected the API key. Ask an admin to check ANTHROPIC_API_KEY.');
    if (!res.ok) throw providerError(502, 'AI_PROVIDER_ERROR', 'The AI service returned an error. Try again.');

    const body = (await res.json()) as MessagesResponse;
    if (body.stop_reason === 'refusal') throw providerError(422, 'AI_DECLINED', 'The AI service declined to draft this. Write it yourself.');
    if (body.stop_reason === 'max_tokens') throw providerError(502, 'AI_PROVIDER_ERROR', 'The AI draft was cut short. Try again.');
    const text = (body.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
    return {
      text,
      inputTokens: body.usage?.input_tokens ?? 0,
      outputTokens: body.usage?.output_tokens ?? 0,
      model: body.model ?? aiModel(),
    };
  },
};

// For tests: answers with whatever `respond` returns and keeps the requests it was sent.
export function fakeDriver(respond: (request: AiCompletionRequest) => string | Promise<string>) {
  const requests: AiCompletionRequest[] = [];
  const driver: AiDriver & { requests: AiCompletionRequest[] } = {
    name: 'fake',
    ready: true,
    model: 'fake-model',
    requests,
    async complete(request) {
      requests.push(request);
      const text = await respond(request);
      return { text, inputTokens: request.prompt.length, outputTokens: text.length, model: 'fake-model' };
    },
  };
  return driver;
}

let current: AiDriver = anthropicDriver;

export const aiProvider = {
  get driver() {
    return current;
  },
  // Switched on only by AI_FEATURES_ENABLED and a ready driver. Nothing is sent otherwise.
  get enabled() {
    return env.AI_FEATURES_ENABLED && current.ready;
  },
  complete(request: AiCompletionRequest) {
    return current.complete(request);
  },
  // Tests swap in the fake driver.
  useDriver(driver: AiDriver) {
    current = driver;
  },
};
