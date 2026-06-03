import React, { useState, useEffect } from "react";
import { Users, Palette, Sliders, Plus, Trash2, Check, ShieldAlert, Monitor, PhoneCall, Info, Link2, CheckCircle, RefreshCw, PenTool, Key, Settings, Loader2 } from "lucide-react";
import { FamilyMember, ColorRule, UserPreference, GoogleCalendar, GoogleConnectedAccount } from "../types";
import { fetchGoogleCalendarList } from "../googleCalendar";

interface ProfileSettingsProps {
  familyMembers: FamilyMember[];
  colorRules: ColorRule[];
  preferences: UserPreference;
  onAddFamilyMember: (name: string, color: string) => void;
  onRemoveFamilyMember: (id: string) => void;
  onUpdateFamilyMember: (id: string, updates: Partial<FamilyMember>) => void;
  onUpdateRuleColor: (ruleId: string, color: string) => void;
  onUpdatePreference: <K extends keyof UserPreference>(key: K, value: UserPreference[K]) => void;
  isAuthenticated: boolean;
  googleToken?: string | null;
  onSyncEvents?: () => void;

  // Multiple Google accounts integration support
  googleConnectedAccounts?: GoogleConnectedAccount[];
  onAddGoogleAccount?: () => void;
  onDisconnectGoogleAccount?: (googleUserId: string) => void;
  onRefreshGoogleAccountCalendars?: (googleUserId: string) => void;
  onToggleGoogleCalendar?: (googleUserId: string, calId: string) => void;
}

const tailwindColors = [
  { name: "Blue", class: "blue" },
  { name: "Rose/Red", class: "rose" },
  { name: "Emerald/Green", class: "emerald" },
  { name: "Amber/Yellow", class: "amber" },
  { name: "Orange", class: "orange" },
  { name: "Purple", class: "purple" },
  { name: "Indigo", class: "indigo" },
  { name: "Teal", class: "teal" }
];

export default function ProfileSettings({
  familyMembers,
  colorRules,
  preferences,
  onAddFamilyMember,
  onRemoveFamilyMember,
  onUpdateFamilyMember,
  onUpdateRuleColor,
  onUpdatePreference,
  isAuthenticated,
  googleToken,
  onSyncEvents,
  googleConnectedAccounts = [],
  onAddGoogleAccount,
  onDisconnectGoogleAccount,
  onRefreshGoogleAccountCalendars,
  onToggleGoogleCalendar
}: ProfileSettingsProps) {
  const [activeTab, setActiveTab] = useState<"profiles" | "colors" | "display" | "integrations">("profiles");

  const [twilioStatus, setTwilioStatus] = useState<{
    active: boolean;
    phoneNumber: string | null;
    accountSid: string | null;
    fields?: {
      accountSid: boolean;
      authToken: boolean;
      phoneNumber: boolean;
    };
  } | null>(null);
  const [loadingTwilio, setLoadingTwilio] = useState(false);

  // States for expanding and inline editing profiles
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState("rose");
  const [editRole, setEditRole] = useState<"Owner" | "Admin" | "Family Member" | "Viewer" | "Child">("Family Member");
  const [editPin, setEditPin] = useState("1234");

  const startEditing = (m: FamilyMember) => {
    setExpandedMemberId(m.id);
    setEditName(m.name);
    setEditColor(m.color);
    setEditRole(m.role || "Family Member");
    setEditPin(m.pinCode || "1234");
  };

  const handleSaveMember = (id: string) => {
    if (!editName.trim()) return;
    onUpdateFamilyMember(id, {
      name: editName.trim(),
      color: editColor,
      role: editRole,
      pinCode: editPin
    });
    setExpandedMemberId(null);
  };


  useEffect(() => {
    if (activeTab === "integrations") {
      setLoadingTwilio(true);
      fetch("/api/config/twilio")
        .then((r) => r.json())
        .then((data) => {
          setTwilioStatus(data);
          setLoadingTwilio(false);
        })
        .catch((e) => {
          console.error("Failed to load Twilio configuration status:", e);
          setLoadingTwilio(false);
        });
    }
  }, [activeTab]);
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberColor, setNewMemberColor] = useState("rose");

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim()) return;
    onAddFamilyMember(newMemberName.trim(), newMemberColor);
    setNewMemberName("");
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col h-full shadow-lg overflow-hidden shrink-0 transition-all duration-305">
      
      {/* Navigation tabs */}
      <div className="border-b border-slate-250 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex p-0.5 gap-0.5">
        <button
          onClick={() => setActiveTab("profiles")}
          className={`flex-1 py-2.5 px-1.5 rounded-lg text-[10px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-all text-center cursor-pointer ${
            activeTab === "profiles"
              ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm border border-slate-200/50 dark:border-slate-800"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
          }`}
        >
          <Users size={12} />
          <span>Profiles</span>
        </button>
        <button
          onClick={() => setActiveTab("colors")}
          className={`flex-1 py-2.5 px-1.5 rounded-lg text-[10px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-all text-center cursor-pointer ${
            activeTab === "colors"
              ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm border border-slate-200/50 dark:border-slate-800"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
          }`}
        >
          <Palette size={12} />
          <span>Colors</span>
        </button>
        <button
          onClick={() => setActiveTab("display")}
          className={`flex-1 py-2.5 px-1.5 rounded-lg text-[10px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-all text-center cursor-pointer ${
            activeTab === "display"
              ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm border border-slate-200/50 dark:border-slate-800"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
          }`}
        >
          <Sliders size={12} />
          <span>Display</span>
        </button>
        <button
          onClick={() => setActiveTab("integrations")}
          className={`flex-1 py-2.5 px-1.5 rounded-lg text-[10px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-all text-center cursor-pointer ${
            activeTab === "integrations"
              ? "bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm border border-slate-200/50 dark:border-slate-800"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
          }`}
        >
          <Link2 size={12} />
          <span>Syncs</span>
        </button>
      </div>

      {/* Database sync notification */}
      {!isAuthenticated && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-3 py-2 flex items-center gap-2 text-[10px] text-amber-700 dark:text-amber-300">
          <Info size={12} className="shrink-0" />
          <span>Running locally. Log in with Google to persist profile & color rules in Firestore.</span>
        </div>
      )}

      {/* Pane Content */}
      <div className="flex-1 p-4 overflow-y-auto min-h-0">
        
        {/* TAB 1: FAMILY PROFILES */}
        {activeTab === "profiles" && (
          <div className="space-y-4">
            <h4 className="font-semibold text-slate-850 dark:text-slate-200 text-xs text-slate-700 dark:text-slate-350">
              Create Family Members
            </h4>
            <form onSubmit={handleAddMember} className="space-y-3 p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800/60">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="e.g. Eli"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  className="bg-white dark:bg-slate-900 border border-slate-250 dark:border-slate-800 text-xs px-2.5 py-1.5 rounded-lg text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
                
                <select
                  value={newMemberColor}
                  onChange={(e) => setNewMemberColor(e.target.value)}
                  className="bg-white dark:bg-slate-900 border border-slate-250 dark:border-slate-800 text-xs px-2 py-1.5 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none"
                >
                  {tailwindColors.map((c) => (
                    <option key={c.class} value={c.class}>{c.name}</option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full bg-indigo-650 hover:bg-indigo-700 text-white rounded-lg py-1.5 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus size={14} className="text-white" />
                <span>Add Member</span>
              </button>
            </form>

            <div className="space-y-2 mt-20">
              <span className="text-[11px] font-bold text-slate-450 dark:text-slate-500 block uppercase tracking-wider">
                Active Family Profiles ({familyMembers.length})
              </span>
              <div className="grid grid-cols-1 gap-2 max-h-[220px] overflow-y-auto">
                {familyMembers.map((m) => {
                  const isExpanded = expandedMemberId === m.id;
                  const isOwner = m.role === "Owner";
                  
                  return (
                    <div
                      key={m.id}
                      className={`p-2.5 bg-slate-50 dark:bg-slate-950 rounded-xl border transition-all ${
                        isExpanded
                          ? "border-indigo-500/50 bg-indigo-50/10 dark:bg-indigo-950/10 shadow-sm"
                          : "border-slate-200 dark:border-slate-850 hover:border-slate-300 dark:hover:border-slate-800"
                      }`}
                    >
                      {/* Collapsed top bar */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-3.5 h-3.5 rounded-full bg-${m.color}-500 shadow-sm border border-white`} />
                          <div className="flex flex-col">
                            <span className="text-xs font-semibold text-slate-850 dark:text-slate-200 flex items-center gap-1.5">
                              {m.name}
                              <span className={`text-[8px] tracking-wide uppercase px-1 py-0.5 rounded font-extrabold ${
                                isOwner 
                                  ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
                                  : m.role === "Admin"
                                  ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                                  : m.role === "Child"
                                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                  : "bg-slate-500/10 text-slate-500 dark:text-slate-400"
                              }`}>
                                {m.role || "Member"}
                              </span>
                            </span>
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => (isExpanded ? setExpandedMemberId(null) : startEditing(m))}
                            className="text-slate-400 hover:text-indigo-600 p-1 rounded-md hover:bg-slate-150 dark:hover:bg-slate-900 transition-colors text-[10px] font-semibold flex items-center gap-1"
                          >
                            <span>{isExpanded ? "Close" : "Change / Edit"}</span>
                          </button>
                          
                          {!isOwner && (
                            <button
                              onClick={() => onRemoveFamilyMember(m.id)}
                              className="text-slate-400 hover:text-rose-500 p-1 rounded-md hover:bg-slate-150 dark:hover:bg-slate-900 transition-colors"
                              title="Delete Profile"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Expanded interactive form panel */}
                      {isExpanded && (
                        <div className="mt-3 pt-3 border-t border-slate-150 dark:border-slate-850 space-y-2.5 text-left text-xs animate-slide-down">
                          <div className="space-y-1">
                            <label className="text-[9px] uppercase font-bold text-slate-400 block">Name</label>
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full bg-white dark:bg-slate-900 border border-slate-250 dark:border-slate-800 text-[11px] px-2 py-1 rounded"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1">
                              <label className="text-[9px] uppercase font-bold text-slate-400 block">Color Category</label>
                              <select
                                value={editColor}
                                onChange={(e) => setEditColor(e.target.value)}
                                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] p-1 rounded"
                              >
                                {tailwindColors.map((c) => (
                                  <option key={c.class} value={c.class}>{c.name}</option>
                                ))}
                              </select>
                            </div>

                            <div className="space-y-1">
                              <label className="text-[9px] uppercase font-bold text-slate-400 block">Tablet Pin</label>
                              <input
                                type="text"
                                maxLength={4}
                                placeholder="4-digit pin"
                                value={editPin}
                                onChange={(e) => setEditPin(e.target.value.replace(/\D/g, ""))}
                                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] px-2 py-1 rounded tracking-widest text-center"
                              />
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[9px] uppercase font-bold text-slate-400 block">System Authority / Role</label>
                            <select
                              value={editRole}
                              onChange={(e) => setEditRole(e.target.value as any)}
                              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] p-1.5 rounded"
                            >
                              <option value="Owner">Owner (Primary Administrative Account)</option>
                              <option value="Admin">Admin (Can edit rules and invite users)</option>
                              <option value="Family Member">Family Member</option>
                              <option value="Viewer">Viewer (Read-only view)</option>
                              <option value="Child">Child (Kid-friendly lock-down)</option>
                            </select>
                            {editRole === "Owner" && !isOwner && (
                              <div className="text-[9px] bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 p-1.5 rounded mt-1.5 leading-normal">
                                ⚠️ Changing role to **Owner** will transfer final account ownership of the household credentials to this user.
                              </div>
                            )}
                          </div>

                          <button
                            onClick={() => handleSaveMember(m.id)}
                            className="w-full mt-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[11px] font-bold py-1.5 flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <span>Save Changes</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
                {familyMembers.length === 0 && (
                  <p className="text-xs text-slate-450 italic py-3 text-center">No family members registered yet.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: CATEGORY COLORS */}
        {activeTab === "colors" && (
          <div className="space-y-3">
            <h4 className="font-semibold text-xs text-slate-700 dark:text-slate-350 flex items-center gap-2 pb-1">
              <span>Color Assignments by Category</span>
            </h4>
            <p className="text-[11px] text-slate-500 leading-normal pb-2">
              Color coding applies to day, week, and month calendars based on the rule targets below.
            </p>
            
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {colorRules.map((rule) => (
                <div
                  key={rule.id}
                  className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-850 rounded-xl flex items-center justify-between"
                >
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wide">{rule.type}</span>
                    <span className="text-xs font-semibold text-slate-850 dark:text-slate-200">{rule.target}</span>
                  </div>
                  
                  {/* Select Color assignment */}
                  <div className="flex items-center gap-1.5">
                    <select
                      value={rule.color}
                      onChange={(e) => onUpdateRuleColor(rule.id, e.target.value)}
                      className="bg-white dark:bg-slate-900 border border-slate-250 dark:border-slate-800 text-[11px] p-1.5 rounded-lg text-slate-850 dark:text-slate-250"
                    >
                      {tailwindColors.map((c) => (
                        <option key={c.class} value={c.class}>{c.name}</option>
                      ))}
                    </select>
                    <div className={`w-4 h-4 rounded-full bg-${rule.color}-500 shrink-0 shadow-inner`} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: COMMAND DISPLAY */}
        {activeTab === "display" && (
          <div className="space-y-5">
            <h4 className="font-semibold text-xs text-slate-700 dark:text-slate-350">
              Wall Display Optimization
            </h4>
            
            {/* Dark Mode */}
            <div className="flex items-center justify-between p-2.5 bg-slate-50 dark:bg-slate-950/60 rounded-xl">
              <div>
                <span className="text-xs font-semibold text-slate-850 dark:text-slate-205 block">Theme Override</span>
                <span className="text-[10px] text-slate-400 block">Adapt to lighting</span>
              </div>
              <div className="flex bg-slate-200 dark:bg-slate-800 rounded-lg p-0.5">
                <button
                  onClick={() => onUpdatePreference("theme", "light")}
                  className={`px-3 py-1 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                    preferences.theme === "light"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Light
                </button>
                <button
                  onClick={() => onUpdatePreference("theme", "dark")}
                  className={`px-3 py-1 text-[10px] font-bold rounded-md transition-all cursor-pointer ${
                    preferences.theme === "dark"
                      ? "bg-slate-900 text-white shadow-sm"
                      : "text-slate-400 hover:text-slate-250"
                  }`}
                >
                  Dark
                </button>
              </div>
            </div>

            {/* Font scaling */}
            <div className="space-y-1.5 p-2.5 bg-slate-50 dark:bg-slate-950/60 rounded-xl">
              <div className="flex justify-between">
                <div>
                  <span className="text-xs font-semibold text-slate-850 dark:text-slate-205 block">Text Scale</span>
                  <span className="text-[10px] text-slate-400 block">Large text for legibility</span>
                </div>
                <span className="text-xs font-bold text-indigo-600 capitalize">{preferences.fontSize}</span>
              </div>
              <div className="grid grid-cols-4 gap-1 mt-1 bg-slate-205 dark:bg-slate-800/80 rounded-lg p-0.5">
                {(["small", "medium", "large", "xlarge"] as const).map((sz) => (
                  <button
                    key={sz}
                    onClick={() => onUpdatePreference("fontSize", sz)}
                    className={`py-1 text-[10px] font-bold rounded capitalize transition-all cursor-pointer ${
                      preferences.fontSize === sz
                        ? "bg-white dark:bg-slate-900/90 text-indigo-600 shadow-xs"
                        : "text-slate-500 hover:text-slate-805"
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            {/* Density Layout */}
            <div className="space-y-1.5 p-2.5 bg-slate-50 dark:bg-slate-950/60 rounded-xl">
              <div className="flex justify-between">
                <div>
                  <span className="text-xs font-semibold text-slate-850 dark:text-slate-205 block">Display Density</span>
                  <span className="text-[10px] text-slate-400 block font-light">Spaciousness level</span>
                </div>
                <span className="text-xs font-bold text-indigo-600 capitalize">{preferences.density}</span>
              </div>
              <div className="grid grid-cols-3 gap-1 mt-1 bg-slate-205 dark:bg-slate-800/80 rounded-lg p-0.5">
                {(["compact", "normal", "large"] as const).map((dn) => (
                  <button
                    key={dn}
                    onClick={() => onUpdatePreference("density", dn)}
                    className={`py-1 text-[10px] font-bold rounded transition-all capitalize cursor-pointer ${
                      preferences.density === dn
                        ? "bg-white dark:bg-slate-900/90 text-indigo-600 shadow-xs"
                        : "text-slate-500 hover:text-slate-805"
                    }`}
                  >
                    {dn}
                  </button>
                ))}
              </div>
            </div>

            {/* Minimalist Wall-mounted display Lock */}
            <div className="flex items-center justify-between p-2.5 bg-slate-50 dark:bg-slate-950/60 rounded-xl">
              <div className="flex items-center gap-2">
                <Monitor size={15} className="text-indigo-600" />
                <div>
                  <span className="text-xs font-semibold text-slate-850 dark:text-slate-205 block">Wall Tablet Lock</span>
                  <span className="text-[10px] text-slate-400 block font-light">Removes sidebar controls</span>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={preferences.wallMode}
                  onChange={(e) => onUpdatePreference("wallMode", e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-350 peer-focus:outline-none rounded-full peer dark:bg-slate-705 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-slate-600 peer-checked:bg-indigo-650"></div>
              </label>
            </div>

            {/* Custom SMS virtual mapping */}
            <div className="space-y-1.5 p-2.5 bg-slate-50 dark:bg-slate-950/60 rounded-xl">
              <div className="flex items-center gap-2">
                <PhoneCall size={14} className="text-emerald-500" />
                <span className="text-xs font-semibold text-slate-850 dark:text-slate-205">Connected SMS Terminal</span>
              </div>
              <input
                type="text"
                placeholder="+1 (555) 012-3456"
                value={preferences.smsNumber || ""}
                onChange={(e) => onUpdatePreference("smsNumber", e.target.value)}
                className="w-full bg-white dark:bg-slate-900 border border-slate-350 dark:border-slate-800 text-[11px] px-2 py-1.5 rounded-lg text-slate-850 dark:text-slate-200 placeholder-slate-400 text-center"
              />
              <span className="text-[9px] text-slate-400 text-center block">
                Link simulated sender phone number for webhook logs.
              </span>
            </div>

          </div>
        )}

        {/* TAB 4: INTEGRATIONS SETUP & VERIFICATION */}
        {activeTab === "integrations" && (
          <div className="space-y-5">
            <h4 className="font-semibold text-xs text-slate-705 dark:text-slate-350 flex items-center gap-2">
              <Link2 size={13} className="text-indigo-600" />
              <span>Smart Synchronization & Webhooks</span>
            </h4>

            {/* 1. TWILIO STATUS CARDS */}
            <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-205 dark:border-slate-850 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-extrabold uppercase tracking-widest text-slate-450 block">Twilio SMS Webhook</span>
                {loadingTwilio ? (
                  <span className="text-[9px] font-medium text-slate-400">Loading...</span>
                ) : twilioStatus?.active ? (
                  <span className="text-[9px] inline-flex items-center gap-1 bg-emerald-50 text-emerald-600 border border-emerald-110 font-bold px-2 py-0.5 rounded-full uppercase">
                    <CheckCircle size={8} /> Active
                  </span>
                ) : (
                  <span className="text-[9px] inline-flex items-center gap-1 bg-amber-50 text-amber-650 border border-amber-100 font-bold px-2 py-0.5 rounded-full uppercase">
                    Pending Keys
                  </span>
                )}
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-405 leading-normal font-light">
                Twilio integration allows any family member to securely send schedule instructions over standard cellular SMS.
              </p>

              {loadingTwilio ? (
                <div className="h-10 bg-slate-100 dark:bg-slate-800 animate-pulse rounded-lg"></div>
              ) : twilioStatus ? (
                <div className="space-y-2 pt-1 text-[11px]">
                  <div className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 border border-slate-200/50 dark:border-slate-800 rounded-lg">
                    <span className="text-slate-400">Account status:</span>
                    <span className={`font-bold ${twilioStatus.active ? "text-emerald-600" : "text-amber-600"}`}>
                      {twilioStatus.active ? "Keys Validated" : "Awaiting Credentials"}
                    </span>
                  </div>

                  {twilioStatus.phoneNumber && (
                    <div className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 border border-slate-200/50 dark:border-slate-800 rounded-lg">
                      <span className="text-slate-400">Sender Number:</span>
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{twilioStatus.phoneNumber}</span>
                    </div>
                  )}

                  {twilioStatus.accountSid && (
                    <div className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 border border-slate-200/50 dark:border-slate-800 rounded-lg">
                      <span className="text-slate-400">Account SID:</span>
                      <span className="font-mono text-slate-600 dark:text-slate-400 text-[10px]">{twilioStatus.accountSid}</span>
                    </div>
                  )}

                  {!twilioStatus.active && (
                    <div className="p-2.5 bg-amber-500/5 border border-amber-500/10 rounded-xl space-y-1">
                      <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 block">How to connect:</span>
                      <p className="text-[10px] text-slate-550 dark:text-slate-400 leading-normal">
                        To add your Twilio Account, click **"Settings" &gt; "Secrets"** in the top control panel, and set the following environment variables:
                        <code className="block mt-1 p-1 bg-slate-200 dark:bg-slate-800 rounded text-[9px] font-mono text-slate-800 dark:text-slate-200 select-all">
                          TWILIO_ACCOUNT_SID
                          TWILIO_AUTH_TOKEN
                          TWILIO_PHONE_NUMBER
                        </code>
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab("integrations")}
                  className="w-full text-[10px] py-1 bg-slate-100 hover:bg-slate-200 rounded font-bold"
                >
                  Verify Server Status
                </button>
              )}
            </div>

            {/* 2. GOOGLE CALENDAR SYNC & MULTI-ACCOUNT MANAGEMENT */}
            <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-205 dark:border-slate-850 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-extrabold uppercase tracking-widest text-slate-450 block">Google Account Connections</span>
                {onAddGoogleAccount && (
                  <button
                    type="button"
                    onClick={onAddGoogleAccount}
                    className="text-[9px] px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-400 font-bold rounded-lg border border-indigo-200 dark:border-indigo-900 flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Plus size={10} />
                    <span>Add Account</span>
                  </button>
                )}
              </div>

              {googleConnectedAccounts.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-455 leading-normal font-light">
                  No Google Accounts are currently connected. Tap the "Add Account" button to link accounts (e.g. yours and your partner's) and display schedules on the shared dashboard.
                </p>
              ) : (
                <div className="space-y-4">
                  {googleConnectedAccounts.map((account) => (
                    <div key={account.googleUserId} className="p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                      <div className="flex items-center justify-between block">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {account.photoURL ? (
                            <img
                              src={account.photoURL}
                              alt={account.displayName}
                              referrerPolicy="no-referrer"
                              className="w-5 h-5 rounded-full object-cover border border-slate-200 dark:border-slate-800 shrink-0"
                            />
                          ) : (
                            <div className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] font-bold text-slate-600 dark:text-slate-400 shrink-0 uppercase">
                              {account.displayName ? account.displayName.slice(0, 2) : "G"}
                            </div>
                          )}
                          <div className="min-w-0 leading-tight text-left">
                            <span className="text-[11px] font-bold text-slate-850 dark:text-slate-200 truncate block max-w-[120px]">{account.displayName || "Google User"}</span>
                            <span className="text-[9px] text-slate-450 truncate block max-w-[125px]">{account.email}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          {onRefreshGoogleAccountCalendars && (
                            <button
                              type="button"
                              onClick={() => onRefreshGoogleAccountCalendars(account.googleUserId)}
                              className="p-1 hover:bg-slate-100 dark:hover:bg-slate-805 text-slate-500 dark:text-slate-400 rounded-lg transition-colors cursor-pointer"
                              title="Refresh Calendars"
                            >
                              <RefreshCw size={11} />
                            </button>
                          )}
                          {onDisconnectGoogleAccount && (
                            <button
                              type="button"
                              onClick={() => onDisconnectGoogleAccount(account.googleUserId)}
                              className="p-1 hover:bg-red-50 dark:hover:bg-red-950/20 text-red-500 hover:text-red-600 rounded-lg transition-colors cursor-pointer"
                              title="Disconnect"
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Expiration reconnect Banner */}
                      {account.tokenExpired && (
                        <div className="p-1.5 border border-amber-200/60 bg-amber-50 dark:bg-amber-950/20 text-amber-750 dark:text-amber-400 rounded-lg text-[9px] flex items-center justify-between gap-1 text-left">
                          <span className="font-semibold leading-tight">Token Expired. Reconnect requested.</span>
                          {onAddGoogleAccount && (
                            <button
                              type="button"
                              onClick={onAddGoogleAccount}
                              className="text-[8.5px] px-1.5 py-0.5 bg-amber-600 text-white font-extrabold rounded-md hover:bg-amber-700 uppercase tracking-wide cursor-pointer"
                            >
                              Reconnect
                            </button>
                          )}
                        </div>
                      )}

                      {/* Calendar list */}
                      <div className="pl-1.5 border-l border-slate-100 dark:border-slate-800 space-y-1 text-left">
                        <span className="text-[8.5px] font-extrabold text-slate-400 block uppercase tracking-wider">Account Calendars</span>
                        {account.calendars.length === 0 ? (
                          <span className="text-[9px] text-slate-400 italic">No calendars fetched. Click refresh.</span>
                        ) : (
                          <div className="space-y-1 max-h-[140px] overflow-y-auto pr-1">
                            {account.calendars.map((cal) => {
                              const isSelected = (account.selectedCalendarIds || []).includes(cal.id);
                              const isReadOnly = cal.accessRole === "reader" || cal.accessRole === "freeBusyReader";
                              return (
                                <div
                                  key={cal.id}
                                  className={`flex items-center justify-between p-1.5 rounded-lg border text-[10px] transition-all ${
                                    isSelected
                                      ? "bg-slate-50/50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 shadow-xs"
                                      : "bg-slate-100/30 dark:bg-slate-950/30 border-slate-150/40 dark:border-slate-850/40 opacity-60"
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0 border border-black/10"
                                      style={{ backgroundColor: cal.backgroundColor || "#6366f1" }}
                                    />
                                    <div className="min-w-0 leading-tight">
                                      <span className="font-semibold text-slate-800 dark:text-slate-300 truncate block max-w-[150px]">{cal.summary}</span>
                                      <span className="text-[7.5px] font-bold text-slate-400 dark:text-slate-500 uppercase mt-0.5 block">
                                        {isReadOnly ? "Read-Only" : "Editable"}
                                      </span>
                                    </div>
                                  </div>
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => onToggleGoogleCalendar && onToggleGoogleCalendar(account.googleUserId, cal.id)}
                                    className="w-3 h-3 rounded text-indigo-600 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:ring-0 cursor-pointer accent-indigo-600"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="p-2.5 bg-indigo-500/5 border border-indigo-500/10 rounded-xl space-y-1 text-[10px]">
                <div className="flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400 font-bold">
                  <Info size={11} />
                  <span>Iframe Popup Advisory:</span>
                </div>
                <p className="text-slate-500 dark:text-slate-400 leading-normal">
                  By default, AI Studio runs inside a sandboxed iframe. If Google Sign-in popups are blocked or fail to authorize, click the **"Open App in New Tab"** button in the upper-right corner of the preview area first to sign in cleanly.
                </p>
              </div>
            </div>

          </div>
        )}

      </div>
    </div>
  );
}
