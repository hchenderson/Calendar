import { CalendarEvent } from "./types";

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

// Convert Google Calendar Event model to our CalendarEvent schema with support for specific calendar metadata
function mapGoogleEvent(gEvent: any, calendar?: GoogleCalendar): CalendarEvent {
  const startStr = gEvent.start?.dateTime || gEvent.start?.date || "";
  const endStr = gEvent.end?.dateTime || gEvent.end?.date || "";
  
  // Try parsing custom fields inside description e.g. "Category: Sports | People: Eli | Notes: bring cleats"
  let category = "Family";
  let people: string[] = [];
  let notes = gEvent.description || "";
  
  if (gEvent.description) {
    const desc = gEvent.description;
    
    // Check if category tag exists
    const catMatch = desc.match(/Category:\s*([^\s|]+)/i);
    if (catMatch && catMatch[1]) category = catMatch[1];
    
    // Check if assigned people exist
    const peopleMatch = desc.match(/People:\s*([^\n|]+)/i);
    if (peopleMatch && peopleMatch[1]) {
      people = peopleMatch[1].split(",").map((s: string) => s.trim());
    }
  }

  // Map Google Colors to custom category colors is supported.
  // Google colorId ranges from 1 to 11.
  const googleColorMap: Record<string, string> = {
    "1": "indigo",       // Lavender
    "2": "teal",         // Sage
    "3": "purple",       // Grape
    "4": "rose",         // Flamingo
    "5": "orange",       // Banana
    "6": "amber",        // Tangerine
    "7": "blue",         // Peacock
    "8": "neutral",      // Graphite
    "9": "sky",          // Blueberry
    "10": "emerald",     // Basil
    "11": "rose",        // Tomato
  };

  const resolvedColor = gEvent.colorId ? googleColorMap[gEvent.colorId] : "indigo";

  return {
    id: gEvent.id,
    title: gEvent.summary || "Unnamed Calendar Event",
    description: gEvent.description,
    start: startStr,
    end: endStr,
    location: gEvent.location,
    notes: notes,
    category: category,
    people: people,
    color: resolvedColor,
    googleEventId: gEvent.id,
    googleCalendarId: calendar?.id,
    googleCalendarName: calendar?.summary,
    googleCalendarColor: calendar?.backgroundColor,
    googleCalendarAccessRole: calendar?.accessRole
  };
}

// Fetch list of calendars linked to the Google Account
export async function fetchGoogleCalendarList(accessToken: string): Promise<GoogleCalendar[]> {
  try {
    const url = "https://www.googleapis.com/calendar/v3/users/me/calendarList";
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      }
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Google API Calendar List Error: ${res.status} - ${errText}`);
    }

    const data = await res.json();
    return (data.items || []).map((item: any) => ({
      id: item.id,
      summary: item.summary || "Unnamed Calendar",
      description: item.description,
      backgroundColor: item.backgroundColor,
      foregroundColor: item.foregroundColor,
      primary: item.primary || false,
      selected: item.selected !== undefined ? item.selected : true,
      accessRole: item.accessRole || "reader"
    }));
  } catch (error) {
    console.error("fetchGoogleCalendarList failed:", error);
    throw error;
  }
}

// Fetch events from all active / selected Google Calendars
export async function fetchGoogleEvents(accessToken: string): Promise<CalendarEvent[]> {
  try {
    const now = new Date();
    
    // Calculate rolling range based on the current real date:
    // - timeMin: 30 days before today to ensure recent past events are captured for reference
    const timeMinDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const timeMin = timeMinDate.toISOString();
    
    // - timeMax: 180 days after today to capture upcoming half-year schedules completely
    const timeMaxDate = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000);
    const timeMax = timeMaxDate.toISOString();

    // 1. Fetch available calendars
    const calendars = await fetchGoogleCalendarList(accessToken);

    // 2. Read selected calendar IDs from localStorage
    let selectedIds: string[] = [];
    try {
      const raw = localStorage.getItem("google_selected_calendar_ids");
      if (raw) {
        selectedIds = JSON.parse(raw);
      }
    } catch (e) {
      console.error("Failed to parse selected calendar IDs from localStorage:", e);
    }

    // Filter to determined active calendars (default to selected=true on Google List if none saved)
    const activeCalendars = calendars.filter(cal => {
      if (selectedIds.length > 0) {
        return selectedIds.includes(cal.id);
      }
      return cal.selected === true;
    });

    if (activeCalendars.length === 0) {
      return [];
    }

    // 3. Fetch events in parallel across all active calendars
    const fetchPromises = activeCalendars.map(async (calendar) => {
      try {
        const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar.id)}/events?orderBy=startTime&singleEvents=true&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&maxResults=100`;
        const res = await fetch(url, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json"
          }
        });

        if (!res.ok) {
          console.warn(`Failed fetching events for calendar ${calendar.summary} (${calendar.id}): status ${res.status}`);
          return [];
        }

        const data = await res.json();
        return (data.items || []).map((ev: any) => mapGoogleEvent(ev, calendar));
      } catch (err) {
        console.error(`Error requesting events for calendar ${calendar.summary}:`, err);
        return [];
      }
    });

    const results = await Promise.all(fetchPromises);
    const allEvents = results.flat();

    // Avoid duplicating exact matches of google event IDs if overlapping occurs
    const seenEventIds = new Set<string>();
    const filteredEvents: CalendarEvent[] = [];
    for (const ev of allEvents) {
      if (ev.id && !seenEventIds.has(ev.id)) {
        seenEventIds.add(ev.id);
        filteredEvents.push(ev);
      }
    }

    return filteredEvents;
  } catch (error) {
    console.error("fetchGoogleEvents failed:", error);
    throw error;
  }
}

// Create Event on Google Calendar
export async function createGoogleEvent(accessToken: string, event: CalendarEvent): Promise<CalendarEvent> {
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events`;

  // Standard descriptions mapping category and players
  const descString = `Category: ${event.category || "Family"}\nPeople: ${event.people?.join(", ") || ""}\nNotes: ${event.notes || ""}`;

  // Build Google Event payload
  // Google requires ISO 8601 strings with timezone information.
  // Add fallback timezone offset or append 'Z' for UTC.
  const startDatetime = event.start.includes("T") ? `${event.start}Z` : `${event.start}T09:00:00Z`;
  const endDatetime = event.end.includes("T") ? `${event.end}Z` : `${event.end}T18:00:00Z`;

  const body = {
    summary: event.title,
    location: event.location,
    description: descString,
    start: {
      dateTime: startDatetime,
    },
    end: {
      dateTime: endDatetime,
    },
    // We can assign matching Google Calendar colorIds (e.g. Peacock for sports, etc.)
    colorId: event.category === "Sports" ? "7" : event.category === "Medical" ? "4" : "1"
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google API Write Error: ${res.status} - ${errText}`);
  }

  const finishedEvent = await res.json();
  return mapGoogleEvent(finishedEvent);
}

// Delete Event from Google Calendar
export async function deleteGoogleEvent(accessToken: string, googleEventId: string, googleCalendarId?: string): Promise<boolean> {
  const calId = googleCalendarId || "primary";
  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${googleEventId}`;
  const res = await fetch(url, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${accessToken}`
    }
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google API Delete Error: ${res.status} - ${errText}`);
  }

  return true;
}
