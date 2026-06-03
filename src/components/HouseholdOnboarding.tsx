import React, { useState } from "react";
import { Users, LayoutGrid, Calendar, Settings, ChevronRight, Check, Plus, Trash2, Shield, Bell, Sparkles, RefreshCw } from "lucide-react";

interface MemberInput {
  name: string;
  role: "Owner" | "Admin" | "Family Member" | "Viewer" | "Child";
  color: string;
  pin: string;
}

interface HouseholdOnboardingProps {
  currentHouseholdName: string;
  initialOwnerName: string;
  token: string;
  onOnboardingComplete: (household: any, updatedMembers: any[]) => void;
}

const ACCENT_COLORS = [
  { name: "Indigo Team", value: "indigo-600" },
  { name: "Rose Crimson", value: "rose-500" },
  { name: "Emerald Forest", value: "emerald-500" },
  { name: "Blue Sky", value: "blue-500" },
  { name: "Orange Harvest", value: "orange-500" },
  { name: "Amber Autumn", value: "amber-500" },
  { name: "Violet Royal", value: "violet-600" },
  { name: "Teal Turquoise", value: "teal-500" },
];

export default function HouseholdOnboarding({
  currentHouseholdName,
  initialOwnerName,
  token,
  onOnboardingComplete,
}: HouseholdOnboardingProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form States
  const [hhName, setHhName] = useState(currentHouseholdName);
  
  // Members List - Seed owner profile
  const [members, setMembers] = useState<MemberInput[]>([
    { name: initialOwnerName, role: "Owner", color: "indigo-600", pin: "1234" },
    { name: "Eli", role: "Family Member", color: "blue-500", pin: "1111" },
    { name: "Sophia", role: "Child", color: "emerald-500", pin: "2222" }
  ]);

  // New member drawer helper
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberRole, setNewMemberRole] = useState<any>("Family Member");
  const [newMemberColor, setNewMemberColor] = useState("orange-500");
  const [newMemberPin, setNewMemberPin] = useState("");

  // Default parameters
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [fontSize, setFontSize] = useState<any>("medium");
  const [density, setDensity] = useState<any>("normal");
  const [wallMode, setWallMode] = useState(false);
  const [accessibility, setAccessibility] = useState<any>("normal");
  const [timezone, setTimezone] = useState("UTC");

  const handleAddMember = () => {
    if (!newMemberName.trim()) return;
    
    // Auto pin generation if empty
    const finalPin = newMemberPin.trim() || Math.floor(1000 + Math.random() * 9000).toString();
    
    setMembers([
      ...members,
      {
        name: newMemberName.trim(),
        role: newMemberRole,
        color: newMemberColor,
        pin: finalPin
      }
    ]);

    setNewMemberName("");
    setNewMemberPin("");
  };

  const handleRemoveMember = (idx: number) => {
    if (members[idx].role === "Owner") return; // cannot delete owner
    setMembers(members.filter((_, i) => i !== idx));
  };

  const handleSaveOnboarding = async () => {
    setLoading(true);
    setError(null);

    try {
      // 1. Save general household settings details
      const settingsRes = await fetch("/api/household/settings", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          name: hhName,
          theme,
          fontSize,
          density,
          wallMode,
          accessibility,
          timezone
        })
      });

      if (!settingsRes.ok) {
        throw new Error("Unable to save general family settings.");
      }

      const settingsData = await settingsRes.json();

      // 2. Clear old members then push all newly formulated member entries
      // In practice, we just fetch our current list, delete non-owners & push updates
      const currentListRes = await fetch("/api/household/members", {
        headers: { "Authorization": `Bearer ${token}` }
      });
      const existingMembers = await currentListRes.json();

      // Skip owners since they were pre-recorded, clear non-owners, then add new members list
      for (const exM of existingMembers) {
        if (exM.role !== "Owner") {
          await fetch(`/api/household/members/${exM.id}`, {
            method: "DELETE",
            headers: { "Authorization": `Bearer ${token}` }
          });
        }
      }

      // Add all onboarding members
      const activeBackendMembers: any[] = [];
      for (const m of members) {
        if (m.role === "Owner") {
          // just append the preloaded owner id
          const ownerBackend = existingMembers.find((em: any) => em.role === "Owner");
          if (ownerBackend) {
            // Update Owner's color or PIN from step form if changed
            await fetch(`/api/household/members/${ownerBackend.id}`, {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${token}`
              },
              body: JSON.stringify({
                color: m.color,
                pinCode: m.pin
              })
            });
            activeBackendMembers.push({
              ...ownerBackend,
              color: m.color,
              pinCode: m.pin
            });
          }
          continue;
        }

        const addRes = await fetch("/api/household/members", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({
            name: m.name,
            role: m.role,
            color: m.color,
            pinCode: m.pin
          })
        });
        
        if (addRes.ok) {
          const added = await addRes.json();
          activeBackendMembers.push(added);
        }
      }

      onOnboardingComplete(settingsData.household, activeBackendMembers);
    } catch (err: any) {
      setError(err.message || "Something went wrong saving the onboarding.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div id="onboarding-panel" className="max-w-2xl w-full mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden transition-all">
      
      {/* ONBOARDING PROGRESS HEADER */}
      <div className="bg-indigo-650 p-6 text-white text-center relative">
        <Sparkles size={44} className="absolute right-4 top-4 text-indigo-400 opacity-30 animate-pulse" />
        <h2 className="text-xl md:text-2xl font-extrabold tracking-tight">Onboarding: Family Workspace</h2>
        <p className="text-xs text-indigo-150 mt-1">Configure your central tablet settings, create family profile categories, and set up quick screen PINs.</p>

        {/* Dynamic indicators */}
        <div className="flex items-center justify-center gap-6 mt-6 md:px-12">
          {[
            { n: 1, label: "Workspace" },
            { n: 2, label: "Profiles" },
            { n: 3, label: "Preferences" },
            { n: 4, label: "Celebrate" }
          ].map((st) => (
            <div key={st.n} className="flex flex-col items-center gap-1 cursor-pointer" onClick={() => setStep(st.n as any)}>
              <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold transition-all ${step === st.n ? "bg-white text-indigo-600 scale-110 shadow-md" : step > st.n ? "bg-indigo-500 text-white" : "bg-indigo-700 text-indigo-300"}`}>
                {step > st.n ? <Check size={14} /> : st.n}
              </div>
              <span className={`text-[10px] font-bold uppercase tracking-wider hidden sm:block ${step === st.n ? "text-white" : "text-indigo-300"}`}>{st.label}</span>
            </div>
          ))}
        </div>
      </div>

      {error && (
        <div className="mx-6 mt-4 p-3 bg-red-50 dark:bg-red-950/20 border border-red-100 dark:border-red-900 text-red-650 text-xs rounded-xl flex items-center gap-2">
          <span>{error}</span>
        </div>
      )}

      {/* STEP CONTAINER VIEWPORTS */}
      <div className="p-6 md:p-8 space-y-6">
        
        {/* STEP 1: WORKSPACE NAME CONFIG */}
        {step === 1 && (
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2"><LayoutGrid size={18} className="text-indigo-600" /> Define share household name</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Give your wall calendar a warm, supportive header title representing your household context to greet the family every morning.</p>

            <div className="space-y-1.5 pt-2">
              <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Family Workspace Header</label>
              <input
                type="text"
                value={hhName}
                onChange={(e) => setHhName(e.target.value)}
                placeholder="e.g., Henderson Ranch"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-sm text-slate-900 dark:text-white focus:outline-hidden font-medium"
              />
            </div>

            <div className="p-4 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200/50 dark:border-slate-800/60 text-xs text-slate-650 dark:text-slate-400 space-y-2">
              <span className="font-extrabold text-slate-800 dark:text-slate-300">💡 Wall Tablet Quick Tip:</span>
              <p>This workspace integrates multiple family members who share a single tablet. Events can be assigned to individuals, colored categorized automatically via SMS or the calendar scheduler, and locked safely into read-only frames.</p>
            </div>

            <div className="pt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="bg-indigo-600 text-white font-extrabold text-xs px-5 py-2.5 rounded-xl hover:bg-indigo-750 flex items-center gap-1 shadow-md cursor-pointer"
              >
                <span>Setup Member Profiles</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: FAMILY MEMBERS & SECURITY PIN CODES */}
        {step === 2 && (
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2"><Users size={18} className="text-indigo-600" /> Family profiles configuration</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Add the profiles of each household participant. These generate color categories and PIN codes for high-speed quick switching directly from the locked wall-display.</p>

            {/* Current members list */}
            <div className="space-y-2.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">Household Participants:</span>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {members.map((m, idx) => (
                  <div key={idx} className="bg-slate-50 dark:bg-slate-950 p-3.5 rounded-xl border border-slate-105 dark:border-slate-850 flex items-center justify-between shadow-xs">
                    <div className="flex items-center gap-2">
                      <div className={`w-4 h-4 rounded-full bg-${m.color}`}></div>
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">{m.name}</p>
                        <span className="text-[9px] bg-slate-200/60 dark:bg-slate-800 text-slate-500 font-extrabold px-1.5 py-0.5 rounded-md uppercase tracking-wider">{m.role}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[10px] text-slate-450">
                      <span>PIN: {m.pin}</span>
                      {m.role !== "Owner" && (
                        <button type="button" onClick={() => handleRemoveMember(idx)} className="text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/20 p-1.5 rounded-lg transition-colors cursor-pointer">
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Create member modular form inline */}
            <div className="bg-indigo-50/25 dark:bg-indigo-950/20 border border-indigo-100/40 dark:border-indigo-900/40 p-4 rounded-xl space-y-3">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-750 flex items-center gap-1"><Plus size={11} /> Register Additional Participant Profile:</span>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <input
                  type="text"
                  placeholder="e.g. Mark, Sophia"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-850 text-xs rounded-xl px-2.5 py-2 text-slate-900 dark:text-white focus:outline-hidden"
                />
                
                <select
                  value={newMemberRole}
                  onChange={(e) => setNewMemberRole(e.target.value as any)}
                  className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-850 text-xs rounded-xl px-2 py-2 text-slate-900 dark:text-white focus:outline-hidden"
                >
                  <option value="Admin">Admin</option>
                  <option value="Family Member">Family Member</option>
                  <option value="Viewer">Viewer (Read Only)</option>
                  <option value="Child">Child (Restricted View)</option>
                </select>

                <select
                  value={newMemberColor}
                  onChange={(e) => setNewMemberColor(e.target.value)}
                  className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-850 text-xs rounded-xl px-2 py-2 text-slate-900 dark:text-white focus:outline-hidden"
                >
                  {ACCENT_COLORS.map(c => (
                    <option key={c.value} value={c.value}>{c.name}</option>
                  ))}
                </select>

                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={4}
                    placeholder="PIN (4-digits)"
                    value={newMemberPin}
                    onChange={(e) => setNewMemberPin(e.target.value)}
                    className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-850 text-xs rounded-xl px-2 py-2 text-slate-900 dark:text-white focus:outline-hidden w-2/3"
                  />
                  <button
                    type="button"
                    onClick={handleAddMember}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs p-2 rounded-xl flex items-center justify-center w-1/3 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-4 flex justify-between">
              <button type="button" onClick={() => setStep(1)} className="text-slate-500 font-bold hover:underline text-xs cursor-pointer">Previous</button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="bg-indigo-600 text-white font-extrabold text-xs px-5 py-2.5 rounded-xl hover:bg-indigo-750 flex items-center gap-1 shadow-md cursor-pointer"
              >
                <span>Accessibility & Display</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: PREFERENCES & WALL TABLET MODE SETUP */}
        {step === 3 && (
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2"><Settings size={18} className="text-indigo-600" /> Accessibility & Dashboard settings</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Optimize the Family Commands dashboard spacing, layout scaling density, and wall mounted tablet options.</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="space-y-1.5">
                <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Theme Selection</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTheme("light")}
                    className={`p-3 rounded-xl border text-xs font-bold transition-all ${theme === "light" ? "bg-indigo-50 border-indigo-500 text-indigo-700 shadow-xs" : "border-slate-200 hover:bg-slate-50"}`}
                  >
                    ☀️ Light Theme
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme("dark")}
                    className={`p-3 rounded-xl border text-xs font-bold transition-all ${theme === "dark" ? "bg-indigo-950 border-indigo-500 text-indigo-305 shadow-xs" : "border-slate-200 hover:bg-slate-50"}`}
                  >
                    🌙 Dark Theme
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Font-Size Scaling</label>
                <select
                  value={fontSize}
                  onChange={(e) => setFontSize(e.target.value as any)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-3 text-xs focus:outline-hidden"
                >
                  <option value="small">Small (Legibility on Laptop)</option>
                  <option value="medium">Medium (Standard Desktop)</option>
                  <option value="large">Large (Kitchen Tablets)</option>
                  <option value="xlarge">X-Large (Wall mount tablet/iPad)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Spacing Density</label>
                <select
                  value={density}
                  onChange={(e) => setDensity(e.target.value as any)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-3 text-xs focus:outline-hidden"
                >
                  <option value="compact">Compact grid</option>
                  <option value="normal">Normal balance</option>
                  <option value="large">Large touch targets</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">Accessibility Profiles</label>
                <select
                  value={accessibility}
                  onChange={(e) => setAccessibility(e.target.value as any)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-3 text-xs focus:outline-hidden"
                >
                  <option value="normal">None (Standard Display)</option>
                  <option value="high-contrast">High Contrast Mode</option>
                  <option value="reduced-motion">Reduced Animations (Comfort)</option>
                  <option value="colorblind-friendly">Colorblind Friendly palette</option>
                </select>
              </div>
            </div>

            <hr className="border-slate-100 dark:border-slate-800" />

            {/* Tablet Mode explanation */}
            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-100 dark:border-slate-800 flex items-start gap-3">
              <input
                type="checkbox"
                id="onboard_wallMode"
                checked={wallMode}
                onChange={(e) => setWallMode(e.target.checked)}
                className="w-5 h-5 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer mt-0.5"
              />
              <label htmlFor="onboard_wallMode" className="space-y-1 select-none cursor-pointer text-slate-700 dark:text-slate-300">
                <span className="text-xs font-bold block">Enable lock screen tablet mode (Recommended for Wall tablets)</span>
                <p className="text-[10px] text-slate-400 font-light">Sets a read-only tablet framework. Unlocking options, editing roles, configuration rules, or logging out is restricted behind your 4-digit security PIN switcher.</p>
              </label>
            </div>

            <div className="pt-4 flex justify-between">
              <button type="button" onClick={() => setStep(2)} className="text-slate-500 font-bold hover:underline text-xs cursor-pointer">Previous</button>
              <button
                type="button"
                onClick={() => setStep(4)}
                className="bg-indigo-600 text-white font-extrabold text-xs px-5 py-2.5 rounded-xl hover:bg-indigo-750 flex items-center gap-1 shadow-md cursor-pointer"
              >
                <span>Final Summary</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: ONBOARDING REVIEW & ACTIVATE */}
        {step === 4 && (
          <div className="space-y-4 text-center">
            <div className="inline-flex p-3.5 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-450 rounded-full mb-2">
              <Check size={36} className="animate-bounce" />
            </div>
            
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Everything is configured!</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">Your family workspace, participant list, PIN security codes, and theme profiles are prepared to synchronize.</p>

            <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-100 dark:border-slate-800 text-left space-y-2 max-w-md mx-auto text-xs text-slate-650 dark:text-slate-350">
              <p>📍 <strong>Household:</strong> {hhName}</p>
              <p>👤 <strong>Members Setup:</strong> {members.map(m => m.name).join(", ")}</p>
              <p>🎛️ <strong>Optimizations:</strong> Scale: {fontSize}, Mode: {wallMode ? "Wall Tablet" : "Standard Laptop"}, Spacing: {density}</p>
            </div>

            <div className="pt-6 flex justify-between items-center max-w-md mx-auto">
              <button type="button" onClick={() => setStep(3)} className="text-slate-400 font-bold hover:underline text-xs cursor-pointer">Previous</button>
              <button
                type="button"
                onClick={handleSaveOnboarding}
                disabled={loading}
                className="bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 text-white font-extrabold text-xs px-6 py-3 rounded-xl shadow-md transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                {loading ? <RefreshCw className="animate-spin" size={14} /> : "Launch Command Calendar"}
              </button>
            </div>
          </div>
        )}

      </div>

    </div>
  );
}
