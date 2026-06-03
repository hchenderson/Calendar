import React, { useState, useEffect } from "react";
import { Sparkles, Calendar, Settings, Bell, Clock, Monitor, Smartphone, Lock, Unlock, LogIn, LogOut, Check, Info, Users, ShieldAlert, KeyRound, AlertCircle, RefreshCw } from "lucide-react";
import { FamilyMember, ColorRule, UserPreference, CalendarEvent, GoogleConnectedAccount } from "./types";
import { fetchGoogleCalendarList } from "./googleCalendar";
import { initialColorRules, getInitialEvents } from "./initialData";
import { initAuth, googleSignIn, logout } from "./auth";
import { fetchGoogleEvents, createGoogleEvent, deleteGoogleEvent } from "./googleCalendar";

import CommandCalendar from "./components/CommandCalendar";
import SmsSimulator from "./components/SmsSimulator";
import ProfileSettings from "./components/ProfileSettings";
import DailyBriefing from "./components/DailyBriefing";

// New modular full-stack auth components
import AuthContainer from "./components/AuthContainer";
import HouseholdOnboarding from "./components/HouseholdOnboarding";
import DeviceManagement from "./components/DeviceManagement";
import MemberPinSwitcher from "./components/MemberPinSwitcher";

export default function App() {
  const anchorDate = "2026-05-27"; // Unified anchor date context
  
  // Real-time digital clock (Simulated May 27, 2026 anchor context)
  const [clockTime, setClockTime] = useState("");

  // Local Family Command Session States
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [localUser, setLocalUser] = useState<any>(null);
  const [household, setHousehold] = useState<any>(null);
  const [activeProfile, setActiveProfile] = useState<any>(null);
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  
  // Modals & Panels Toggles
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showPinSwitcher, setShowPinSwitcher] = useState(false);
  const [showDeviceAuditing, setShowDeviceAuditing] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  
  // Query strings triggers
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [verifyToken, setVerifyToken] = useState<string | null>(null);
  const [verifyStatus, setVerifyStatus] = useState<{ loading: boolean; error: string | null; success: string | null }>({
    loading: false,
    error: null,
    success: null
  });

  // Google Calendar Integration Link states (OAuth provider popups)
  const [googleUser, setGoogleUser] = useState<any>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [isLinkingGoogle, setIsLinkingGoogle] = useState(false);
  const [googleEventsEmpty, setGoogleEventsEmpty] = useState(false);
  const [googleConnectedAccounts, setGoogleConnectedAccounts] = useState<GoogleConnectedAccount[]>([]);

  // General fallback configurations
  const [colorRules, setColorRules] = useState<ColorRule[]>(initialColorRules);
  const [preferences, setPreferences] = useState<UserPreference>({
    userId: "local-user",
    theme: "light",
    fontSize: "medium",
    density: "normal",
    wallMode: false,
    smsNumber: "+1 (555) 019-9999",
    updatedAt: new Date().toISOString()
  });

  // 1. Digital clock updating on mount
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setClockTime(now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // 2. Local Session Recovery & Query Param Handling on Mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    
    // Check invite token claim
    const urlInvite = params.get("invite");
    if (urlInvite) {
      setInviteToken(urlInvite);
      // Clean query string elegantly
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    // Check verification token claim
    const urlVerify = params.get("verify");
    if (urlVerify) {
      setVerifyToken(urlVerify);
      window.history.replaceState({}, document.title, window.location.pathname);
      triggerEmailVerification(urlVerify);
    }

    // Recover cached login credentials/token securely
    const cachedToken = localStorage.getItem("command_calendar_token") || sessionStorage.getItem("command_calendar_token");
    if (cachedToken) {
      bootstrapLocalSession(cachedToken);
    } else {
      // Load seed fallback events for pre-login layout demonstration
      setEvents(getInitialEvents(anchorDate));
    }

    // Optionally recover Google Calendar linked states (observed state)
    let initialAccounts: GoogleConnectedAccount[] = [];
    try {
      const rawAccounts = localStorage.getItem("google_connected_accounts");
      if (rawAccounts) {
        initialAccounts = JSON.parse(rawAccounts);
        setGoogleConnectedAccounts(initialAccounts);
      }
    } catch (e) {
      console.error("Failed loading google_connected_accounts on mount:", e);
    }

    initAuth(
      (currentUser, accessToken) => {
        setGoogleUser(currentUser);
        setGoogleToken(accessToken);
        syncEvents(cachedToken);
      },
      () => {
        const raw = localStorage.getItem("google_connected_accounts");
        if (raw) {
          try {
            const accs: GoogleConnectedAccount[] = JSON.parse(raw);
            if (accs.length > 0) {
              setGoogleUser({ displayName: accs[0].displayName, email: accs[0].email, photoURL: accs[0].photoURL });
              setGoogleToken(accs[0].accessToken);
            } else {
              setGoogleUser(null);
              setGoogleToken(null);
            }
          } catch (e) {
            setGoogleUser(null);
            setGoogleToken(null);
          }
        } else {
          setGoogleUser(null);
          setGoogleToken(null);
        }
        syncEvents(cachedToken);
      }
    );
  }, []);

  // 3. Theme Synchronization to root HTML document element
  useEffect(() => {
    if (preferences.theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [preferences.theme]);

  // Synchronize email confirmation token with backend
  const triggerEmailVerification = async (tokenVal: string) => {
    setVerifyStatus({ loading: true, error: null, success: null });
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tokenVal })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setVerifyStatus({ loading: false, error: null, success: data.message });
      // If we are logged in, refresh info to reflect verified flag
      const activeToken = localStorage.getItem("command_calendar_token") || sessionStorage.getItem("command_calendar_token");
      if (activeToken) bootstrapLocalSession(activeToken);
    } catch (err: any) {
      setVerifyStatus({ loading: false, error: err.message, success: null });
    }
  };

  // Restore authenticated states
  const bootstrapLocalSession = async (tokenVal: string) => {
    setIsSyncing(true);
    try {
      const res = await fetch("/api/auth/me", {
        headers: { "Authorization": `Bearer ${tokenVal}` }
      });
      if (!res.ok) {
        // Clear stale token
        localStorage.removeItem("command_calendar_token");
        sessionStorage.removeItem("command_calendar_token");
        setSessionToken(null);
        return;
      }

      const data = await res.json();
      setSessionToken(tokenVal);
      setLocalUser(data.user);
      setHousehold(data.household);
      setActiveProfile(data.memberProfile);
      
      // Update states from fetched backend mapping
      setFamilyMembers(data.allMembers || []);
      
      if (!data.household || !data.memberProfile) {
        setShowOnboarding(true);
      } else {
        setShowOnboarding(false);
        // Map household layout preferences
        setPreferences({
          userId: data.user.id,
          theme: data.household.theme || "light",
          fontSize: data.household.fontSize || "medium",
          density: data.household.density || "normal",
          wallMode: data.household.wallMode || false,
          smsNumber: data.household.smsNumber || "+1 (555) 019-9999",
          updatedAt: new Date().toISOString()
        });

        // Synchronize household calendar events from backend
        await syncEvents(tokenVal);
      }
      
    } catch (err) {
      console.error("Session recovery failed, continuing in demo mode.", err);
    } finally {
      setIsSyncing(false);
    }
  };

  // Unified handler to fetch & merge local household and Google Calendar events
  const syncEvents = async (localToken: string | null) => {
    if (!localToken) return;
    try {
      // 1. Fetch household events
      const res = await fetch("/api/events", {
        headers: { "Authorization": `Bearer ${localToken}` }
      });
      let hhEvts: CalendarEvent[] = [];
      if (res.ok) {
        hhEvts = await res.json();
      }

      // 2. Fetch Google Calendar events if connected
      const rawAccounts = localStorage.getItem("google_connected_accounts");
      const hasAccounts = rawAccounts && JSON.parse(rawAccounts).length > 0;
      if (hasAccounts || localStorage.getItem("google_calendar_access_token")) {
        try {
          const gEvts = await fetchGoogleEvents();
          if (gEvts) {
            setGoogleEventsEmpty(gEvts.length === 0);
            setEvents([...hhEvts, ...gEvts]);

            // Sync local googleConnectedAccounts state from localStorage in case expirations were mutated
            const rawCurrent = localStorage.getItem("google_connected_accounts");
            if (rawCurrent) {
              setGoogleConnectedAccounts(JSON.parse(rawCurrent));
            }
            return;
          }
        } catch (gErr) {
          console.error("Failed fetching Google events inside merge:", gErr);
          setGoogleEventsEmpty(false);
        }
      } else {
        setGoogleEventsEmpty(false);
      }

      setEvents(hhEvts);
    } catch (err) {
      console.error("Failed syncing calendar events:", err);
    }
  };

  // Complete auth callback handler
  const handleAuthContainerSuccess = async (
    tokenVal: string, userVal: any, hhVal: any, membersVal: any[], activeProfVal: any
  ) => {
    // Clear any previous stale cache and tokens to prevent leakage
    sessionStorage.clear();
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && (key.startsWith("family_command_") || key === "google_calendar_access_token")) {
        localStorage.removeItem(key);
      }
    }

    setSessionToken(tokenVal);
    setLocalUser(userVal);
    setHousehold(hhVal);
    setActiveProfile(activeProfVal);
    setFamilyMembers(membersVal);

    // Save invite token if registered
    if (inviteToken) {
      try {
        await fetch("/api/household/join-invite", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${tokenVal}`
          },
          body: JSON.stringify({ token: inviteToken })
        });
        setInviteToken(null);
        // bootstrap newly synced household parameters
        bootstrapLocalSession(tokenVal);
      } catch (err) {
        console.error("Failed automatically linking invitation token claim.", err);
      }
    } else {
      bootstrapLocalSession(tokenVal);
    }
  };

  // Onboarding Complete Handler
  const handleOnboardingComplete = (updatedHousehold: any, updatedMembers: any[]) => {
    setHousehold(updatedHousehold);
    setFamilyMembers(updatedMembers);
    setShowOnboarding(false);
    
    // Select first Owner profile as active
    const owner = updatedMembers.find(m => m.role === "Owner") || updatedMembers[0];
    setActiveProfile(owner);

    if (sessionToken) bootstrapLocalSession(sessionToken);
  };

  // Google OAuth Popup connector supporting multiple accounts
  const handleLinkGoogleCalendar = async () => {
    setIsLinkingGoogle(true);
    try {
      // Prompt for select_account and consent so that different accounts can be authorized
      const result = await googleSignIn(true);
      if (result) {
        const { user, accessToken } = result;
        const googleUserId = user.uid;
        const email = user.email || "unknown@gmail.com";
        const displayName = user.displayName || "Google User";
        const photoURL = user.photoURL || undefined;

        // Fetch calendar list immediately using this newly authenticated token
        let calendars: GoogleCalendar[] = [];
        try {
          calendars = await fetchGoogleCalendarList(accessToken);
        } catch (calErr) {
          console.error("Failed fetching calendar list for new account during connection:", calErr);
        }

        const selectedIds = calendars.filter(c => c.selected !== false).map(c => c.id);

        const newAccount: GoogleConnectedAccount = {
          googleUserId,
          email,
          displayName,
          photoURL,
          accessToken,
          connectedAt: new Date().toISOString(),
          calendars,
          selectedCalendarIds: selectedIds,
          tokenExpired: false
        };

        setGoogleConnectedAccounts((prev) => {
          const filtered = prev.filter(a => a.googleUserId !== googleUserId);
          const updated = [...filtered, newAccount];
          localStorage.setItem("google_connected_accounts", JSON.stringify(updated));
          return updated;
        });

        // Track legacy header/user states
        setGoogleUser(user);
        setGoogleToken(accessToken);

        // Fetch & Merge combined list!
        await syncEvents(sessionToken);
      }
    } catch (err) {
      console.error("Google Calendar connection popup failed:", err);
    } finally {
      setIsLinkingGoogle(false);
    }
  };

  // Disconnect a specific Google Account from the set
  const handleDisconnectGoogleAccount = async (googleUserId: string) => {
    try {
      setGoogleConnectedAccounts((prev) => {
        const updated = prev.filter(a => a.googleUserId !== googleUserId);
        localStorage.setItem("google_connected_accounts", JSON.stringify(updated));
        
        // If empty, clean any legacy pointers
        if (updated.length === 0) {
          setGoogleUser(null);
          setGoogleToken(null);
        } else {
          setGoogleUser({ displayName: updated[0].displayName, email: updated[0].email, photoURL: updated[0].photoURL });
          setGoogleToken(updated[0].accessToken);
        }
        return updated;
      });

      await syncEvents(sessionToken);
    } catch (err) {
      console.error("Google Account disconnection failed:", err);
    }
  };

  // Manual Trigger to Refresh Google Account Calendars list
  const handleRefreshGoogleAccountCalendars = async (googleUserId: string) => {
    try {
      const match = googleConnectedAccounts.find(a => a.googleUserId === googleUserId);
      if (!match) return;

      const list = await fetchGoogleCalendarList(match.accessToken);

      setGoogleConnectedAccounts((prev) => {
        const updated = prev.map((a) => {
          if (a.googleUserId === googleUserId) {
            const updatedSelected = a.selectedCalendarIds.filter(id => list.some(c => c.id === id));
            if (updatedSelected.length === 0) {
              const def = list.filter(c => c.selected !== false).map(c => c.id);
              return { ...a, calendars: list, selectedCalendarIds: def, tokenExpired: false };
            }
            return { ...a, calendars: list, selectedCalendarIds: updatedSelected, tokenExpired: false };
          }
          return a;
        });
        localStorage.setItem("google_connected_accounts", JSON.stringify(updated));
        return updated;
      });

      await syncEvents(sessionToken);
    } catch (err: any) {
      console.error("Failed refreshing account calendars:", err);
      if (err.message && (err.message.includes("401") || err.message.includes("403"))) {
        setGoogleConnectedAccounts((prev) => {
          const updated = prev.map(a => a.googleUserId === googleUserId ? { ...a, tokenExpired: true } : a);
          localStorage.setItem("google_connected_accounts", JSON.stringify(updated));
          return updated;
        });
      } else {
        alert("Could not update calendar list. Try reconnecting this Google account.");
      }
    }
  };

  // Toggle calendar visible identifier check state
  const handleToggleGoogleCalendar = async (googleUserId: string, calId: string) => {
    try {
      setGoogleConnectedAccounts((prev) => {
        const updated = prev.map((a) => {
          if (a.googleUserId === googleUserId) {
            const isSelected = a.selectedCalendarIds.includes(calId);
            const updatedIds = isSelected
              ? a.selectedCalendarIds.filter(id => id !== calId)
              : [...a.selectedCalendarIds, calId];
            return { ...a, selectedCalendarIds: updatedIds };
          }
          return a;
        });
        localStorage.setItem("google_connected_accounts", JSON.stringify(updated));
        return updated;
      });

      await syncEvents(sessionToken);
    } catch (err) {
      console.error("Failed toggling Google calendar filter selection:", err);
    }
  };

  // Terminate Google linkage completely
  const handleUnlinkGoogleCalendar = async () => {
    try {
      await logout();
      setGoogleUser(null);
      setGoogleToken(null);
      setGoogleConnectedAccounts([]);
      localStorage.removeItem("google_calendar_access_token");
      localStorage.removeItem("google_connected_accounts");
      if (sessionToken) {
        syncEvents(sessionToken);
      }
    } catch (err) {
      console.error("Google Disconnect failed:", err);
    }
  };

  // Total Account log out
  const handleSystemLogout = () => {
    localStorage.removeItem("command_calendar_token");
    sessionStorage.removeItem("command_calendar_token");
    localStorage.removeItem("google_calendar_access_token");
    setSessionToken(null);
    setLocalUser(null);
    setHousehold(null);
    setActiveProfile(null);
    setFamilyMembers([]);
    setEvents(getInitialEvents(anchorDate));
  };

  // Create event handles synced to backend db!
  const handleAddEvent = async (newEvent: CalendarEvent) => {
    // Audit active profile permissions: Children cannot modify events!
    if (activeProfile && activeProfile.role === "Child") {
      alert("Permission Restricted: Children profiles are read-only database states on the tablet.");
      return;
    }

    if (sessionToken) {
      try {
        const res = await fetch("/api/events", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${sessionToken}`
          },
          body: JSON.stringify(newEvent)
        });
        
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || "Event sync rejected.");
        }
        
        const added = await res.json();

        // Multi-account: Wrote successfully to household server database, now mirror to the correct connected Google account!
        const rawAccounts = localStorage.getItem("google_connected_accounts");
        if (rawAccounts) {
          try {
            const accs: GoogleConnectedAccount[] = JSON.parse(rawAccounts);
            // Locate first account that contains calendar selection & isn't expired
            const activeAcc = accs.find(a => !a.tokenExpired && a.selectedCalendarIds && a.selectedCalendarIds.length > 0);
            if (activeAcc) {
              const editableCal = activeAcc.calendars.find(c => 
                activeAcc.selectedCalendarIds.includes(c.id) && 
                c.accessRole !== "reader" && 
                c.accessRole !== "freeBusyReader"
              ) || activeAcc.calendars.find(c => c.primary);

              if (editableCal) {
                const uploaded = await createGoogleEvent(activeAcc.accessToken, added, activeAcc.googleUserId, editableCal.id);
                setEvents((prev) => [...prev.filter(e => e.id !== added.id), uploaded]);
                return;
              }
            }
          } catch (gErr) {
            console.warn("Wrote locally but failed to mirror duplicate write to Google Calendar:", gErr);
          }
        }

        setEvents((prev) => [...prev, added]);

      } catch (err: any) {
        alert(err.message || "Could not synchronize event with household database.");
      }
    } else {
      // Demo fallback write
      setEvents((prev) => [...prev, newEvent]);
    }
  };

  // Delete event handles synced to server!
  const handleDeleteEvent = async (id: string) => {
    const targetEvent = events.find(e => e.id === id);
    if (!targetEvent) return;

    if (activeProfile && (activeProfile.role === "Child" || activeProfile.role === "Viewer")) {
      alert("Permission Restricted: Read-only accounts cannot delete events.");
      return;
    }

    if (targetEvent.googleCalendarAccessRole === "reader" || targetEvent.googleCalendarAccessRole === "freeBusyReader") {
      alert("Permission Restricted: This event belongs to a Read-Only Google Calendar and cannot be deleted.");
      return;
    }

    if (sessionToken) {
      try {
        const res = await fetch(`/api/events/${id}`, {
          method: "DELETE",
          headers: { "Authorization": `Bearer ${sessionToken}` }
        });
        
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error);
        }

        // Multi-account delete: identify right account and token for target Google Event
        if (targetEvent.googleEventId && targetEvent.googleCalendarId) {
          try {
            const rawAccounts = localStorage.getItem("google_connected_accounts");
            if (rawAccounts) {
              const accs: GoogleConnectedAccount[] = JSON.parse(rawAccounts);
              // Find matching account by googleUserId metadata or search active calendar lists
              const matchingAcc = accs.find(a => 
                a.googleUserId === targetEvent.googleAccountId || 
                a.calendars.some(c => c.id === targetEvent.googleCalendarId)
              );
              if (matchingAcc) {
                await deleteGoogleEvent(
                  matchingAcc.accessToken,
                  targetEvent.googleEventId,
                  targetEvent.googleCalendarId,
                  matchingAcc.googleUserId
                );
              }
            }
          } catch (gErr) {
            console.warn("Deleted locally but failed to remove from Google Calendar:", gErr);
          }
        }

        setEvents((prev) => prev.filter(e => e.id !== id));
      } catch (err: any) {
        alert(err.message || "Failed removing event from cloud household storage.");
      }
    } else {
      setEvents((prev) => prev.filter(e => e.id !== id));
    }
  };

  // Add Household Member (synced directly to API)
  const handleAddFamilyMember = async (name: string, color: string) => {
    if (activeProfile && activeProfile.role !== "Owner" && activeProfile.role !== "Admin") {
      alert("Permission Restricted: Requires Administrator role or higher.");
      return;
    }

    if (sessionToken) {
      try {
        const res = await fetch("/api/household/members", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${sessionToken}`
          },
          body: JSON.stringify({
            name,
            role: "Family Member",
            color,
            pinCode: "1234"
          })
        });

        if (!res.ok) {
          const ed = await res.json();
          throw new Error(ed.error);
        }

        const addedMember = await res.json();
        setFamilyMembers((prev) => [...prev, addedMember]);

      } catch (err: any) {
        alert(err.message);
      }
    } else {
      // Demo fallback
      const newM: FamilyMember = {
        id: "member-" + Date.now(),
        name,
        color,
        createdAt: new Date().toISOString()
      };
      setFamilyMembers([...familyMembers, newM]);
    }
  };

  // Delete Household Member (synced directly to API)
  const handleRemoveFamilyMember = async (memberId: string) => {
    if (activeProfile && activeProfile.role !== "Owner" && activeProfile.role !== "Admin") {
      alert("Permission Restricted: Requires Administrator role or higher.");
      return;
    }

    if (sessionToken) {
      try {
        const res = await fetch(`/api/household/members/${memberId}`, {
          method: "DELETE",
          headers: { "Authorization": `Bearer ${sessionToken}` }
         });

        if (!res.ok) {
          const ed = await res.json();
          throw new Error(ed.error);
        }

        setFamilyMembers((prev) => prev.filter(m => m.id !== memberId));
      } catch (err: any) {
        alert(err.message);
      }
    } else {
      setFamilyMembers(familyMembers.filter(m => m.id !== memberId));
    }
  };

  // Update Family Member Profile (including Owner role transfer)
  const handleUpdateFamilyMember = async (memberId: string, updates: Partial<FamilyMember>) => {
    if (activeProfile && activeProfile.role !== "Owner" && activeProfile.role !== "Admin") {
      alert("Permission Restricted: Requires Owner or Administrator role to modify profiles.");
      return;
    }

    if (sessionToken) {
      try {
        const res = await fetch(`/api/household/members/${memberId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${sessionToken}`
          },
          body: JSON.stringify(updates)
        });

        if (!res.ok) {
          const ed = await res.json();
          throw new Error(ed.error);
        }

        // Fetch refreshed members to update state
        const freshRes = await fetch("/api/household/members", {
          headers: { "Authorization": `Bearer ${sessionToken}` }
        });
        if (freshRes.ok) {
          const updatedList = await freshRes.json();
          setFamilyMembers(updatedList);
          
          // Sync active profile if updated self
          const updatedSelf = updatedList.find((m: any) => m.id === activeProfile?.id);
          if (updatedSelf) {
            setActiveProfile(updatedSelf);
          }
        }
      } catch (err: any) {
        alert(err.message);
      }
    } else {
      // Demo fallback
      const updatedMembers = familyMembers.map((m) => {
        if (m.id === memberId) {
          return { ...m, ...updates };
        }
        if (updates.role === "Owner" && m.role === "Owner") {
          return { ...m, role: "Admin" as const };
        }
        return m;
      });
      setFamilyMembers(updatedMembers);

      const updatedSelf = updatedMembers.find((m) => m.id === activeProfile?.id);
      if (updatedSelf) {
        setActiveProfile(updatedSelf);
      }
    }
  };

  // Preferences update syncer
  const handleUpdatePreference = async <K extends keyof UserPreference>(key: K, value: UserPreference[K]) => {
    // Apply changes locally instantly
    const nextPrefs = { ...preferences, [key]: value };
    setPreferences(nextPrefs);

    // Sync back to database household settings
    if (sessionToken && household) {
      try {
        await fetch("/api/household/settings", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${sessionToken}`
          },
          body: JSON.stringify({
            [key]: value
          })
        });
      } catch (err) {
        console.warn("Failed syncing preferences updates directly with server backend.", err);
      }
    }
  };

  const handleUpdateRuleColor = (ruleId: string, color: string) => {
    setColorRules(
      colorRules.map(rule => rule.id === ruleId ? { ...rule, color } : rule)
    );
  };

  // Render UI scaling class names
  const getFontSizeContainerClass = () => {
    if (preferences.fontSize === "small") return "text-xs";
    if (preferences.fontSize === "large") return "text-lg";
    if (preferences.fontSize === "xlarge") return "text-xl";
    return "text-sm";
  };

  return (
    <div className={`min-h-screen bg-slate-100 dark:bg-slate-950 font-sans transition-colors duration-300 ${getFontSizeContainerClass()}`}>
      
      {/* 1. PRIMARY APP HEADER BAR */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800/80 px-4 py-3 md:px-6 flex items-center justify-between shadow-xs relative z-[50]">
        
        {/* LOGO AREA */}
        <div className="flex items-center gap-2 md:gap-3.5">
          <div className="p-2.5 bg-indigo-600 text-white rounded-2xl flex items-center justify-center shadow-md shadow-indigo-200 dark:shadow-none animate-pulse">
            <Calendar size={22} className="text-white" />
          </div>
          <div>
            <h1 className="font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-1.5 text-base md:text-lg select-none">
              <span>{household ? household.name : "Family Command Calendar"}</span>
              <span className="text-[9px] bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border border-indigo-100/40">PWA Hub</span>
            </h1>
            <p className="text-[10px] md:text-xs text-slate-500 dark:text-slate-400 font-light hidden sm:block">
              {activeProfile ? `Active Family Profile View: ${activeProfile.name} (${activeProfile.role})` : "Onboarding & SMS parsing command tablet hub"}
            </p>
          </div>
        </div>

        {/* CLOCK & DIGITAL DATE COUNTERS */}
        <div className="flex items-center gap-2 md:gap-4">
          
          <div className="hidden md:flex flex-col items-end pr-3 border-r border-slate-205 dark:border-slate-800">
            <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">May 27, 2026</span>
            <span className="text-[10px] text-slate-400">Wednesday</span>
          </div>

          <div className="flex items-center gap-1.5 font-mono text-xs md:text-sm font-extrabold bg-slate-105 dark:bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-850 text-slate-800 dark:text-slate-205 shadow-2xs">
            <Clock size={14} className="text-indigo-600" />
            <span>{clockTime}</span>
          </div>

          {/* QUICK MEMBER ACCOUNT CONTEXT SWITCHER TRIGGER button */}
          {sessionToken && familyMembers.length > 0 && (
            <button
              onClick={() => setShowPinSwitcher(true)}
              className="bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 border border-indigo-100 dark:border-indigo-900 text-indigo-700 dark:text-indigo-300 text-xs font-bold px-3 py-1.5 rounded-xl flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 shadow-2xs"
            >
              <Users size={14} />
              <span className="hidden sm:inline">Switch Profile</span>
            </button>
          )}

          {/* REMOTE G-CALENDAR SYNC POPUP LINK CONTROLS */}
          {sessionToken && (
            googleUser ? (
              <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-950 border border-slate-205 dark:border-slate-800 rounded-xl p-1 pr-2.5 shadow-2xs">
                {googleUser.photoURL ? (
                  <img src={googleUser.photoURL} alt={googleUser.displayName} referrerPolicy="no-referrer" className="w-6 h-6 rounded-lg" />
                ) : (
                  <div className="w-6 h-6 bg-indigo-600 text-white rounded-lg flex items-center justify-center text-xs font-bold font-mono">
                    {googleUser.displayName?.charAt(0) || "G"}
                  </div>
                )}
                <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 hidden sm:inline max-w-[80px] truncate">
                  Synced G-Cal
                </span>
                <button
                  onClick={handleUnlinkGoogleCalendar}
                  className="text-slate-400 hover:text-rose-500 p-1 rounded transition-colors cursor-pointer"
                  title="Disconnect Google Account Sync"
                >
                  <LogOut size={12} />
                </button>
              </div>
            ) : (
              <button
                onClick={handleLinkGoogleCalendar}
                disabled={isLinkingGoogle}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl py-1.5 px-3 flex items-center gap-1 border border-transparent shadow-xs transition-colors cursor-pointer"
              >
                <LogIn size={12} className="text-white" />
                <span className="hidden sm:inline">{isLinkingGoogle ? "Linking..." : "Link Google Cal"}</span>
              </button>
            )
          )}

          {/* LOG OUT MASTER ACCOUNT BUTTON */}
          {sessionToken && (
            <button
              onClick={handleSystemLogout}
              className="text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/20 p-2 rounded-xl transition-colors cursor-pointer"
              title="Logout Coordinator Account"
            >
              <LogOut size={15} />
            </button>
          )}

          {/* Wall tablet lock status escape */}
          {preferences.wallMode && (
            <button
              onClick={() => handleUpdatePreference("wallMode", false)}
              className="bg-rose-600 hover:bg-rose-700 text-white p-1.5 px-3 rounded-xl flex items-center gap-1 text-[10px] font-extrabold shadow-md cursor-pointer"
            >
              <Unlock size={11} className="text-white" />
              <span>Exit Wall mode</span>
            </button>
          )}

        </div>
      </header>

      {/* EMAIL VERIFICATION FLOATING ALERT */}
      {sessionToken && localUser && !localUser.isEmailVerified && (
        <div className="bg-amber-500 text-white text-[11px] font-bold p-2 px-4 shadow-md flex items-center justify-between gap-2 z-[20] relative">
          <div className="flex items-center gap-2">
            <ShieldAlert size={14} />
            <span>Email unverified! Please verify your coordinates to activate absolute family permissions. Check verified communications in system logs below.</span>
          </div>
          <button
            onClick={() => {
              fetch("/api/auth/resend-verification", { headers: { "Authorization": `Bearer ${sessionToken}` } })
                .then(r => r.json())
                .then(d => {
                  alert("A new verification token has been logged to your terminal console/communication board! Visit on-screen link.");
                  if (d.mockVerificationEmailText) {
                    console.log("RESEND VERIFICATION LINK:", d.mockVerificationEmailText);
                  }
                });
            }}
            className="bg-white text-amber-600 hover:bg-slate-50 font-extrabold px-3 py-1 rounded text-[10px] transition-colors cursor-pointer"
          >
            Resend Verification Link
          </button>
        </div>
      )}

      {/* SYSTEM EMAILS / NOTIFICATION SIMULATION HEADER */}
      {verifyStatus.success && (
        <div className="bg-emerald-600 text-white text-xs font-bold p-2.5 text-center flex items-center justify-center gap-2">
          <Check size={14} />
          <span>{verifyStatus.success}</span>
        </div>
      )}

      {verifyStatus.error && (
        <div className="bg-rose-600 text-white text-xs font-bold p-2.5 text-center flex items-center justify-center gap-2">
          <Info size={14} />
          <span>{verifyStatus.error}</span>
        </div>
      )}

      {/* CORE WORKSPACE VIEW ROUTER */}
      
      {/* 2. ON PRE-LOGIN (DISPLAY AUTH FORMS CONTAINER ELEMENT) */}
      {!sessionToken ? (
        <div className="p-4 md:p-8 flex items-center justify-center min-h-[calc(100vh-140px)] select-none">
          <AuthContainer onAuthSuccess={handleAuthContainerSuccess} />
        </div>
      ) : (
        /* ON LOADS: BOOTSTRAPPING SYNC BLOCKING WIDGETS */
        isSyncing ? (
          <div className="min-h-[70vh] flex flex-col items-center justify-center gap-2">
            <RefreshCw className="animate-spin text-indigo-650" size={32} />
            <p className="text-xs text-slate-500 font-bold uppercase tracking-wider animate-pulse">Syncing family household database...</p>
          </div>
        ) : (
          /* 3. ON FIRST SIGNUP ONBOARDING OVERLAY FLAP */
          showOnboarding ? (
            <div className="p-4 md:p-8">
              <HouseholdOnboarding
                currentHouseholdName={household ? household.name : ""}
                initialOwnerName={localUser ? localUser.firstName : ""}
                token={sessionToken}
                onOnboardingComplete={handleOnboardingComplete}
              />
            </div>
          ) : (
            /* 4. MAIN FAMILY COMMAND COCKPIT GRAPHIC INTERFACE */
            <main className="p-4 md:p-6 max-w-[1600px] mx-auto space-y-4">
              
              {googleEventsEmpty && (
                <div id="google-empty-banner" className="bg-blue-50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/40 p-3.5 rounded-2xl flex items-start gap-3 text-xs leading-normal text-blue-750 dark:text-blue-300">
                  <Info size={16} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <span className="font-semibold block text-blue-900 dark:text-blue-200">Google Calendar Connected</span>
                    <p className="mt-0.5 text-[11px] text-blue-750 dark:text-blue-350">
                      Google Calendar is connected, but no Google events were found between <strong className="font-bold">{new Date(new Date().getTime() - 30 * 24 * 60 * 60 * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</strong> and <strong className="font-bold">{new Date(new Date().getTime() + 180 * 24 * 60 * 60 * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</strong>.
                    </p>
                  </div>
                </div>
              )}

              {/* Onboarding trigger helper if they skipped or want to reload */}
              {familyMembers.length <= 1 && (
                <div className="bg-indigo-50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/60 p-4 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-indigo-100 dark:bg-indigo-905 text-indigo-700 dark:text-indigo-300 rounded-xl">
                      <Sparkles size={20} className="animate-spin text-indigo-600" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white">Begin your family onboarding setup!</h4>
                      <p className="text-[10px] text-slate-400 font-light mt-0.5">Define household default styles, create family members, and designate 4-digit PIN access security controls.</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setShowOnboarding(true)}
                    className="bg-indigo-600 hover:bg-indigo-750 text-white px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                  >
                    Setup Household Profiles
                  </button>
                </div>
              )}

              {/* Today's Daily Bulletins */}
              <DailyBriefing
                events={events}
                familyMembers={familyMembers}
                anchorDate={anchorDate}
              />

              {/* Core interactive workspace grid coordinates */}
              <div className={`grid grid-cols-1 ${preferences.wallMode ? "grid-cols-1" : "lg:grid-cols-12"} gap-4`}>
                
                {/* COLUMN LEFT: Calendar Day/Week/Month Grid views */}
                <div className={`${preferences.wallMode ? "col-span-1" : "lg:col-span-8"} min-h-[450px]`}>
                  <CommandCalendar
                    events={events}
                    familyMembers={familyMembers}
                    colorRules={colorRules}
                    onAddEvent={handleAddEvent}
                    onDeleteEvent={handleDeleteEvent}
                    anchorDate={anchorDate}
                    fontSize={preferences.fontSize}
                    density={preferences.density}
                  />
                </div>

                {/* COLUMN RIGHT: Live simulator cockpit (Kept hidden inside Wall locks display mode) */}
                {!preferences.wallMode && (
                  <div id="side-cockpit-panels" className="lg:col-span-4 space-y-4">
                    
                    {/* SMS NLP simulate sandboxing workspace container */}
                    <div className="h-[420px] select-text">
                      <SmsSimulator
                        onAddEvent={handleAddEvent}
                        userId={localUser?.id}
                      />
                    </div>

                    {/* Secondary sliding selector trigger: Display auditable Devices list */}
                    {showDeviceAuditing ? (
                      <div className="animate-scale-up">
                        <DeviceManagement token={sessionToken} />
                        <button
                          onClick={() => setShowDeviceAuditing(false)}
                          className="w-full text-center text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline pt-3 cursor-pointer"
                        >
                          ← Show General Family Profiles
                        </button>
                      </div>
                    ) : (
                      /* Profiles config, category color codes, scaling display parameters */
                      <div className="h-[420px] animate-scale-up">
                        <ProfileSettings
                          familyMembers={familyMembers}
                          colorRules={colorRules}
                          preferences={preferences}
                          onAddFamilyMember={handleAddFamilyMember}
                          onRemoveFamilyMember={handleRemoveFamilyMember}
                          onUpdateFamilyMember={handleUpdateFamilyMember}
                          onUpdateRuleColor={handleUpdateRuleColor}
                          onUpdatePreference={handleUpdatePreference}
                          isAuthenticated={!!sessionToken}
                          googleToken={googleToken}
                          onSyncEvents={() => syncEvents(sessionToken)}
                          googleConnectedAccounts={googleConnectedAccounts}
                          onAddGoogleAccount={handleLinkGoogleCalendar}
                          onDisconnectGoogleAccount={handleDisconnectGoogleAccount}
                          onRefreshGoogleAccountCalendars={handleRefreshGoogleAccountCalendars}
                          onToggleGoogleCalendar={handleToggleGoogleCalendar}
                        />

                        {/* Extra Audit device list trigger */}
                        {sessionToken && (
                          <button
                            onClick={() => setShowDeviceAuditing(true)}
                            className="w-full text-center text-[10px] uppercase font-extrabold tracking-widest text-slate-400 hover:text-indigo-600 transition-colors pt-3 cursor-pointer flex items-center justify-center gap-1.5"
                          >
                            <Monitor size={11} />
                            <span>Audit Active Tablet Devices & Login Trails</span>
                          </button>
                        )}
                      </div>
                    )}

                  </div>
                )}

              </div>
            </main>
          )
        )
      )}

      {/* FLOAT TABLET MODE HARD LOCKED STATUS LOGS ESCAPE SHIELDS */}
      {sessionToken && preferences.wallMode && (
        <div className="fixed bottom-4 right-4 bg-slate-900 border border-slate-850 p-2.5 rounded-2xl flex items-center gap-2.5 shadow-xl select-none opacity-40 hover:opacity-100 transition-opacity z-[999]">
          <Lock size={12} className="text-rose-500 animate-pulse" />
          <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-slate-400">Tablet Screen hard locked</span>
          <button
            onClick={() => setShowPinSwitcher(true)}
            className="text-[10px] bg-indigo-600 text-white hover:bg-indigo-700 px-3 py-1 rounded-xl font-bold cursor-pointer transition-colors"
          >
            Switch Profile / Unlock Panel
          </button>
        </div>
      )}

      {/* FLOATING ACTION OVERLAY MODAL: QUICK SWITCH MEMBER PIN ENTRY PANELS */}
      {showPinSwitcher && sessionToken && (
        <MemberPinSwitcher
          members={familyMembers}
          token={sessionToken}
          onClose={() => setShowPinSwitcher(false)}
          onSuccess={(changedProfile) => {
            setActiveProfile(changedProfile);
            setShowPinSwitcher(false);
            
            // Switch local parameters to member role attributes
            const isChild = changedProfile.role === "Child";
            const isViewer = changedProfile.role === "Viewer";
            
            // Auto lock wallMode for children and viewer to prevent settings bypasses
            if (isChild || isViewer) {
              handleUpdatePreference("wallMode", true);
            }
          }}
        />
      )}

    </div>
  );
}
