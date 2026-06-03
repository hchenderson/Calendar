import { FamilyMember, ColorRule, CalendarEvent } from "./types";

export const initialFamilyMembers: FamilyMember[] = [
  { id: "member-1", name: "Eli", color: "sky", createdAt: "2026-05-27T00:00:00Z" },
  { id: "member-2", name: "Sarah (Mom)", color: "rose", createdAt: "2026-05-27T00:00:00Z" },
  { id: "member-3", name: "Mark (Dad)", color: "amber", createdAt: "2026-05-27T00:00:00Z" },
  { id: "member-4", name: "Sophia", color: "emerald", createdAt: "2026-05-27T00:00:00Z" }
];

export const initialColorRules: ColorRule[] = [
  { id: "rule-1", type: "category", target: "Sports", color: "blue" },
  { id: "rule-2", type: "category", target: "Medical", color: "rose" },
  { id: "rule-3", type: "category", target: "School", color: "emerald" },
  { id: "rule-4", type: "category", target: "Work", color: "purple" },
  { id: "rule-5", type: "category", target: "Church", color: "amber" },
  { id: "rule-6", type: "category", target: "Travel", color: "indigo" },
  { id: "rule-7", type: "category", target: "Family", color: "sky" }
];

// Helper to construct dynamic events close to the anchor date 2026-05-27
export const getInitialEvents = (anchor: string = "2026-05-27"): CalendarEvent[] => {
  return [
    {
      id: "event-1",
      title: "Eli's Soccer Practice",
      start: `${anchor}T17:00:00`,
      end: `${anchor}T18:30:00`,
      category: "Sports",
      people: ["Eli"],
      color: "blue",
      notes: "Bring cleats & insulated water bottle",
      location: "Wellington Field B"
    },
    {
      // This overlaps with Eli's soccer practice to show conflict detection immediately!
      id: "event-2",
      title: "Dentist Visit for Eli",
      start: `${anchor}T17:30:00`,
      end: `${anchor}T18:15:00`,
      category: "Medical",
      people: ["Eli", "Sarah (Mom)"],
      color: "rose",
      notes: "New patient paperwork due",
      location: "Oakwood Pediatric Dental"
    },
    {
      id: "event-3",
      title: "Sophia's Gymnastics",
      start: `${anchor}T15:30:00`,
      end: `${anchor}T16:30:00`,
      category: "Sports",
      people: ["Sophia"],
      color: "blue",
      notes: "Hair tied back",
      location: "AcroSports Center"
    },
    {
      id: "event-4",
      title: "School Board Meeting",
      start: `${anchor}T19:00:00`,
      end: `${anchor}T20:30:00`,
      category: "School",
      people: ["Sarah (Mom)", "Mark (Dad)"],
      color: "emerald",
      notes: "Pack laptop & draft notes",
      location: "District Office Annex"
    },
    {
      id: "event-5",
      title: "Mark's Project Sync",
      start: `${anchor}T10:00:00`,
      end: `${anchor}T11:00:00`,
      category: "Work",
      people: ["Mark (Dad)"],
      color: "purple",
      notes: "Present Q2 family budgets",
      location: "Digital HQ"
    },
    // Tomorrow events (May 28, 2026)
    {
      id: "event-6",
      title: "Sophia High-School Algebra Prep",
      start: "2026-05-28T14:30:00",
      end: "2026-05-28T16:00:00",
      category: "School",
      people: ["Sophia"],
      color: "emerald",
      notes: "Chapter 4 formulas check",
      location: "Main Assembly Hall"
    },
    {
      id: "event-7",
      title: "Eli's Soccer Match VS West Lions",
      start: "2026-05-28T18:00:00",
      end: "2026-05-28T19:30:00",
      category: "Sports",
      people: ["Eli", "Mark (Dad)"],
      color: "blue",
      notes: "We're hosting snacks! Bring orange wedges",
      location: "Westside Stadium"
    },
    // Month events (Later)
    {
      id: "event-8",
      title: "Family Church Service",
      start: "2026-05-31T09:00:00",
      end: "2026-05-31T10:30:00",
      category: "Church",
      people: ["Eli", "Sarah (Mom)", "Mark (Dad)", "Sophia"],
      color: "amber",
      notes: "Sunday brunch right after",
      location: "Grace Fellowship Church"
    },
    {
      id: "event-9",
      title: "Memorial Day Beach Campout",
      start: "2026-05-30T08:00:00",
      end: "2026-05-31T18:00:00",
      category: "Travel",
      people: ["Eli", "Sarah (Mom)", "Mark (Dad)", "Sophia"],
      color: "indigo",
      notes: "Check weather report & bring sleeping pads",
      location: "Bodega Bay Dunes"
    }
  ];
};
