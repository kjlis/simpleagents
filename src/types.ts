export type Weekday = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";

export interface DayHours { open: string; close: string } // "09:00" / "17:00"
export type WeeklyHours = Record<Weekday, DayHours | null>; // null = closed

export interface Service {
  id: string;              // kebab-case, unique within business
  name: string;
  durationMinutes: number;
  price: string;           // display string, e.g. "$25"
  description?: string;
}

export interface BusinessProfile {
  name: string;
  description: string;
  services: Service[];
  hours: WeeklyHours;
}

export interface Booking {
  id: string;
  serviceId: string;
  serviceName: string;
  start: string;           // "2026-07-03T09:00" (naive local)
  end: string;
  customerName: string;
  seeded: boolean;         // true = sample booking created at provisioning
}

export interface Slot { start: string; end: string }

export interface BusinessState {
  profile: BusinessProfile;
  bookings: Booking[];
  queryCount: number;
  createdAt: string;
  expiresAt: string;
}

export interface AgentActivityEvent {
  type: "agent_activity";
  tool: "get_business_info" | "list_services" | "check_availability" | "book_appointment";
  source: "embedded" | "external";
  range?: { start: string; end: string };
  at: string;
}
