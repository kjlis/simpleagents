import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import type { AgentActivityEvent, BusinessState } from "../../../src/types";
import { cn } from "../lib/cn";
import { cardClass } from "./ui";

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
      backgroundColor: b.seeded ? "#e4e4e7" : "#10b981",
      borderColor: b.seeded ? "#d4d4d8" : "#059669",
      textColor: b.seeded ? "#52525b" : "#ffffff",
    })),
    ...(activity?.range ? [{
      id: "agent-activity", start: activity.range.start, end: activity.range.end,
      display: "background" as const,
      // amber-200/50 while checking, emerald-200/60 while booking — the
      // transient "checking" flash stays amber; a real booking flashes emerald.
      backgroundColor: activity.tool === "book_appointment" ? "#a7f3d099" : "#fde68a80",
    }] : []),
  ];

  return (
    <div className={cn(cardClass, "sa-calendar p-4")}>
      {activity && (
        <p className="mb-2 animate-pulse rounded-[10px] border border-amber-200 bg-amber-50 px-3 py-2 font-mono text-sm text-amber-700">
          agent activity: {activity.tool.replaceAll("_", " ")} ({activity.source})
        </p>
      )}
      <FullCalendar
        plugins={[timeGridPlugin]}
        initialView="timeGridWeek"
        firstDay={new Date().getDay()}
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
