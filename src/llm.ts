export type LlmFeature = "extraction" | "wizard" | "agent";

export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
}

const DEFAULTS: Record<LlmFeature, string> = {
  extraction: "google/gemini-2.5-flash",
  wizard: "google/gemini-2.5-flash",
  agent: "anthropic/claude-sonnet-4.6",
};

export function modelFor(env: Env, feature: LlmFeature): string {
  const key = `MODEL_${feature.toUpperCase()}` as "MODEL_EXTRACTION" | "MODEL_WIZARD" | "MODEL_AGENT";
  return (env[key] as string) || DEFAULTS[feature];
}

export async function chatCompletion(
  env: Env,
  feature: LlmFeature,
  body: { messages: LlmMessage[]; tools?: unknown[]; tool_choice?: unknown; response_format?: unknown; max_tokens?: number },
): Promise<LlmMessage> {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "X-Title": "Simple Agents",
    },
    body: JSON.stringify({ model: modelFor(env, feature), max_tokens: 1000, ...body }),
  });
  if (!res.ok) throw new Error(`OPENROUTER_${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { choices: Array<{ message: LlmMessage }> };
  return data.choices[0].message;
}
