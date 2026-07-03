import { Hono } from "hono";
import { z } from "zod";
import { chatCompletion, type LlmMessage } from "./llm";
import { rateLimit } from "./rate-limit";
import { executeTool, mapDomainError, TOOL_DEFS } from "./tools";

export const embeddedApp = new Hono<{ Bindings: Env }>();

const bodySchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(1000) })).min(1).max(12),
});

embeddedApp.post("/b/:slug/chat", rateLimit(), async (c) => {
  const slug = c.req.param("slug");
  const parsed = bodySchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) return c.json({ error: "Invalid request" }, 422);

  const today = new Date().toISOString().slice(0, 10);
  const messages: LlmMessage[] = [
    { role: "system", content:
      `You are a visitor's personal AI assistant demonstrating agent-to-business booking. Today is ${today}. ` +
      `You are connected to one business via tools. Use list_services/check_availability to find real free slots, ` +
      `then book with book_appointment using customerName "Demo Visitor" unless the user gives a name. ` +
      `Be brief and concrete. When you book, confirm the exact date, time and price.` },
    ...parsed.data.messages,
  ];

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      const emit = (obj: unknown) => controller.enqueue(enc.encode(`data: ${JSON.stringify(obj)}\n\n`));
      const logEvent = (name: string, meta: Record<string, unknown>) => {
        c.executionCtx.waitUntil(
          c.env.DB.prepare("INSERT INTO events (name, slug, meta) VALUES (?, ?, ?)")
            .bind(name, slug, JSON.stringify(meta)).run().then(() => undefined).catch(() => {}),
        );
      };
      try {
        let finished = false;
        for (let round = 0; round < 6; round++) {
          const msg = await chatCompletion(c.env, "agent", { messages, tools: TOOL_DEFS, max_tokens: 700 });
          if (msg.tool_calls?.length) {
            messages.push(msg);
            for (const call of msg.tool_calls) {
              let args: Record<string, unknown>;
              try {
                args = JSON.parse(call.function.arguments || "{}");
              } catch {
                // Malformed arguments from the model: report back so it can
                // retry instead of killing the whole turn.
                const errResult = JSON.stringify({ error: "Malformed tool arguments" });
                emit({ type: "tool_result", tool: call.function.name, ok: false, summary: errResult });
                messages.push({ role: "tool", content: errResult, tool_call_id: call.id });
                continue;
              }
              emit({ type: "tool_call", tool: call.function.name, args });
              let result: string;
              let ok = true;
              try {
                result = await executeTool(c.env, slug, call.function.name, args, "embedded");
                logEvent("agent_query", { via: "embedded", tool: call.function.name });
                if (call.function.name === "book_appointment") logEvent("embedded_booking", {});
              } catch (e) {
                ok = false;
                result = JSON.stringify({ error: mapDomainError(e).error });
              }
              emit({ type: "tool_result", tool: call.function.name, ok, summary: result.slice(0, 400) });
              messages.push({ role: "tool", content: result, tool_call_id: call.id });
            }
            continue;
          }
          if (msg.content) emit({ type: "assistant", content: msg.content });
          finished = true;
          break;
        }
        if (!finished) {
          emit({ type: "assistant", content: "I ran out of steam before finishing — try asking once more." });
        }
      } catch (e) {
        emit({ type: "error", error: "The demo agent hit a snag. Try again in a moment." });
        console.error("embedded agent error", e);
      } finally {
        emit({ type: "done" });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" },
  });
});
