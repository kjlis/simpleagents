import type { BusinessProfile, DayHours, Service, WeeklyHours } from "./types";

export interface BusinessTemplate { id: string; label: string; emoji: string; profile: BusinessProfile }

const svc = (id: string, name: string, durationMinutes: number, price: string, description?: string): Service =>
  ({ id, name, durationMinutes, price, description });

const week = (weekday: DayHours | null, sat: DayHours | null, sun: DayHours | null): WeeklyHours => ({
  mon: weekday, tue: weekday, wed: weekday, thu: weekday, fri: weekday, sat, sun,
});
const h = (open: string, close: string): DayHours => ({ open, close });

export const TEMPLATES: BusinessTemplate[] = [
  { id: "tennis-club", label: "Tennis & Padel Club", emoji: "🎾", profile: {
    name: "Sunny Court Tennis Club", description: "Four outdoor courts and two padel courts. Rackets available for rent.",
    services: [
      svc("court-1h", "Tennis court rental (1h)", 60, "$30"),
      svc("padel-1h", "Padel court rental (1h)", 60, "$36"),
      svc("lesson-private", "Private lesson with a coach", 60, "$70"),
      svc("stringing", "Racket stringing", 30, "$25"),
    ],
    hours: week(h("07:00", "22:00"), h("08:00", "20:00"), h("08:00", "20:00")) } },
  { id: "barber", label: "Barber Shop", emoji: "💈", profile: {
    name: "Iron & Oak Barbers", description: "Classic cuts, hot towel shaves, walk-in friendly neighborhood barber.",
    services: [
      svc("haircut", "Haircut", 30, "$28"),
      svc("beard-trim", "Beard trim", 15, "$15"),
      svc("hot-shave", "Hot towel shave", 45, "$35"),
      svc("cut-beard", "Haircut + beard combo", 45, "$40"),
    ],
    hours: week(h("09:00", "19:00"), h("09:00", "16:00"), null) } },
  { id: "salon", label: "Hair & Beauty Salon", emoji: "💇", profile: {
    name: "Velvet Room Salon", description: "Color, styling, nails and brows in a relaxed studio.",
    services: [
      svc("cut-style", "Cut & style", 60, "$65"),
      svc("color", "Full color", 120, "$140"),
      svc("manicure", "Manicure", 45, "$35"),
      svc("brows", "Brow shaping", 30, "$25"),
    ],
    hours: week(h("10:00", "20:00"), h("09:00", "17:00"), null) } },
  { id: "restaurant", label: "Restaurant", emoji: "🍝", profile: {
    name: "Trattoria Luna", description: "Family-run Italian trattoria. Tables for 2-6, fresh pasta daily.",
    services: [
      svc("table-2", "Table for 2 (dinner)", 90, "$0"),
      svc("table-4", "Table for 4 (dinner)", 90, "$0"),
      svc("table-6", "Table for 6 (dinner)", 120, "$0"),
      svc("tasting", "Chef's tasting menu (per table)", 150, "$85/person"),
    ],
    hours: week(h("12:00", "22:00"), h("12:00", "23:00"), h("12:00", "21:00")) } },
  { id: "massage", label: "Massage & Spa", emoji: "💆", profile: {
    name: "Stillwater Spa", description: "Massage therapy and spa treatments.",
    services: [
      svc("swedish-60", "Swedish massage (60 min)", 60, "$80"),
      svc("deep-60", "Deep tissue massage (60 min)", 60, "$95"),
      svc("backneck-30", "Back & neck massage (30 min)", 30, "$50"),
      svc("hotstone-90", "Hot stone massage (90 min)", 90, "$130"),
    ],
    hours: week(h("10:00", "21:00"), h("10:00", "21:00"), h("10:00", "18:00")) } },
  { id: "physio", label: "Physiotherapist", emoji: "🦵", profile: {
    name: "Motion Physio Clinic", description: "Physiotherapy, rehab and sports injury clinic.",
    services: [
      svc("assessment", "Initial assessment", 60, "$90"),
      svc("followup", "Follow-up treatment", 45, "$70"),
      svc("dry-needling", "Dry needling session", 30, "$55"),
      svc("sports-massage", "Sports massage", 45, "$65"),
    ],
    hours: week(h("08:00", "18:00"), h("09:00", "13:00"), null) } },
  { id: "dentist", label: "Dental Practice", emoji: "🦷", profile: {
    name: "Brightside Dental", description: "General and cosmetic dentistry for the whole family.",
    services: [
      svc("checkup", "Check-up & exam", 30, "$75"),
      svc("cleaning", "Hygienist cleaning", 45, "$110"),
      svc("whitening", "Teeth whitening", 60, "$250"),
      svc("filling", "Filling", 60, "$180"),
    ],
    hours: week(h("08:00", "17:00"), null, null) } },
  { id: "trainer", label: "Personal Trainer", emoji: "🏋️", profile: {
    name: "Forge Fitness Coaching", description: "1-on-1 strength and conditioning coaching.",
    services: [
      svc("pt-60", "Personal training (60 min)", 60, "$60"),
      svc("pt-30", "Express session (30 min)", 30, "$35"),
      svc("assessment", "Fitness assessment", 45, "$45"),
      svc("nutrition", "Nutrition consult", 30, "$40"),
    ],
    hours: week(h("06:00", "21:00"), h("08:00", "14:00"), null) } },
  { id: "yoga", label: "Yoga & Pilates Studio", emoji: "🧘", profile: {
    name: "North Loft Yoga", description: "Small-group and private yoga & pilates classes.",
    services: [
      svc("private-yoga", "Private yoga session", 60, "$70"),
      svc("duo-pilates", "Duo pilates (2 people)", 60, "$90"),
      svc("beginner-intro", "Beginner intro session", 45, "$40"),
      svc("meditation", "Guided meditation", 30, "$25"),
    ],
    hours: week(h("07:00", "21:00"), h("08:00", "16:00"), h("09:00", "13:00")) } },
  { id: "mechanic", label: "Car Mechanic", emoji: "🔧", profile: {
    name: "Redline Auto Garage", description: "Independent garage: servicing, diagnostics, tyres, MOT prep.",
    services: [
      svc("oil-service", "Oil & filter service", 60, "$95"),
      svc("diagnostics", "Engine diagnostics", 45, "$60"),
      svc("tyre-change", "Tyre change (4 wheels)", 45, "$50"),
      svc("full-service", "Full service", 180, "$280"),
    ],
    hours: week(h("08:00", "18:00"), h("09:00", "14:00"), null) } },
  { id: "home-services", label: "Plumber / Electrician", emoji: "🚰", profile: {
    name: "Fixwell Home Services", description: "Plumbing and electrical call-outs. Bookings reserve an arrival window.",
    services: [
      svc("plumbing-callout", "Plumbing call-out (2h window)", 120, "$120 + parts"),
      svc("electrical-callout", "Electrical call-out (2h window)", 120, "$130 + parts"),
      svc("boiler-service", "Boiler service", 90, "$110"),
      svc("safety-check", "Electrical safety check", 120, "$150"),
    ],
    hours: week(h("08:00", "18:00"), h("09:00", "13:00"), null) } },
  { id: "pet-groomer", label: "Pet Groomer", emoji: "🐩", profile: {
    name: "The Dapper Dog", description: "Grooming for dogs of all sizes; cats by arrangement.",
    services: [
      svc("wash-dry", "Wash & blow dry", 60, "$45"),
      svc("full-groom", "Full groom", 90, "$75"),
      svc("nail-trim", "Nail trim", 15, "$15"),
      svc("puppy-intro", "Puppy intro groom", 45, "$35"),
    ],
    hours: week(h("09:00", "17:00"), h("09:00", "15:00"), null) } },
];

export function templateById(id: string): BusinessTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
