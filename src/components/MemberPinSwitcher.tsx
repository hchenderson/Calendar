import React, { useState } from "react";
import { Lock, Unlock, Users, KeyRound, Check, X, AlertCircle } from "lucide-react";

interface Member {
  id: string;
  name: string;
  role: "Owner" | "Admin" | "Family Member" | "Viewer" | "Child";
  color: string;
}

interface MemberPinSwitcherProps {
  members: Member[];
  token: string;
  onSuccess: (switchedProfile: any) => void;
  onClose?: () => void;
}

export default function MemberPinSwitcher({ members, token, onSuccess, onClose }: MemberPinSwitcherProps) {
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [pin, setPin] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Pad number clicks
  const handleKeyClick = (num: string) => {
    setError(null);
    if (pin.length < 4) {
      const newPin = pin + num;
      setPin(newPin);
      
      // If reached 4 digits, trigger verification instantly
      if (newPin.length === 4) {
        verifyPin(newPin);
      }
    }
  };

  const handleBackspace = () => {
    setError(null);
    if (pin.length > 0) {
      setPin(pin.slice(0, -1));
    }
  };

  const handleClear = () => {
    setError(null);
    setPin("");
  };

  const verifyPin = async (completedPin: string) => {
    if (!selectedMember) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/household/members/pin-switch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          memberId: selectedMember.id,
          pinCode: completedPin
        })
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Incorrect 4-digit PIN.");
      }

      setPin("");
      onSuccess(data.activeProfile);
    } catch (err: any) {
      setError(err.message || "Incorrect 4-digit security PIN.");
      setPin(""); // reset pin on error
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 z-[9999] animate-fade-in">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 max-w-sm w-full mx-auto shadow-2xl relative space-y-6">
        
        {/* CLOSE BUTTON */}
        {onClose && (
          <button
            onClick={onClose}
            className="absolute right-4 top-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer hover:bg-slate-55"
          >
            <X size={15} />
          </button>
        )}

        {/* CONTAINER HEADER */}
        <div className="text-center">
          <div className="inline-flex p-3 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 rounded-full mb-2">
            <KeyRound size={22} />
          </div>
          <h3 className="text-md font-bold text-slate-900 dark:text-white">Quick Profile PIN Switcher</h3>
          <p className="text-[11px] text-slate-400 font-light mt-0.5">Switch active tablet users instantly to customize layouts or permissions.</p>
        </div>

        {/* STEP 1: CHOOSE PROFILE */}
        {!selectedMember ? (
          <div className="space-y-4">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block text-center">Select your profile:</span>
            <div className="grid grid-cols-2 gap-2.5">
              {members.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    setSelectedMember(m);
                    setError(null);
                    setPin("");
                  }}
                  className="bg-slate-50 dark:bg-slate-950 hover:bg-indigo-50/15 p-3.5 rounded-xl border border-slate-105 dark:border-slate-850 flex flex-col items-center gap-1.5 transition-all text-center group cursor-pointer"
                >
                  <div className={`w-3.5 h-3.5 rounded-full bg-${m.color} border border-white dark:border-slate-900 shadow-md group-hover:scale-110 transition-transform`}></div>
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate max-w-[100px]">{m.name}</p>
                    <span className="text-[8px] uppercase font-extrabold bg-slate-205 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-501">{m.role}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* STEP 2: PIN KEYPAD */
          <div className="space-y-5 animate-scale-up">
            
            {/* Switched Member Title */}
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={() => setSelectedMember(null)}
                className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
              >
                ← Back
              </button>
              <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-200">
                <div className={`w-2 h-2 rounded-full bg-${selectedMember.color}`}></div>
                <span className="text-xs font-bold text-slate-800 dark:text-slate-205">{selectedMember.name}</span>
              </div>
            </div>

            {/* PIN INDICATORS */}
            <div className="flex justify-center gap-3 py-1">
              {[0, 1, 2, 3].map((idx) => {
                const filled = pin.length > idx;
                return (
                  <div
                    key={idx}
                    className={`w-3.5 h-3.5 rounded-full border transition-all duration-150 ${filled ? "bg-indigo-600 border-indigo-600 scale-110" : "bg-slate-100 border-slate-300 dark:bg-slate-900 dark:border-slate-800"}`}
                  ></div>
                );
              })}
            </div>

            {error && (
              <div className="p-2.5 bg-red-50 dark:bg-red-950/20 border border-red-100 dark:border-red-900 text-[10px] text-red-650 rounded-lg flex items-center justify-center gap-1.5">
                <AlertCircle size={12} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* PHYSICAL KEYPAD NUMBER BOARD */}
            <div className="grid grid-cols-3 gap-2.5 max-w-[210px] mx-auto pt-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => handleKeyClick(num)}
                  disabled={loading}
                  className="w-14 h-14 bg-slate-100 dark:bg-slate-950 hover:bg-slate-200/60 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-full flex items-center justify-center text-md font-extrabold text-slate-800 dark:text-white cursor-pointer active:scale-95 transition-all"
                >
                  {num}
                </button>
              ))}
              <button
                type="button"
                onClick={handleClear}
                disabled={loading}
                className="w-14 h-14 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10px] font-bold text-slate-500 rounded-full flex items-center justify-center cursor-pointer transition-colors"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => handleKeyClick("0")}
                disabled={loading}
                className="w-14 h-14 bg-slate-100 dark:bg-slate-950 hover:bg-slate-200/60 border border-slate-200 dark:border-slate-800 rounded-full flex items-center justify-center text-md font-extrabold text-slate-800 dark:text-white cursor-pointer active:scale-95 transition-all"
              >
                0
              </button>
              <button
                type="button"
                onClick={handleBackspace}
                disabled={loading}
                className="w-14 h-14 hover:bg-slate-100 dark:hover:bg-slate-800 text-[10px] font-bold text-slate-500 rounded-full flex items-center justify-center cursor-pointer transition-colors"
              >
                Delete
              </button>
            </div>

            <div className="text-[9px] text-center text-slate-400 font-light">
              <span>Touch the numbers. Active members and their PINs: {members.map(m => `${m.name} (${m.pinCode})`).join(", ")}</span>
            </div>

          </div>
        )}

      </div>
    </div>
  );
}
