import React, { useState, useEffect } from "react";
import { Monitor, Smartphone, Shield, Activity, RefreshCw, LogOut, CheckCircle, SmartphoneIcon, AlertOctagon } from "lucide-react";

interface DeviceSession {
  tokenId: string;
  isCurrent: boolean;
  browser: string;
  os: string;
  ipAddress: string;
  lastActive: string;
  expiresAt: string;
}

interface LoginHistoryEntry {
  status: "success" | "failed" | "blocked";
  timestamp: string;
  browser: string;
  os: string;
  ipAddress: string;
}

interface DeviceManagementProps {
  token: string;
  onSessionRevoked?: () => void;
}

export default function DeviceManagement({ token, onSessionRevoked }: DeviceManagementProps) {
  const [loading, setLoading] = useState(false);
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [history, setHistory] = useState<LoginHistoryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const fetchSessionAudits = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/devices", {
        headers: { "Authorization": `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("Could not retrieve session audits list.");
      const data = await res.json();
      setDevices(data.activeDevices || []);
      setHistory(data.loginHistory || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSessionAudits();
  }, [token]);

  const handleRevoke = async (tokenId: string) => {
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/auth/devices/revoke", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ tokenId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      
      setSuccess("Session terminated successfully.");
      fetchSessionAudits();
      if (onSessionRevoked) onSessionRevoked();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRevokeOthers = async () => {
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/auth/devices/revoke-others", {
        method: "POST",
        headers: { "Authorization": `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setSuccess("All of your other session environments have been logged out securely.");
      fetchSessionAudits();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div id="device-management-card" className="bg-white dark:bg-slate-900 border border-slate-205 dark:border-slate-800 rounded-2xl p-5 md:p-6 shadow-sm space-y-6">
      
      {/* CARD TITLE */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 rounded-xl">
            <Monitor size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Active Device Sessions</h3>
            <p className="text-[10px] text-slate-400 font-light">Audit coordinates, browser details, and terminate secondary tablets.</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchSessionAudits}
            className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-505 transition-colors cursor-pointer"
            title="Refresh logs"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>
          
          <button
            onClick={handleRevokeOthers}
            className="text-[10px] bg-rose-50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 hover:bg-rose-100/75 border border-rose-100 dark:border-rose-900 px-2.5 py-1.5 rounded-lg font-bold transition-all cursor-pointer"
          >
            Revoke Others
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/20 border border-rose-105 rounded-xl text-xs text-rose-600 flex items-center gap-2">
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 rounded-xl text-xs text-emerald-650 flex items-center gap-2">
          <span>{success}</span>
        </div>
      )}

      {/* ACTIVE DEVICES */}
      <div className="space-y-2.5">
        <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">Authenticated Frames:</span>
        
        {devices.length === 0 ? (
          <p className="text-xs text-slate-400 italic">No logged-in sessions detected.</p>
        ) : (
          <div className="space-y-2">
            {devices.map((dev, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl border flex items-center justify-between transition-all ${dev.isCurrent ? "bg-indigo-50/20 border-indigo-200/60 dark:border-indigo-900/40" : "bg-slate-50/40 border-slate-100 hover:bg-slate-50 dark:border-slate-850 dark:bg-slate-900/40"}`}
              >
                <div className="flex items-center gap-2.5">
                  <div className={`p-1.5 rounded-lg ${dev.isCurrent ? "bg-indigo-100 text-indigo-600" : "bg-slate-100 text-slate-500"}`}>
                    {dev.os.toLowerCase().includes("ios") || dev.os.toLowerCase().includes("android") ? <SmartphoneIcon size={14} /> : <Monitor size={14} />}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-[11px] font-bold text-slate-800 dark:text-slate-205">{dev.browser} ({dev.os})</p>
                      {dev.isCurrent && (
                        <span className="text-[8px] bg-emerald-50 text-emerald-600 border border-emerald-100 font-bold px-1.5 py-0.2 rounded uppercase">Current Device</span>
                      )}
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">IP: {dev.ipAddress} • Active: {new Date(dev.lastActive).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                </div>

                {!dev.isCurrent && (
                  <button
                    onClick={() => handleRevoke(dev.tokenId)}
                    className="p-1.5 hover:bg-rose-50 dark:hover:bg-rose-955/20 text-slate-400 hover:text-rose-500 rounded-lg cursor-pointer transition-colors"
                    title="Revoke session"
                  >
                    <LogOut size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* LOGIN AUDITING TRAIL */}
      <div className="space-y-2 pt-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 flex items-center gap-1"><Activity size={10} className="text-slate-400" /> System Login Audit Trail:</span>
          <span className="text-[9px] font-mono text-slate-400">Max 50 logs shown</span>
        </div>

        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-105 dark:border-slate-850 max-h-[140px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-850">
          {history.length === 0 ? (
            <p className="p-3 text-[10px] text-slate-400 italic text-center">No auditing logs recorded.</p>
          ) : (
            history.map((h, idx) => (
              <div key={idx} className="p-2 px-3 text-[10px] flex items-center justify-between select-text hover:bg-slate-50/85">
                <div className="flex items-center gap-2">
                  <div className={`p-1 rounded-full ${h.status === "success" ? "bg-emerald-100 text-emerald-600" : h.status === "blocked" ? "bg-amber-100 text-amber-600" : "bg-rose-100 text-rose-600"}`}>
                    {h.status === "success" && <CheckCircle size={8} />}
                    {h.status === "failed" && <AlertOctagon size={8} />}
                    {h.status === "blocked" && <Shield size={8} />}
                  </div>
                  <div>
                    <span className="font-bold text-slate-700 dark:text-slate-300">{h.status === "success" ? "Authorized Signature" : h.status === "blocked" ? "Rate-limit Block" : "Authentication Failure"}</span>
                    <p className="text-[9px] text-slate-400">{h.browser} • {h.ipAddress}</p>
                  </div>
                </div>
                <span className="font-mono text-slate-400 text-[9px]">{new Date(h.timestamp).toLocaleDateString()} {new Date(h.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: "2-digit" })}</span>
              </div>
            ))
          )}
        </div>
      </div>

    </div>
  );
}
