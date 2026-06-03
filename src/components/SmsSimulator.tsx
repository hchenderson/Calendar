import React, { useState } from "react";
import { MessageSquare, Calendar, Sparkles, Send, HelpCircle, Code, CheckCircle, RefreshCw } from "lucide-react";
import { SmsSimulatorMessage, ParsedSmsEvent, CalendarEvent } from "../types";

interface SmsSimulatorProps {
  onAddEvent: (event: CalendarEvent) => void;
  userId?: string;
}

export default function SmsSimulator({ onAddEvent }: SmsSimulatorProps) {
  const [messages, setMessages] = useState<SmsSimulatorMessage[]>([
    {
      id: "msg-init",
      text: "Welcome to SMS-to-Calendar! Type a request like:\n'Add soccer practice for Eli Thursday at 6pm, blue'",
      sender: "system",
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: "idle"
    }
  ]);
  const [inputText, setInputText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [lastParsed, setLastParsed] = useState<ParsedSmsEvent | null>(null);

  const handleSendSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const userMessage: SmsSimulatorMessage = {
      id: "msg-" + Date.now(),
      text: inputText,
      sender: "user",
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: "idle"
    };

    setMessages((prev) => [...prev, userMessage]);
    const term = inputText;
    setInputText("");
    setIsLoading(true);

    try {
      const res = await fetch("/api/sms-simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: term,
          currentDate: "2026-05-27" // Anchor date
        })
      });

      if (!res.ok) {
        throw new Error("Failed to parse via server NLP");
      }

      const data: ParsedSmsEvent = await res.json();
      setLastParsed(data);

      let responseText = "";
      let responseStatus: "success" | "clarification" | "error" = "success";

      if (data.ambiguous) {
        responseText = `⚠️ ${data.clarificationQuestion || "Message was ambiguous. Under what date and time should this happen or for which family member?"}`;
        responseStatus = "clarification";
      } else {
        responseText = `✅ Created event: "${data.title}" on ${data.date} at ${data.time || "anytime"}. Assigned to: ${data.person?.join(", ") || "the family"}. notes: ${data.notes || "none"}`;
        
        // Build actual calendar event to push to UI
        const hours = data.time ? parseInt(data.time.split(":")[0]) : 12;
        const mins = data.time ? parseInt(data.time.split(":")[1]) : 0;
        
        const startHour = hours.toString().padStart(2, '0');
        const startMin = mins.toString().padStart(2, '0');
        const endHour = (hours + 1).toString().padStart(2, '0');
        
        const eventToAdd: CalendarEvent = {
          id: "sms-" + Date.now(),
          title: data.title || "SMS Event",
          start: `${data.date}T${startHour}:${startMin}:00`,
          end: `${data.date}T${endHour}:${startMin}:00`,
          category: data.category || "Family",
          people: data.person || [],
          color: data.color || "sky",
          notes: data.notes || undefined,
          location: data.location || undefined,
          isSmsEvent: true
        };

        // Notify parent callback to inject event
        onAddEvent(eventToAdd);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: "msg-reply-" + Date.now(),
          text: responseText,
          sender: "system",
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          status: responseStatus,
          parsedResult: data
        }
      ]);

    } catch (err: any) {
      console.error(err);
      setMessages((prev) => [
        ...prev,
        {
          id: "msg-err-" + Date.now(),
          text: "❌ Error communicating with backend NLP parser. Falling back to simple mode.",
          sender: "system",
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          status: "error"
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-col h-full shadow-lg overflow-hidden transition-all duration-300">
      
      {/* Header */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-xl">
            <MessageSquare size={18} />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">SMS Webhook Cockpit</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Twilio Webhook NLP simulator</p>
          </div>
        </div>
        <button
          onClick={() => setShowJson(!showJson)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
            showJson 
              ? "bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300"
              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-450 hover:bg-slate-200 dark:hover:bg-slate-700"
          }`}
          title="Toggle JSON Output"
        >
          <Code size={13} />
          <span>JSON Schema</span>
        </button>
      </div>

      {/* Messages Sandbox & JSON Grid Splitter */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0 min-w-0">
        
        {/* Chat History Panel */}
        <div className="flex-1 flex flex-col overflow-y-auto p-4 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col max-w-[85%] ${
                m.sender === "user" ? "align-self-end ml-auto" : "align-self-start mr-auto"
              }`}
            >
              <div
                className={`p-3.5 rounded-2xl text-xs leading-relaxed shadow-sm transition-all ${
                  m.sender === "user"
                    ? "bg-indigo-600 text-white rounded-br-none"
                    : m.status === "success"
                    ? "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 border border-emerald-100 dark:border-emerald-900/30 rounded-bl-none"
                    : m.status === "clarification"
                    ? "bg-amber-50 dark:bg-amber-950/20 text-beer-800 dark:text-amber-300 border border-amber-100 dark:border-amber-900/35 rounded-bl-none"
                    : m.status === "error"
                    ? "bg-rose-550 border border-rose-100 dark:border-rose-950 text-rose-800 dark:text-rose-400 rounded-bl-none"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-bl-none"
                }`}
              >
                {m.text.split("\n").map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
              <div
                className={`text-[10px] text-slate-400 mt-1 flex items-center gap-1 ${
                  m.sender === "user" ? "justify-end" : "justify-start"
                }`}
              >
                <span>{m.timestamp}</span>
                {m.sender === "system" && m.status === "success" && (
                  <CheckCircle size={10} className="text-emerald-500" />
                )}
                {m.sender === "system" && m.status === "clarification" && (
                  <HelpCircle size={10} className="text-amber-500" />
                )}
              </div>
            </div>
          ))}
          {isLoading && (
            <div className="flex flex-col max-w-[85%] align-self-start mr-auto">
              <div className="p-3.5 bg-slate-550 dark:bg-slate-800 rounded-2xl rounded-bl-none text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <RefreshCw size={14} className="animate-spin text-indigo-500" />
                <span>Gemini parsing natural language...</span>
              </div>
            </div>
          )}
        </div>

        {/* JSON Schema Sidebar Component */}
        {showJson && (
          <div className="w-full md:w-80 border-t md:border-t-0 md:border-l border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 overflow-y-auto font-mono text-[11px] leading-relaxed select-text text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-2 mb-3 pb-2 border-b border-slate-200 dark:border-slate-800">
              <Sparkles size={14} className="text-indigo-500" />
              <span className="font-semibold text-xs text-slate-700 dark:text-slate-350">Gemini Parsing Schema</span>
            </div>
            {lastParsed ? (
              <pre className="bg-slate-100 dark:bg-slate-900 p-3 rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                {JSON.stringify(lastParsed, null, 2)}
              </pre>
            ) : (
              <div className="text-slate-400 dark:text-slate-500 italic py-6 text-center">
                Send a simulated text message to view Gemini's real-time structured schema output.
              </div>
            )}
            <div className="mt-4 text-[10px] text-slate-400 bg-white dark:bg-slate-900 border border-slate-150 dark:border-slate-850 p-2.5 rounded-lg">
              <span className="font-bold block mb-1">Webhook URL rules:</span>
              Once deployed, point your Twilio phone number Webhook HTTP POST to:
              <code className="block mt-1 bg-slate-100 dark:bg-slate-800 text-indigo-500 dark:text-indigo-400 p-1 rounded font-mono break-all text-[9.5px]">
                /api/sms-webhook
              </code>
            </div>
          </div>
        )}
      </div>

      {/* Input Sandbox Tray */}
      <form onSubmit={handleSendSms} className="p-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex gap-2">
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="E.g. Add soccer practice for Eli Thursday at 6pm, blue"
          disabled={isLoading}
          className="flex-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 dark:text-slate-150 text-slate-900"
        />
        <button
          type="submit"
          disabled={isLoading || !inputText.trim()}
          className="bg-indigo-600 hover:bg-indigo-750 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white rounded-xl px-4 py-2 flex items-center justify-center transition-all cursor-pointer"
        >
          <Send size={14} className="text-white" />
        </button>
      </form>
    </div>
  );
}
