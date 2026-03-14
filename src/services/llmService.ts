import { FeatureContext, GeneratedTask } from "../domain/task";
import { buildDecomposePrompt } from "../prompts/decomposeFeature.prompt";
import { logger } from "../utils/logger";
import { withRetry } from "../utils/retry";

interface LLMServiceConfig {
  apiKey?: string;
  baseUrl: string;
  model: string;
  temperature: number;
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

function extractJson(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) {
    return trimmed;
  }

  const markdownJsonMatch = trimmed.match(/```json\s*([\s\S]*?)```/i);
  if (markdownJsonMatch?.[1]) {
    return markdownJsonMatch[1].trim();
  }

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  throw new Error("Não foi possível extrair JSON da resposta do LLM.");
}

function parseTasks(content: string): GeneratedTask[] {
  const jsonText = extractJson(content);

  const candidates = [
    jsonText,
    jsonText
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/[\u0000-\u001F]/g, "")
      .trim()
  ];

  let parsed: unknown;
  let lastError: unknown;

  for (const candidate of candidates) {
    try {
      parsed = JSON.parse(candidate) as unknown;
      lastError = undefined;
      break;
    } catch (error) {
      lastError = error;
    }
  }

  if (lastError) {
    throw lastError;
  }

  if (Array.isArray(parsed)) {
    return parsed as GeneratedTask[];
  }

  if (typeof parsed === "object" && parsed !== null && Array.isArray((parsed as { tasks?: unknown[] }).tasks)) {
    return (parsed as { tasks: GeneratedTask[] }).tasks;
  }

  throw new Error("Formato inválido do LLM: esperado array de tasks ou objeto com campo 'tasks'.");
}

export class LLMService {
  constructor(private readonly config: LLMServiceConfig) {}

  async decomposeFeature(context: FeatureContext): Promise<GeneratedTask[]> {
    const prompt = buildDecomposePrompt(context);

    const response = await withRetry(
      async () => {
        const res = await fetch(`${this.config.baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(this.config.apiKey ? { Authorization: `Bearer ${this.config.apiKey}` } : {})
          },
          body: JSON.stringify({
            model: this.config.model,
            temperature: this.config.temperature,
            messages: [
              {
                role: "system",
                content:
                  "Você gera backlog técnico de alta qualidade. Sempre retorne JSON válido no formato solicitado."
              },
              {
                role: "user",
                content: prompt
              }
            ]
          })
        });

        if (!res.ok) {
          const body = await res.text();
          throw new Error(`Falha no LLM (${res.status}): ${body}`);
        }

        return (await res.json()) as ChatCompletionResponse;
      },
      {
        retries: 2,
        baseDelayMs: 500,
        maxDelayMs: 2000
      }
    );

    const content = response.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("Resposta do LLM sem conteúdo.");
    }

    logger.info("Resposta do LLM recebida. Iniciando parse de tasks.");
    return parseTasks(content);
  }
}

export function getLLMServiceFromEnv(): LLMService {
  const apiKey = process.env.LLM_API_KEY;
  const baseUrl = process.env.LLM_BASE_URL ?? "http://localhost:11434/v1";
  const model = process.env.LLM_MODEL ?? "llama3.2";
  const temperature = Number(process.env.LLM_TEMPERATURE ?? "0.2");

  if (!apiKey) {
    logger.warn("LLM_API_KEY não definida. Seguindo sem autenticação (modo local/compatível).", {
      baseUrl,
      model
    });
  }

  return new LLMService({
    apiKey,
    baseUrl,
    model,
    temperature
  });
}
