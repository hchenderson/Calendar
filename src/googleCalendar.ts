import { CalendarEvent, GoogleCalendar, GoogleConnectedAccount } from "./types";

// Convert Google Calendar Event model to our CalendarEvent schema with support for specific calendar metadata
function mapGoogleEvent(
  gEvent: any,
  calendar?: GoogleCalendar,
  account?: { googleUserId: string; email: string; displayName: string }
): CalendarEvent {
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

  const accountId = account?.googleUserId || "unknown-account";
  const calId = calendar?.id || "primary";
  // Composite ID: google:${googleAccountId}:${calendarId}:${eventId}
  const compositeId = `google:${accountId}:${calId}:${gEvent.id}`;

  return {
    id: compositeId,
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
    googleCalendarId: calId,
    googleCalendarName: calendar?.summary,
    googleCalendarColor: calendar?.backgroundColor,
    googleCalendarAccessRole: calendar?.accessRole,
    googleAccountId: accountId,
    googleAccountEmail: account?.email,
    googleAccountName: account?.displayName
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

// Perform automated background migration from legacy single-token storage
async function migrateLegacyTokenGracefully(): Promise<void> {
  const legacyToken = localStorage.getItem("google_calendar_access_token");
  if (!legacyToken) return;

  try {
    // 1. Fetch user info to populate account details
    const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${legacyToken}` }
    });

    if (!userRes.ok) {
      // Token is likely expired or invalid. Just clear it.
      localStorage.removeItem("google_calendar_access_token");
      return;
    }

    const userInfo = await userRes.json();
    const email = userInfo.email || "legacy@gmail.com";
    const displayName = userInfo.name || "Legacy Google User";
    const googleUserId = userInfo.sub || "legacy-sub";
    const photoURL = userInfo.picture;

    // 2. Fetch calendars
    let calendars: GoogleCalendar[] = [];
    try {
      calendars = await fetchGoogleCalendarList(legacyToken);
    } catch (e) {
      console.warn("Failed fetching calendars during legacy migration:", e);
    }

    const selectedIds = calendars.filter(c => c.selected !== false).map(c => c.id);

    const newAccount: GoogleConnectedAccount = {
      googleUserId,
      email,
      displayName,
      photoURL,
      accessToken: legacyToken,
      connectedAt: new Date().toISOString(),
      calendars,
      selectedCalendarIds: selectedIds
    };

    // 3. Save into multi-account connected list
    const rawConnected = localStorage.getItem("google_connected_accounts");
    let currentAccounts: GoogleConnectedAccount[] = [];
    if (rawConnected) {
      try {
        currentAccounts = JSON.parse(rawConnected);
      } catch (err) {
        console.error("Failed to parse accounts list during migration:", err);
      }
    }

    // Deduplicate and append
    if (!currentAccounts.some(acc => acc.googleUserId === googleUserId)) {
      currentAccounts.push(newAccount);
      localStorage.setItem("google_connected_accounts", JSON.stringify(currentAccounts));
    }

    // 4. Clean up legacy token
    localStorage.removeItem("google_calendar_access_token");
  } catch (err) {
    console.error("Failed legacy token migration:", err);
    // As a fail-safe fallback, delete single token to prevent repeated error crashes
    localStorage.removeItem("google_calendar_access_token");
  }
}

// Fetch events from ALL active/selected calendars across all connected Google Accounts
export async function fetchGoogleEvents(placeholderToken?: string | null): Promise<CalendarEvent[]> {
  // Always trigger legacy migration check first
  await migrateLegacyTokenGracefully();

  const rawAccounts = localStorage.getItem("google_connected_accounts");
  if (!rawAccounts) {
    return [];
  }

  let accounts: GoogleConnectedAccount[] = [];
  try {
    accounts = JSON.parse(rawAccounts);
  } catch (err) {
    console.error("Failed parsing google_connected_accounts:", err);
    return [];
  }

  if (accounts.length === 0) {
    return [];
  }

  const now = new Date();
  
  // Calculate rolling range based on the current real date:
  // - timeMin: 30 days before today to ensure recent past events are captured for reference
  const timeMinDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const timeMin = timeMinDate.toISOString();
  
  // - timeMax: 180 days after today to capture upcoming half-year schedules completely
  const timeMaxDate = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000);
  const timeMax = timeMaxDate.toISOString();

  const allFetchedEvents: CalendarEvent[] = [];
  let accountsUpdated = false;

  for (let i = 0; i < accounts.length; i++) {
    const acc = accounts[i];
    
    // Skip if marked expired to prevent redundant loading spinners or console errors
    if (acc.tokenExpired) {
      continue;
    }

    try {
      // Filter list of active calendars
      const activeCalendars = acc.calendars.filter(cal => {
        if (acc.selectedCalendarIds && acc.selectedCalendarIds.length > 0) {
          return acc.selectedCalendarIds.includes(cal.id);
        }
        return cal.selected !== false;
      });

      if (activeCalendars.length === 0) {
        continue;
      }

      // Fetch events in parallel for this account
      const fetchPromises = activeCalendars.map(async (calendar) => {
        try {
          const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar.id)}/events?orderBy=startTime&singleEvents=true&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&maxResults=100`;
          const res = await fetch(url, {
            method: "GET",
            headers: {
              Authorization: `Bearer ${acc.accessToken}`,
              "Content-Type": "application/json"
            }
          });

          if (res.status === 401 || res.status === 403) {
            throw { status: res.status, message: "Token expired or unauthorized" };
          }

          if (!res.ok) {
            console.warn(`Failed fetching events for calendar ${calendar.summary} (${calendar.id}): status ${res.status}`);
            return [];
          }

          const data = await res.json();
          return (data.items || []).map((ev: any) => mapGoogleEvent(ev, calendar, acc));
        } catch (err: any) {
          if (err.status === 401 || err.status === 403) {
            throw err; // rethrow to handle at account level
          }
          console.error(`Error requesting events for calendar ${calendar.summary}:`, err);
          return [];
        }
      });

      const results = await Promise.all(fetchPromises);
      allFetchedEvents.push(...results.flat());
    } catch (authErr: any) {
      if (authErr.status === 401 || authErr.status === 403) {
        console.warn(`Access token for ${acc.email} expired. Marking account reconnect needed.`);
        acc.tokenExpired = true;
        accountsUpdated = true;
      } else {
        console.error(`Failed to sync account events for ${acc.email}:`, authErr);
      }
    }
  }

  // Persist updated account expiration states if mutated during the run
  if (accountsUpdated) {
    localStorage.setItem("google_connected_accounts", JSON.stringify(accounts));
  }

  // Avoid duplicating exact matches of google composite event IDs
  const seenEventIds = new Set<string>();
  const filteredEvents: CalendarEvent[] = [];
  for (const ev of allFetchedEvents) {
    if (ev.id && !seenEventIds.has(ev.id)) {
      seenEventIds.add(ev.id);
      filteredEvents.push(ev);
    }
  }

  return filteredEvents;
}

// Create Event on Google Calendar
export async function createGoogleEvent(
  accessToken: string,
  event: CalendarEvent,
  targetAccountId?: string,
  targetCalendarId?: string
): Promise<CalendarEvent> {
  let tokenToUse = accessToken;
  let calId = targetCalendarId || "primary";
  let targetAccountInfo: { googleUserId: string; email: string; displayName: string } | undefined = undefined;

  const raw = localStorage.getItem("google_connected_accounts");
  if (raw) {
    try {
      const accounts: GoogleConnectedAccount[] = JSON.parse(raw);
      if (accounts.length > 0) {
        let account = accounts[0]; // default to first
        if (targetAccountId) {
          const match = accounts.find(a => a.googleUserId === targetAccountId);
          if (match) account = match;
        }
        tokenToUse = account.accessToken;
        targetAccountInfo = account;
        if (!targetCalendarId) {
          const primaryCal = account.calendars.find(c => c.primary);
          calId = primaryCal ? primaryCal.id : "primary";
        } else {
          // Find calendar corresponding metadata for mapGoogleEvent fallback mapping
          const matchedCal = account.calendars.find(c => c.id === targetCalendarId);
          if (matchedCal) calId = matchedCal.id;
        }
      }
    } catch (e) {
      console.error("Failed loading multi-account metadata in Google Event creation:", e);
    }
  }

  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events`;

  // Standard descriptions mapping category and players
  const descString = `Category: ${event.category || "Family"}\nPeople: ${event.people?.join(", ") || ""}\nNotes: ${event.notes || ""}`;

  // Build Google Event payload
  const startDatetime = event.start.includes("T") ? `${event.start}Z` : `${event.start}T09:00:00Z`;
  const endDatetime = event.end.includes("T") ? `${event.end}Z` : `${event.end}T18:00:00Z`;

  const body = {
    summary: event.title,
    location: event.notes || "",
    description: descString,
    start: {
      dateTime: startDatetime,
    },
    end: {
      dateTime: endDatetime,
    },
    colorId: event.category === "Sports" ? "7" : event.category === "Medical" ? "4" : "1"
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tokenToUse}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google API Write Error: ${res.status} - ${errText}`);
  }

  const finishedEvent = await res.json();
  const calendarMetadata = raw ? JSON.parse(raw).find((a: any) => a.googleUserId === targetAccountInfo?.googleUserId)?.calendars?.find((c: any) => c.id === calId) : undefined;
  return mapGoogleEvent(finishedEvent, calendarMetadata, targetAccountInfo);
}

// Delete Event from Google Calendar
export async function deleteGoogleEvent(
  accessToken: string,
  googleEventId: string,
  googleCalendarId?: string,
  googleAccountId?: string
): Promise<boolean> {
  let tokenToUse = accessToken;
  if (googleAccountId) {
    const raw = localStorage.getItem("google_connected_accounts");
    if (raw) {
      try {
        const accounts: GoogleConnectedAccount[] = JSON.parse(raw);
        const match = accounts.find(a => a.googleUserId === googleAccountId);
        if (match && match.accessToken) {
          tokenToUse = match.accessToken;
        }
      } catch (e) {
        console.error("deleteGoogleEvent failed finding requested account matching token:", e);
      }
    }
  }

  const calId = googleCalendarId || "primary";
  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events/${googleEventId}`;
  
  const res = await fetch(url, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${tokenToUse}`
    }
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google API Delete Error: ${res.status} - ${errText}`);
  }

  return true;
}
