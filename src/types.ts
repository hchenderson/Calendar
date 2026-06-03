export interface UserPreference {
  userId: string;
  theme: "light" | "dark";
  fontSize: "small" | "medium" | "large" | "xlarge";
  density: "compact" | "normal" | "large";
  wallMode: boolean;
  smsNumber?: string;
  updatedAt: string;
}

export interface FamilyMember {
  id: string;
  name: string;
  color: string; // Tailind class name or hex code (e.g. "sky-500", "emerald-500", "orange-500")
  role?: "Owner" | "Admin" | "Family Member" | "Viewer" | "Child";
  pinCode?: string;
  createdAt: string;
}

export interface ColorRule {
  id: string;
  type: "person" | "category" | "calendar";
  target: string; // Name of person, category (e.g. "Sports"), or "Primary"
  color: string;
}

export interface SmsPhoneMapping {
  phoneNumber: string;
  userId: string;
  userName: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  start: string; // ISO string or dynamic date string
  end: string;   // ISO string or dynamic date string
  location?: string;
  notes?: string;
  category?: string; // School, Work, Church, Sports, Medical, Travel, Family
  people?: string[]; // Assigned family member names or IDs
  color?: string; // Hex color string or Tailwind color identifier
  isSmsEvent?: boolean;
  isConflict?: boolean;
  conflictWith?: string[];
  googleEventId?: string; // reference back to Google Calendar if sync occurs
  googleCalendarId?: string;
  googleCalendarName?: string;
  googleCalendarColor?: string;
  googleCalendarAccessRole?: "owner" | "writer" | "reader" | "freeBusyReader";
  googleAccountId?: string;
  googleAccountEmail?: string;
  googleAccountName?: string;
}

export interface GoogleCalendar {
  id: string;
  summary: string;
  description?: string;
  backgroundColor?: string;
  foregroundColor?: string;
  primary?: boolean;
  selected?: boolean;
  accessRole: "owner" | "writer" | "reader" | "freeBusyReader";
}

export interface GoogleConnectedAccount {
  googleUserId: string;
  email: string;
  displayName: string;
  photoURL?: string;
  accessToken: string;
  connectedAt: string;
  calendars: GoogleCalendar[];
  selectedCalendarIds: string[];
  tokenExpired?: boolean;
}

export interface SmsSimulatorMessage {
  id: string;
  text: string;
  sender: "user" | "system";
  timestamp: string;
  parsedResult?: ParsedSmsEvent | null;
  status: "success" | "clarification" | "error" | "idle";
}

export interface ParsedSmsEvent {
  title: string | null;
  date: string | null; // e.g. "2026-05-28"
  time: string | null; // e.g. "18:00"
  person: string[] | null;
  category: string | null;
  color: string | null;
  notes: string | null;
  location: string | null;
  ambiguous: boolean;
  clarificationQuestion: string | null;
}
