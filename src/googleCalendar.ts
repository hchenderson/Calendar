import { CalendarEvent } from "./types";

// Convert Google Calendar Event model to our CalendarEvent schema
function mapGoogleEvent(gEvent: any): CalendarEvent {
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
    googleEventId: gEvent.id
  };
}

// Fetch events from Primary Google Calendar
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
    
    const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?orderBy=startTime&singleEvents=true&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&maxResults=100`;

    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      }
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Google API Read Error: ${res.status} - ${errText}`);
    }

    const data = await res.json();
    return (data.items || []).map(mapGoogleEvent);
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
export async function deleteGoogleEvent(accessToken: string, googleEventId: string): Promise<boolean> {
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${googleEventId}`;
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
