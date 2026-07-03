import { Agent } from "agents";
import { seedBookings } from "./seed";
import { addDays, addMinutes, freeSlots, freeSlotsForDay } from "./slots";
import type { AgentActivityEvent, Booking, BusinessProfile, BusinessState, Service, Slot } from "./types";

type Source = "embedded" | "external";

export class BusinessAgent extends Agent<Env, BusinessState | null> {
  initialState: BusinessState | null = null;

  // Browser WebSocket clients (the dashboard UI) only *read* state. Marking
  // every connection readonly makes the SDK reject client-sent
  // `cf_agent_state` messages, so visitors can't overwrite bookings/profile.
  // Server-side RPC methods (provision/book/...) are unaffected.
  shouldConnectionBeReadonly(): boolean {
    return true;
  }

  async provision(profile: BusinessProfile): Promise<BusinessState> {
    const nowIso = new Date().toISOString().slice(0, 16);
    const today = nowIso.slice(0, 10);
    const state: BusinessState = {
      profile,
      bookings: seedBookings(profile, this.name, today, 7, nowIso),
      queryCount: 0,
      createdAt: nowIso,
      expiresAt: `${addDays(today, 7)}T00:00`,
    };
    this.setState(state);
    // Cancel any existing expire schedules so re-provisioning the same slug
    // doesn't stack alarms and trigger a premature expiry.
    const existing = await this.listSchedules();
    for (const s of existing) await this.cancelSchedule(s.id);
    await this.schedule(7 * 24 * 60 * 60, "expire");
    return state;
  }

  async expire(): Promise<void> {
    this.setState(null);
  }

  private live(): BusinessState {
    const s = this.state;
    if (!s || new Date().toISOString().slice(0, 16) >= s.expiresAt) throw new Error("BUSINESS_NOT_FOUND");
    return s;
  }

  private track(tool: AgentActivityEvent["tool"], source: Source, range?: { start: string; end: string }): void {
    const s = this.live();
    this.setState({ ...s, queryCount: s.queryCount + 1 });
    const evt: AgentActivityEvent = { type: "agent_activity", tool, source, range, at: new Date().toISOString() };
    this.broadcast(JSON.stringify(evt));
  }

  async getInfo(source: Source): Promise<{ profile: BusinessProfile; expiresAt: string; queryCount: number }> {
    this.track("get_business_info", source);
    const s = this.live();
    return { profile: s.profile, expiresAt: s.expiresAt, queryCount: s.queryCount };
  }

  async listServices(source: Source): Promise<Service[]> {
    this.track("list_services", source);
    return this.live().profile.services;
  }

  async checkAvailability(serviceId: string, fromDate: string, days: number, source: Source): Promise<{ slots: Slot[] }> {
    const s = this.live();
    const d = Math.min(Math.max(days || 1, 1), 7);
    this.track("check_availability", source, { start: `${fromDate}T00:00`, end: `${addDays(fromDate, d)}T00:00` });
    const nowIso = new Date().toISOString().slice(0, 16);
    return { slots: freeSlots(s.profile, s.bookings, serviceId, fromDate, d, nowIso) };
  }

  async book(serviceId: string, start: string, customerName: string, source: Source): Promise<Booking> {
    const s = this.live();
    const service = s.profile.services.find((x) => x.id === serviceId);
    if (!service) throw new Error("UNKNOWN_SERVICE");
    const nowIso = new Date().toISOString().slice(0, 16);
    const dayFree = freeSlotsForDay(s.profile, s.bookings, serviceId, start.slice(0, 10), nowIso);
    if (!dayFree.some((slot) => slot.start === start)) throw new Error("SLOT_UNAVAILABLE");
    const booking: Booking = {
      id: crypto.randomUUID(),
      serviceId,
      serviceName: service.name,
      start,
      end: addMinutes(start, service.durationMinutes),
      customerName,
      seeded: false,
    };
    this.setState({ ...s, bookings: [...s.bookings, booking].sort((a, b) => (a.start < b.start ? -1 : 1)), queryCount: s.queryCount + 1 });
    this.broadcast(JSON.stringify({
      type: "agent_activity", tool: "book_appointment", source,
      range: { start: booking.start, end: booking.end }, at: new Date().toISOString(),
    } satisfies AgentActivityEvent));
    return booking;
  }
}
