import "server-only";
import type { ChatRequest, ChatStreamEvent, LlmProvider, StructuredRequest, StructuredResult } from "./types";

export interface OpenRouterProviderOptions {
  apiKey: string;
  model: string;
}

/**
 * OpenRouter adapter using the OpenAI-compatible chat completions API.
 * Streams text deltas via SSE.
 */
export class OpenRouterProvider implements LlmProvider {
  readonly name = "openrouter";

  constructor(private readonly options: OpenRouterProviderOptions) {}

  async *streamChat(request: ChatRequest): AsyncIterable<ChatStreamEvent> {
    const messages = [
      { role: "system" as const, content: request.system },
      ...request.messages.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
    ];

    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://coursefile.ai",
        "X-Title": "coursefile.ai",
      },
      body: JSON.stringify({
        model: this.options.model,
        messages,
        stream: true,
        max_tokens: 16000,
      }),
      signal: request.signal,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`OpenRouter API error ${res.status}: ${detail.slice(0, 200)}`);
    }

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let model = this.options.model;
    let inputTokens = 0;
    let outputTokens = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop()!;

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") continue;

          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta;
            if (delta?.content) {
              yield { type: "text", text: delta.content };
            }
            if (parsed.model) model = parsed.model;
            if (parsed.usage) {
              inputTokens = parsed.usage.prompt_tokens ?? 0;
              outputTokens = parsed.usage.completion_tokens ?? 0;
            }
          } catch {
            // Skip malformed SSE lines.
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    yield {
      type: "done",
      stopReason: "end_turn",
      model,
      inputTokens,
      outputTokens,
    };
  }

  async generateStructured<T>(request: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://coursefile.ai",
        "X-Title": "coursefile.ai",
      },
      body: JSON.stringify({
        model: this.options.model,
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.prompt + "\n\nRespond with valid JSON only." },
        ],
        max_tokens: 16000,
        response_format: { type: "json_object" },
      }),
      signal: request.signal,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return { ok: false, reason: "invalid_output", detail: `OpenRouter error ${res.status}: ${detail.slice(0, 200)}` };
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) return { ok: false, reason: "truncated" };

    try {
      const raw = JSON.parse(content);
      const parsed = request.schema.safeParse(raw);
      if (!parsed.success) return { ok: false, reason: "invalid_output", detail: parsed.error.issues[0]?.message };
      return {
        ok: true,
        data: parsed.data,
        model: data.model ?? this.options.model,
        inputTokens: data.usage?.prompt_tokens ?? 0,
        outputTokens: data.usage?.completion_tokens ?? 0,
      };
    } catch {
      return { ok: false, reason: "invalid_output", detail: "Failed to parse JSON response" };
    }
  }
}
