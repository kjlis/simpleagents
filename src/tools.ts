import { getAgentByName } from "agents";

export const TOOL_DEFS = [
  { type: "function" as const, function: {
    name: "get_business_info",
    description: "Get the business profile: name, description, services, opening hours, expiry.",
    parameters: { type: "object", properties: {}, required: [] } } },
  { type: "function" as const, function: {
    name: "list_services",
    description: "List bookable services with id, duration in minutes, and price.",
    parameters: { type: "object", properties: {}, required: [] } } },
  { type: "function" as const, function: {
    name: "check_availability",
    description: "List free slots for a service. Times are business-local, e.g. 2026-07-03T09:00.",
    parameters: { type: "object", properties: {
      serviceId: { type: "string", description: "id from list_services" },
      from: { type: "string", description: "start date YYYY-MM-DD" },
      days: { type: "integer", description: "how many days to scan, 1-7", minimum: 1, maximum: 7 },
    }, required: ["serviceId", "from"] } } },
  { type: "function" as const, function: {
    name: "book_appointment",
    description: "Book a specific free slot. start must exactly match a slot from check_availability.",
    parameters: { type: "object", properties: {
      serviceId: { type: "string" },
      start: { type: "string", description: "slot start, e.g. 2026-07-03T09:00" },
      customerName: { type: "string" },
    }, required: ["serviceId", "start", "customerName"] } } },
];

export async function executeTool(
  env: Env, slug: string, name: string, args: Record<string, unknown>, source: "embedded" | "external",
): Promise<string> {
  const stub = await getAgentByName(env.BusinessAgent, slug);
  switch (name) {
    case "get_business_info":
      return JSON.stringify(await stub.getInfo(source));
    case "list_services":
      return JSON.stringify({ services: await stub.listServices(source) });
    case "check_availability":
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(args.from))) throw new Error("INVALID_DATE");
      return JSON.stringify(await stub.checkAvailability(
        String(args.serviceId), String(args.from), Number(args.days ?? 3), source));
    case "book_appointment":
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(args.start))) throw new Error("INVALID_DATE");
      return JSON.stringify(await stub.book(
        String(args.serviceId), String(args.start), String(args.customerName), source));
    default:
      throw new Error(`UNKNOWN_TOOL:${name}`);
  }
}

export function mapDomainError(e: unknown): { status: number; error: string } {
  const msg = e instanceof Error ? e.message : String(e);
  if (msg.includes("BUSINESS_NOT_FOUND")) return { status: 410, error: "This demo business expired. Create a new one at the homepage." };
  if (msg.includes("UNKNOWN_SERVICE")) return { status: 404, error: "Unknown service id. Call list_services first." };
  if (msg.includes("SLOT_UNAVAILABLE")) return { status: 409, error: "That slot is taken or invalid. Re-check availability." };
  if (msg.includes("INVALID_DATE")) return { status: 400, error: "Invalid date format. Use YYYY-MM-DD for dates (e.g. 2026-07-10) and YYYY-MM-DDTHH:MM for slot starts (e.g. 2026-07-10T09:00)." };
  return { status: 500, error: "Internal error." };
}
