import React, { useState } from "react";
import { Plus, Calendar, Clock, MapPin, Tag, User, AlertTriangle, ChevronLeft, ChevronRight, Check, Trash2, CalendarDays, Eye } from "lucide-react";
import { CalendarEvent, FamilyMember, ColorRule } from "../types";

interface CommandCalendarProps {
  events: CalendarEvent[];
  familyMembers: FamilyMember[];
  colorRules: ColorRule[];
  onAddEvent: (event: CalendarEvent) => void;
  onDeleteEvent: (id: string) => void;
  anchorDate: string; // "2026-05-27" YYYY-MM-DD
  fontSize: "small" | "medium" | "large" | "xlarge";
  density: "compact" | "normal" | "large";
}

const hoursArray = Array.from({ length: 15 }, (_, i) => i + 8); // 8:00 AM to 10:00 PM (22:00)

export default function CommandCalendar({
  events,
  familyMembers,
  colorRules,
  onAddEvent,
  onDeleteEvent,
  anchorDate,
  fontSize,
  density
}: CommandCalendarProps) {
  const [viewMode, setViewMode] = useState<"day" | "week" | "month">("week");
  const [currentDateString, setCurrentDateString] = useState<string>(anchorDate);
  const [isAddingEvent, setIsAddingEvent] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteTitle, setConfirmDeleteTitle] = useState<string>("");

  // Form states for manual event insertion
  const [formTitle, setFormTitle] = useState("");
  const [formDate, setFormDate] = useState(anchorDate);
  const [formTime, setFormTime] = useState("17:00");
  const [formDuration, setFormDuration] = useState("60"); // minutes
  const [formCategory, setFormCategory] = useState("Sports");
  const [formPeople, setFormPeople] = useState<string[]>([]);
  const [formNotes, setFormNotes] = useState("");
  const [formLocation, setFormLocation] = useState("");

  // Resolves color based on rule
  const getEventClassColor = (event: CalendarEvent) => {
    // 1. Check if category rules apply
    if (event.category) {
      const categoryRule = colorRules.find(r => r.type === "category" && r.target.toLowerCase() === event.category?.toLowerCase());
      if (categoryRule) return categoryRule.color;
    }
    
    // 2. Check if primary custom color is on event
    if (event.color) return event.color;

    // 3. Fallback to first member's color
    if (event.people && event.people.length > 0) {
      const firstPerson = familyMembers.find(m => m.name.toLowerCase() === event.people?.[0].toLowerCase());
      if (firstPerson) return firstPerson.color;
    }

    return "sky";
  };

  // Conflict Detection Algorithm
  // Warn if two events overlap for the SAME person.
  const checkConflicts = (currentEvents: CalendarEvent[]) => {
    return currentEvents.map(ev => {
      let isConflict = false;
      const conflictList: string[] = [];

      // Check against other events
      currentEvents.forEach(other => {
        if (ev.id === other.id) return;

        // Check if dates match list
        const evDate = ev.start.split("T")[0];
        const otherDate = other.start.split("T")[0];
        if (evDate !== otherDate) return;

        // Check if there are common persons
        const commonPeople = ev.people?.filter(p => other.people?.includes(p)) || [];
        if (commonPeople.length === 0) return;

        // Check time overlapping
        // parse hour times
        const evStartStr = ev.start.split("T")[1];
        const evEndStr = ev.end.split("T")[1];
        const otherStartStr = other.start.split("T")[1];
        const otherEndStr = other.end.split("T")[1];

        if (evStartStr && evEndStr && otherStartStr && otherEndStr) {
          const evS = timeStrToMinutes(evStartStr);
          const evE = timeStrToMinutes(evEndStr);
          const otherS = timeStrToMinutes(otherStartStr);
          const otherE = timeStrToMinutes(otherEndStr);

          // Overlap: start1 < end2 AND start2 < end1
          if (evS < otherE && otherS < evE) {
            isConflict = true;
            commonPeople.forEach(p => {
              const msg = `${p} is double-booked with "${other.title}"`;
              if (!conflictList.includes(msg)) {
                conflictList.push(msg);
              }
            });
          }
        }
      });

      return {
        ...ev,
        isConflict,
        conflictWith: conflictList
      };
    });
  };

  const timeStrToMinutes = (timeStr: string) => {
    const parts = timeStr.split(":");
    return parseInt(parts[0]) * 60 + parseInt(parts[1] || "0");
  };

  const processedEvents = checkConflicts(events);

  // Filter events for the current displayed day date context
  const getDayEvents = (dateStr: string) => {
    return processedEvents.filter(e => e.start.split("T")[0] === dateStr);
  };

  // Adjust Date anchor
  const stepDate = (days: number) => {
    const current = new Date(currentDateString);
    current.setDate(current.getDate() + days);
    setCurrentDateString(current.toISOString().split("T")[0]);
  };

  const handleCreateManualEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;

    const [hours, mins] = formTime.split(":").map(Number);
    const durationMins = parseInt(formDuration);
    
    const startHourStr = hours.toString().padStart(2, '0');
    const startMinStr = mins.toString().padStart(2, '0');
    
    const endTotalMins = hours * 60 + mins + durationMins;
    const endHours = Math.floor(endTotalMins / 60) % 24;
    const endMins = endTotalMins % 60;
    
    const endHourStr = endHours.toString().padStart(2, '0');
    const endMinStr = endMins.toString().padStart(2, '0');

    const newEvent: CalendarEvent = {
      id: "ev-" + Date.now(),
      title: formTitle,
      start: `${formDate}T${startHourStr}:${startMinStr}:00`,
      end: `${formDate}T${endHourStr}:${endMinStr}:00`,
      category: formCategory,
      people: formPeople,
      notes: formNotes ? formNotes : undefined,
      location: formLocation ? formLocation : undefined,
    };

    onAddEvent(newEvent);
    
    // reset
    setFormTitle("");
    setFormNotes("");
    setFormLocation("");
    setFormPeople([]);
    setIsAddingEvent(false);
  };

  const handleTogglePersonChoice = (name: string) => {
    if (formPeople.includes(name)) {
      setFormPeople(formPeople.filter(p => p !== name));
    } else {
      setFormPeople([...formPeople, name]);
    }
  };

  const handleDeleteWithConfirm = (eventId: string, title: string) => {
    const found = events.find(e => e.id === eventId);
    if (found && (found.googleCalendarAccessRole === "reader" || found.googleCalendarAccessRole === "freeBusyReader")) {
      return; // Safety guard: read-only calendar events cannot be deleted
    }
    setConfirmDeleteId(eventId);
    setConfirmDeleteTitle(title);
  };

  // Render font classes mapped to preferences
  const getFontMultiplierClass = () => {
    if (fontSize === "small") return "text-xs";
    if (fontSize === "large") return "text-base";
    if (fontSize === "xlarge") return "text-lg";
    return "text-sm";
  };

  const getPaddingClass = () => {
    if (density === "compact") return "p-1.5 md:p-2";
    if (density === "large") return "p-4.5 md:p-6";
    return "p-3 md:p-4";
  };

  // Generate 7 days of the week starting from current displayed date's Sunday
  const getWeekDates = (dateStr: string) => {
    const cur = new Date(dateStr);
    const dayOfWeek = cur.getDay(); // 0 is Sunday, 1 is Monday ...
    const sundayOffset = -dayOfWeek;
    
    const dates = [];
    for (let i = 0; i < 7; i++) {
      const temp = new Date(cur);
      temp.setDate(temp.getDate() + sundayOffset + i);
      dates.push(temp.toISOString().split("T")[0]);
    }
    return dates;
  };

  const weekDates = getWeekDates(currentDateString);
  const weekDaysShort = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-205 dark:border-slate-800 rounded-2xl flex flex-col h-full shadow-lg overflow-hidden transition-all duration-300">
      
      {/* Calendar Header with toggles */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        
        {/* Navigation title */}
        <div className="flex items-center gap-3">
          <div className="flex bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-0.5">
            <button onClick={() => stepDate(-1)} className="p-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
              <ChevronLeft size={14} />
            </button>
            <span className="px-2 py-1.5 text-xs font-bold font-mono text-slate-800 dark:text-slate-200">
              {currentDateString === anchorDate ? "Today" : currentDateString}
            </span>
            <button onClick={() => stepDate(1)} className="p-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
              <ChevronRight size={14} />
            </button>
          </div>
          
          <span className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <CalendarDays size={16} className="text-indigo-600" />
            <span>Family Schedule Grid</span>
          </span>
        </div>

        {/* View Mode controls */}
        <div className="flex items-center gap-2">
          <div className="flex bg-slate-200/60 dark:bg-slate-800/80 rounded-xl p-0.5 border border-transparent dark:border-slate-850">
            {(["day", "week", "month"] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setViewMode(mode)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition-all cursor-pointer ${
                  viewMode === mode
                    ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {mode} View
              </button>
            ))}
          </div>

          <button
            onClick={() => setIsAddingEvent(!isAddingEvent)}
            className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-3 py-1.5 flex items-center gap-1 text-xs font-semibold transition-all shadow-sm cursor-pointer"
          >
            <Plus size={14} className="text-white" />
            <span>Schedule</span>
          </button>
        </div>
      </div>

      {/* Main viewport calendar container */}
      <div className="flex-1 overflow-y-auto p-4 select-none relative min-h-0 min-w-0">
        
        {/* POPUP: ADD EVENT DIALOG FORM */}
        {isAddingEvent && (
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <form
              onSubmit={handleCreateManualEvent}
              className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl w-full max-w-md shadow-2xl space-y-4 animate-fade-in text-slate-800 dark:text-slate-200 select-text"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-900 pb-2.5">
                <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Calendar size={16} className="text-indigo-600" />
                  <span>Manual Time Entry</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setIsAddingEvent(false)}
                  className="text-xs text-slate-400 hover:text-slate-600 px-2 py-1 rounded hover:bg-slate-50 dark:hover:bg-slate-900"
                >
                  Cancel
                </button>
              </div>

              <div className="space-y-3.5 text-xs">
                {/* Event Name */}
                <div className="space-y-1">
                  <label className="font-medium text-slate-500">Event Title *</label>
                  <input
                    type="text"
                    required
                    placeholder="E.g. Piano Concert"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg p-2 focus:ring-1 focus:ring-indigo-500 font-medium"
                  />
                </div>

                {/* Date and Time selectors */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="font-medium text-slate-500">Date</label>
                    <input
                      type="date"
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg p-1.5"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-slate-500">Time</label>
                    <input
                      type="time"
                      value={formTime}
                      onChange={(e) => setFormTime(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg p-1.5"
                    />
                  </div>
                </div>

                {/* Duration and Category */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="font-medium text-slate-500">Duration (mins)</label>
                    <select
                      value={formDuration}
                      onChange={(e) => setFormDuration(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg p-1.5"
                    >
                      <option value="30">30 minutes</option>
                      <option value="45">45 minutes</option>
                      <option value="60">1 hour</option>
                      <option value="90">1.5 hours</option>
                      <option value="120">2 hours</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-medium text-slate-500">Category Tag</label>
                    <select
                      value={formCategory}
                      onChange={(e) => setFormCategory(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg p-1.5"
                    >
                      <option value="School">School</option>
                      <option value="Work">Work</option>
                      <option value="Church">Church</option>
                      <option value="Sports">Sports</option>
                      <option value="Medical">Medical</option>
                      <option value="Travel">Travel</option>
                      <option value="Family">Family</option>
                    </select>
                  </div>
                </div>

                {/* Assign to People */}
                <div className="space-y-1">
                  <label className="font-medium text-slate-500 block">Assign to Family Members</label>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {familyMembers.map(m => {
                      const isPicked = formPeople.includes(m.name);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleTogglePersonChoice(m.name)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border flex items-center gap-1 transition-all cursor-pointer ${
                            isPicked
                              ? `bg-${m.color}-500 border-${m.color}-500 text-white`
                              : "bg-slate-50 dark:bg-slate-900 border-slate-300 dark:border-slate-850 text-slate-650"
                          }`}
                        >
                          {isPicked && <Check size={10} />}
                          <span>{m.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Prep Notes */}
                <div className="space-y-1">
                  <label className="font-medium text-slate-500">Reminders / Bring List (Prep Notes)</label>
                  <input
                    type="text"
                    placeholder="e.g. Bring cleats, pack lunch, payment due"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg p-2"
                  />
                </div>

                {/* Location */}
                <div className="space-y-1">
                  <label className="font-medium text-slate-500">Location</label>
                  <input
                    type="text"
                    placeholder="e.g. Field B, District Annex"
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-lg p-2"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl py-2 text-xs font-bold flex items-center justify-center gap-1 shadow-md cursor-pointer"
              >
                <Plus size={14} className="text-white" />
                <span>Publish to Calendar</span>
              </button>
            </form>
          </div>
        )}

        {/* VIEW 1: SINGLE DAY GRID VIEW */}
        {viewMode === "day" && (
          <div className="space-y-4">
            <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-850 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-505 dark:text-slate-400">Total items on this day:</span>
              <span className="text-xs font-extrabold text-indigo-600 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2.5 py-1 rounded-lg">
                {getDayEvents(currentDateString).length} events
              </span>
            </div>

            {/* List timeline cards */}
            <div className="space-y-3">
              {getDayEvents(currentDateString).map((e) => {
                const colorTheme = getEventClassColor(e);
                const isSmsType = e.isSmsEvent;
                return (
                  <div
                    key={e.id}
                    className={`relative rounded-2xl border bg-white dark:bg-slate-900 pl-4 pr-3 ${getPaddingClass()} ${
                      e.isConflict
                        ? "border-rose-500/60 shadow-md ring-1 ring-rose-500/20"
                        : `border-slate-200 dark:border-slate-800`
                    }`}
                  >
                    {/* Left category accent strip */}
                    <div className={`absolute top-0 bottom-0 left-0 w-1.5 rounded-l-2xl bg-${colorTheme}-500`} />

                    <div className="flex justify-between items-start">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-${colorTheme}-100 dark:bg-${colorTheme}-950/25 text-${colorTheme}-700 dark:text-${colorTheme}-400`}>
                            {e.category || "General"}
                          </span>
                          {e.googleCalendarName && (
                            <span
                              className="px-2 py-0.5 rounded-lg text-[9px] font-bold flex items-center gap-1.5 text-slate-755 dark:text-slate-300 border border-slate-200/50 dark:border-slate-800 bg-white/40 dark:bg-slate-900/40"
                              style={{ borderLeft: `3px solid ${e.googleCalendarColor || '#6366f1'}` }}
                            >
                              <span className="w-1.5 h-1.5 rounded-full shrink-0 animate-pulse" style={{ backgroundColor: e.googleCalendarColor || '#6366f1' }} />
                              <span>
                                {e.googleAccountName ? `${e.googleAccountName}: ` : ""}
                                {e.googleCalendarName}
                              </span>
                            </span>
                          )}
                          {isSmsType && (
                            <span className="bg-indigo-50 border border-indigo-200 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400 dark:border-indigo-900 px-2 py-0.5 rounded-lg text-[9px] font-semibold flex items-center gap-0.5">
                              <span>By SMS</span>
                            </span>
                          )}
                          {e.isConflict && (
                            <div className="flex items-center gap-1 px-2.5 py-0.5 bg-rose-50 dark:bg-rose-950/20 border border-rose-250 text-rose-750 dark:text-rose-400 rounded-lg text-[9px] font-bold">
                              <AlertTriangle size={10} className="text-rose-500" />
                              <span>Double Booking Conflict</span>
                            </div>
                          )}
                        </div>

                        <h5 className={`font-bold text-slate-900 dark:text-slate-100 ${getFontMultiplierClass()}`}>
                          {e.title}
                        </h5>

                        {/* Times and Locations row */}
                        <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-500 font-mono">
                          <div className="flex items-center gap-1">
                            <Clock size={12} className="text-slate-400" />
                            <span>
                              {e.start.split("T")[1]?.substring(0,5) || e.start} - {e.end.split("T")[1]?.substring(0,5) || e.end}
                            </span>
                          </div>
                          {e.location && (
                            <div className="flex items-center gap-1">
                              <MapPin size={12} className="text-slate-400" />
                              <span className="text-slate-550 dark:text-slate-400">{e.location}</span>
                            </div>
                          )}
                        </div>

                        {/* Profiles assigned */}
                        {e.people && e.people.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {e.people.map(person => {
                              const pm = familyMembers.find(m => m.name.toLowerCase() === person.toLowerCase());
                              return (
                                <span
                                  key={person}
                                  className={`px-2.5 py-0.7 rounded-full text-[10px] font-bold border flex items-center gap-1 ${
                                    pm 
                                      ? `bg-${pm.color}-500/10 border-${pm.color}-500/30 text-${pm.color}-600 dark:text-${pm.color}-400`
                                      : "bg-slate-100 border-slate-200 text-slate-600"
                                  }`}
                                >
                                  <User size={9} />
                                  <span>{person}</span>
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {/* Prep Notes */}
                        {e.notes && (
                          <div className="mt-2.5 p-2 bg-slate-50 dark:bg-slate-950/40 rounded-xl border border-slate-150 dark:border-slate-850 text-xs text-indigo-700 dark:text-indigo-400 italic">
                            <span className="font-bold font-sans not-italic text-slate-500 block text-[10px] uppercase mb-0.5">Bring List / Notes:</span>
                            "{e.notes}"
                          </div>
                        )}

                        {/* Conflict Explanation messages */}
                        {e.isConflict && e.conflictWith && (
                          <div className="mt-2 p-2 bg-rose-500/10 border border-rose-500/20 rounded-xl space-y-1">
                            {e.conflictWith.map((msg, idx) => (
                              <p key={idx} className="text-[10px] font-semibold text-rose-700 dark:text-rose-450 flex items-center gap-1">
                                <AlertTriangle size={11} className="text-rose-500 shrink-0" />
                                <span>{msg}</span>
                              </p>
                            ))}
                          </div>
                        )}
                      </div>

                      {(!e.googleEventId || (e.googleCalendarAccessRole !== "reader" && e.googleCalendarAccessRole !== "freeBusyReader")) ? (
                        <button
                          onClick={() => handleDeleteWithConfirm(e.id, e.title)}
                          className="text-slate-400 hover:text-rose-500 p-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-950 transition-colors cursor-pointer"
                          title="Delete Calendar Event"
                        >
                          <Trash2 size={13} />
                        </button>
                      ) : (
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 font-extrabold px-2 py-1 select-none whitespace-nowrap bg-slate-55 dark:bg-slate-950 rounded-lg border border-slate-100 dark:border-slate-850 uppercase tracking-wider scale-90">
                          View Only
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
              {getDayEvents(currentDateString).length === 0 && (
                <div className="text-center py-10 bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-205 dark:border-slate-850 rounded-2xl">
                  <Calendar size={24} className="text-slate-300 mx-auto mb-2" />
                  <p className="text-xs text-slate-450 italic">No schedules for this day. Click "+" to create a new one.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW 2: 7-DAY WEEK VIEW GRID */}
        {viewMode === "week" && (
          <div className="grid grid-cols-1 sm:grid-cols-7 gap-2.5 h-full">
            {weekDates.map((dateStr, idx) => {
              const dayEvents = getDayEvents(dateStr);
              const isToday = dateStr === anchorDate;
              return (
                <div
                  key={dateStr}
                  className={`flex flex-col min-h-[140px] rounded-2xl border pb-2 transition-all ${
                    isToday
                      ? "bg-indigo-50/20 border-indigo-500/40 shadow-sm shadow-indigo-100 dark:shadow-none"
                      : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-850"
                  }`}
                >
                  {/* Day header strip */}
                  <div className={`p-2.5 rounded-t-2xl flex justify-between items-center ${
                    isToday ? "bg-indigo-500 text-white" : "bg-slate-100 dark:bg-slate-900 text-slate-705 dark:text-slate-300"
                  }`}>
                    <span className="text-xs font-extrabold">{weekDaysShort[idx]}</span>
                    <span className="text-xs font-mono font-bold leading-none">
                      {dateStr.split("-")[2]}
                    </span>
                  </div>

                  {/* Day event list dots/mini representation */}
                  <div className="flex-1 p-2 space-y-2 overflow-y-auto max-h-[400px]">
                    {dayEvents.map(e => {
                      const col = getEventClassColor(e);
                      return (
                        <div
                          key={e.id}
                          className={`p-2 rounded-xl text-[10px] leading-tight font-medium border text-slate-800 dark:text-slate-200 relative group pl-2.5 ${
                            e.isConflict
                              ? "bg-rose-50 dark:bg-rose-950/20 border-rose-300 dark:border-rose-900"
                              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-850"
                          }`}
                        >
                          <div className={`absolute top-1 bottom-1 left-0.5 w-1 rounded-full bg-${col}-500`} />
                          <div className="flex justify-between items-start gap-1">
                            <span className="font-extrabold block truncate line-clamp-2">{e.title}</span>
                            {(!e.googleEventId || (e.googleCalendarAccessRole !== "reader" && e.googleCalendarAccessRole !== "freeBusyReader")) && (
                              <button
                                onClick={() => handleDeleteWithConfirm(e.id, e.title)}
                                className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-500 transition-opacity p-0.5 whitespace-nowrap cursor-pointer"
                                title="Delete Item"
                              >
                                <Trash2 size={9} />
                              </button>
                            )}
                          </div>
                          
                          <div className="flex flex-wrap items-center justify-between gap-1 mt-1">
                            <span className="text-[9px] text-slate-400 font-mono">
                              {e.start.split("T")[1]?.substring(0,5)}
                            </span>
                            {e.googleCalendarName && (
                              <span className="text-[7.5px] font-extrabold text-slate-400 dark:text-slate-400 flex items-center gap-0.5 uppercase tracking-wider truncate max-w-[80px]">
                                <span className="w-1 h-1 rounded-full shrink-0" style={{ backgroundColor: e.googleCalendarColor || '#6366f1' }} />
                                <span className="truncate">
                                  {e.googleAccountName ? `${e.googleAccountName.split(' ')[0]}: ` : ""}
                                  {e.googleCalendarName}
                                </span>
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {dayEvents.length === 0 && (
                      <div className="h-full flex items-center justify-center p-2">
                        <span className="text-[9px] text-slate-400 italic text-center">Empty</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* VIEW 3: FULL MONTHLY CALENDAR GRID */}
        {viewMode === "month" && (
          <div className="space-y-3 font-medium">
            <div className="text-center bg-slate-50 dark:bg-slate-950 py-2 border border-slate-200 dark:border-slate-850 rounded-xl text-xs font-bold font-sans">
              MAY 2026
            </div>
            
            {/* Week days columns */}
            <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              {weekDaysShort.map(d => <span key={d}>{d}</span>)}
            </div>

            {/* Calendar dates cells */}
            <div className="grid grid-cols-7 gap-1.5 select-none">
              {/* Padding for May 2026 starts on Friday (idx 5 when week starts on Sunday) */}
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={`empty-${i}`} className="aspect-square bg-slate-50/40 dark:bg-slate-955/20 border border-slate-100 dark:border-slate-900 rounded-xl" />
              ))}
              
              {/* May has 31 days */}
              {Array.from({ length: 31 }).map((_, i) => {
                const dayNum = i + 1;
                const formattedDate = `2026-05-${dayNum.toString().padStart(2, '0')}`;
                const mEvents = getDayEvents(formattedDate);
                const isToday = formattedDate === anchorDate;
                
                return (
                  <div
                    key={formattedDate}
                    onClick={() => {
                      setCurrentDateString(formattedDate);
                      setViewMode("day");
                    }}
                    className={`aspect-square p-1.5 rounded-xl border flex flex-col justify-between transition-all cursor-pointer ${
                      isToday
                        ? "bg-indigo-500/15 border-indigo-500"
                        : "bg-slate-50 dark:bg-slate-950 border-slate-150 dark:border-slate-850 hover:bg-slate-100 dark:hover:bg-slate-900"
                    }`}
                  >
                    <span className={`text-[10px] font-mono font-bold leading-none ${
                      isToday ? "text-indigo-600 dark:text-indigo-400" : "text-slate-600 dark:text-slate-350"
                    }`}>
                      {dayNum}
                    </span>

                    {/* Show colored micro indicators */}
                    <div className="flex flex-wrap gap-0.5 justify-start">
                      {mEvents.slice(0, 3).map((e) => {
                        const cl = getEventClassColor(e);
                        return (
                          <div
                            key={e.id}
                            className={`w-1.5 h-1.5 rounded-full bg-${cl}-500 shadow-xs`}
                            title={e.title}
                          />
                        );
                      })}
                      {mEvents.length > 3 && (
                        <div className="text-[8px] leading-none font-bold text-slate-400 font-mono">
                          +{mEvents.length - 3}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

      </div>

      {/* Custom Confirmation Modal */}
      {confirmDeleteId && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 border border-slate-205 dark:border-slate-800 rounded-2xl p-5 max-w-sm w-full shadow-xl space-y-4">
            <div className="flex items-center gap-3 text-rose-500">
              <div className="p-2 bg-rose-50 dark:bg-rose-955/40 rounded-xl text-rose-600 dark:text-rose-450 shrink-0">
                <Trash2 size={18} />
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Delete Calendar Event?</h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Are you sure you want to permanently remove <span className="font-extrabold text-slate-850 dark:text-slate-200">"{confirmDeleteTitle}"</span>? This action will be synchronized across all household tablet dashboards.
            </p>
            <div className="flex gap-2 justify-end pt-1">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteId(null);
                  setConfirmDeleteTitle("");
                }}
                className="px-3 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmDeleteId) {
                    onDeleteEvent(confirmDeleteId);
                  }
                  setConfirmDeleteId(null);
                  setConfirmDeleteTitle("");
                }}
                className="px-3.5 py-1.5 bg-rose-500 hover:bg-rose-600 active:scale-95 text-white border border-rose-600 rounded-lg text-xs font-semibold shadow-xs cursor-pointer transition-all"
              >
                Delete Event
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
