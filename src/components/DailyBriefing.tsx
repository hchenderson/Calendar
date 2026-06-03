import React, { useState, useEffect } from "react";
import { Sparkles, Calendar, Clock, AlertTriangle, Coffee, MapPin, RefreshCw } from "lucide-react";
import { CalendarEvent, FamilyMember } from "../types";

interface DailyBriefingProps {
  events: CalendarEvent[];
  familyMembers: FamilyMember[];
  anchorDate: string; // "2026-05-27"
}

export default function DailyBriefing({ events, familyMembers, anchorDate }: DailyBriefingProps) {
  const [briefingText, setBriefingText] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Extract events for today
  const todayEvents = events.filter(e => e.start.split("T")[0] === anchorDate);

  // Generate a robust unique cache key for today's specific set of events
  const todayEventsKey = `${todayEvents.length}_${todayEvents.map(e => `${e.id}-${e.title}`).join("|")}`;
  const cacheKey = `family_command_briefing_${anchorDate}_${todayEventsKey}`;

  // Get dynamic AI briefing from express backend
  const fetchBriefing = async (bypassCache: boolean = false) => {
    setIsLoading(true);
    
    // Check if we can load from sessionStorage cache
    if (!bypassCache) {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        setBriefingText(cached);
        setIsLoading(false);
        return;
      }
    }

    try {
      const res = await fetch("/api/daily-briefing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          events: todayEvents,
          familyMembers: familyMembers,
          date: anchorDate
        })
      });
      const data = await res.json();
      const briefingResult = data.briefing || "Welcome back! Keep an eye on overlaps today.";
      
      setBriefingText(briefingResult);
      // Save to cache
      sessionStorage.setItem(cacheKey, briefingResult);
    } catch (err) {
      console.error("Failed to generate briefing:", err);
      setBriefingText("Good morning! Checking today's calendar, you have active items on the board. Pack backpacks carefully.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchBriefing(false);
  }, [anchorDate, todayEventsKey]); // Track primitive values to bypass array reference loops entirely!

  return (
    <div className="bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/20 hover:border-amber-550/30 rounded-2xl p-4 md:p-5 flex flex-col md:flex-row gap-4 items-stretch justify-between shadow-xs transition-all duration-300">
      
      {/* Editorial AI Bulletin Box Left */}
      <div className="flex-1 space-y-2 select-text">
        <div className="flex items-center gap-2">
          <Sparkles className="text-amber-500 animate-pulse" size={17} />
          <h3 className="font-extrabold text-xs text-amber-700 dark:text-amber-30s uppercase tracking-wider font-sans">
            AI Command Daily Bulletin
          </h3>
          <span className="text-[10px] bg-amber-500/10 text-amber-600 px-1.5 py-0.5 rounded font-bold font-mono">
            {anchorDate}
          </span>
        </div>
 
        {isLoading ? (
          <div className="flex items-center gap-2 py-4 text-xs font-semibold text-slate-500 font-sans">
            <RefreshCw size={15} className="animate-spin text-amber-500" />
            <span>Gemini drafting family morning bulletin...</span>
          </div>
        ) : (
          <div className="text-xs text-slate-750 dark:text-slate-205 leading-relaxed font-sans font-medium whitespace-pre-wrap">
            {briefingText || "No briefings generated. Click Generate to build your morning board bulletin context."}
          </div>
        )}
      </div>
 
      {/* Grid split right: Today's agenda stats checklist */}
      <div className="w-full md:w-80 flex flex-col justify-between border-t md:border-t-0 md:border-l border-amber-500/10 pt-4 md:pt-0 md:pl-4 space-y-3 shrink-0 select-none">
        <div>
          <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wide mb-1 flex items-center gap-1.5">
            <Coffee size={13} className="text-amber-500" />
            <span>Today's Quick Checklist</span>
          </span>
          
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {todayEvents.map((e) => (
              <div key={e.id} className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-350 bg-white/50 dark:bg-slate-900/40 p-1.5 rounded-lg border border-slate-150 dark:border-slate-800">
                <span className="truncate max-w-[140px] font-sans font-bold">{e.title}</span>
                <span className="text-[10px] text-slate-500 dark:text-teal-400 font-mono">
                  {e.start.split("T")[1]?.substring(0, 5)}
                </span>
              </div>
            ))}
            {todayEvents.length === 0 && (
              <p className="text-[10px] italic text-slate-400 py-2">No event items scheduled for today.</p>
            )}
          </div>
        </div>
 
        <button
          onClick={() => fetchBriefing(true)}
          className="w-full bg-amber-500 hover:bg-amber-605 text-white dark:text-slate-950 font-bold text-xs rounded-xl py-2 px-3 flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer"
        >
          <RefreshCw size={12} className={isLoading ? "animate-spin" : ""} />
          <span>Rebuild Morning Brief</span>
        </button>
      </div>

    </div>
  );
}
