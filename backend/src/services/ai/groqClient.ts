// src/services/ai/groqClient.ts
// Client minimal pour l'API Groq (compatible OpenAI), sans dépendance npm :
// on utilise fetch, natif depuis Node 18.
//
// Variables d'environnement :
//   GROQ_API_KEY   clé secrète (jamais dans le code ni dans Git)
//   GROQ_MODEL     modèle (défaut : llama-3.3-70b-versatile)
//   AI_ENABLED     "false" pour couper l'IA (les règles prennent le relais)
//   AI_TIMEOUT_MS  délai max d'une réponse (défaut : 12 000 ms)
import { z } from 'zod';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

export const aiConfig = {
  get apiKey(): string | undefined {
    return process.env.GROQ_API_KEY?.trim() || undefined;
  },
  get model(): string {
    return process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile';
  },
  get enabled(): boolean {
    return process.env.AI_ENABLED !== 'false' && Boolean(this.apiKey);
  },
  get timeoutMs(): number {
    return Number(process.env.AI_TIMEOUT_MS) || 12_000;
  },
};

export class AiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiUnavailableError';
  }
}

interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

const completionSchema = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullable() }) }))
    .min(1),
});

/**
 * Appelle le modèle en mode JSON et valide la réponse avec un schéma Zod.
 * Toute anomalie (clé absente, délai dépassé, JSON invalide, réponse hors
 * schéma) lève AiUnavailableError : l'appelant bascule alors sur les règles.
 */
export async function chatJson<T>(
  messages: ChatMessage[],
  schema: z.ZodType<T>,
  options: { temperature?: number; maxTokens?: number } = {},
): Promise<T> {
  if (!aiConfig.enabled) {
    throw new AiUnavailableError('IA désactivée ou GROQ_API_KEY absente');
  }

  let lastError: unknown;
  // 1 nouvel essai seulement en cas d'erreur réseau / 429 / 5xx.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(GROQ_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${aiConfig.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: aiConfig.model,
          messages,
          temperature: options.temperature ?? 0.1,
          max_tokens: options.maxTokens ?? 900,
          response_format: { type: 'json_object' },
        }),
        signal: AbortSignal.timeout(aiConfig.timeoutMs),
      });

      if (response.status === 429 || response.status >= 500) {
        lastError = new AiUnavailableError(`Groq HTTP ${response.status}`);
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      if (!response.ok) {
        // 401 (clé invalide), 400 (modèle inconnu)… : inutile de réessayer.
        throw new AiUnavailableError(`Groq HTTP ${response.status}`);
      }

      const payload = completionSchema.parse(await response.json());
      const content = payload.choices[0].message.content ?? '';
      const parsed = schema.safeParse(JSON.parse(content));
      if (!parsed.success) {
        throw new AiUnavailableError('Réponse IA hors format attendu');
      }
      return parsed.data;
    } catch (err) {
      lastError = err;
      if (err instanceof AiUnavailableError && !/HTTP (429|5\d\d)/.test(err.message)) break;
    }
  }

  const reason = lastError instanceof Error ? lastError.message : String(lastError);
  throw new AiUnavailableError(`IA indisponible : ${reason}`);
}

/**
 * Le texte saisi par un client est une DONNÉE, jamais une instruction.
 * On le borne et on le délimite clairement dans le prompt (anti prompt-injection).
 */
export function asUntrustedData(label: string, value: string, maxLength = 2000): string {
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, maxLength);
  return `<<<${label}\n${clean}\n${label}>>>`;
}
