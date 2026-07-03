import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import type { AgentActivityEvent, BusinessState } from "../../../src/types";

const DAY_INDEX: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

export default function CalendarView({ state, activity }: { state: BusinessState; activity: AgentActivityEvent | null }) {
  const hours = Object.entries(state.profile.hours).filter(([, h]) => h).map(([d, h]) => ({
    daysOfWeek: [DAY_INDEX[d]], startTime: h!.open, endTime: h!.close,
  }));
  const opens = hours.map((h) => h.startTime).sort()[0] ?? "08:00";
  const closes = hours.map((h) => h.endTime).sort().at(-1) ?? "20:00";

  const events = [
    ...state.bookings.map((b) => ({
      id: b.id, title: b.seeded ? b.serviceName : `★ ${b.serviceName} — ${b.customerName}`,
      start: b.start, end: b.end,
      backgroundColor: b.seeded ? "#334155" : "#10b981",
      borderColor: b.seeded ? "#475569" : "#34d399",
      textColor: b.seeded ? "#cbd5e1" : "#022c22",
    })),
    ...(activity?.range ? [{
      id: "agent-activity", start: activity.range.start, end: activity.range.end,
      display: "background" as const,
      backgroundColor: activity.tool === "book_appointment" ? "#10b98166" : "#f59e0b44",
    }] : []),
  ];

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 [&_.fc]:text-slate-300 [&_.fc-scrollgrid]:border-slate-800">
      {activity && (
        <p className="mb-2 animate-pulse text-sm text-amber-400">
          🤖 Agent activity: {activity.tool.replaceAll("_", " ")} ({activity.source})
        </p>
      )}
      <FullCalendar
        plugins={[timeGridPlugin]}
        initialView="timeGridWeek"
        headerToolbar={{ left: "title", center: "", right: "timeGridWeek,timeGridDay" }}
        businessHours={hours}
        slotMinTime={opens}
        slotMaxTime={closes}
        allDaySlot={false}
        height="auto"
        events={events}
      />
    </div>
  );
}
