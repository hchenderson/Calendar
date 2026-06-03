/**
 * Twilio SMS Integration Helper Module
 * Part of "Family Command Calendar" PWA
 * 
 * This module defines types, helper functions, and scaffolds for 
 * processing inbound and outbound SMS messages, validating payloads,
 * normalizing numbers, and routing parsed commands.
 */

import { ParsedSmsEvent } from "./types";

/**
 * 1. XML SPECIAL CHARACTER ESCAPING
 * To avoid broken TwiML responses, any user input going into the XML response
 * must be strictly escaped.
 */
export function escapeXml(text: string): string {
  if (!text) return "";
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * 2. TWIML RESPONSE GENERATOR
 * Generates valid TwiML XML to instruct Twilio to reply directly.
 * Standard Content-Type for this must be 'text/xml'.
 */
export function generateTwimlResponse(messageText: string): string {
  const escapedMessage = escapeXml(messageText);
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>${escapedMessage}</Message>
</Response>`;
}

/**
 * 3. PHONE NUMBER NORMALIZATION (E.164)
 * Formats a phone number input to standard E.164 standard.
 * e.g., "555-019-9999" -> "+15550199999"
 * e.g., "+1 (555) 019-9999" -> "+15550199999"
 */
export function normalizePhoneNumber(phone: string): string {
  if (!phone) return "";
  // Strip everything except numbers and '+' sign
  const cleaned = phone.replace(/[^\d+]/g, "");
  
  // US default fallback if it's 10 digits without a country code
  if (cleaned.length === 10 && !cleaned.startsWith("+")) {
    return `+1${cleaned}`;
  }
  // American/New York area code support for 11 digits starting with 1
  if (cleaned.length === 11 && cleaned.startsWith("1") && !cleaned.startsWith("+")) {
    return `+${cleaned}`;
  }
  // Fallback to ensuring there is a leading '+'
  if (!cleaned.startsWith("+")) {
    return `+${cleaned}`;
  }
  return cleaned;
}

/**
 * SMS Command Enum
 */
export type SmsCommandType = 
  | "HELP" 
  | "TODAY" 
  | "TOMORROW" 
  | "YES" 
  | "CANCEL" 
  | "STOP" 
  | "START" 
  | "CREATE_EVENT" 
  | "UNKNOWN";

/**
 * 4. DETECT SIMPLE COMMANDS
 * Check message text against core system commands.
 */
export function detectSmsCommand(body: string): SmsCommandType {
  if (!body) return "UNKNOWN";
  const normalized = body.trim().toUpperCase();
  
  if (normalized === "HELP") return "HELP";
  if (normalized === "TODAY") return "TODAY";
  if (normalized === "TOMORROW") return "TOMORROW";
  if (["YES", "Y", "CONFIRM", "OK", "CORRECT"].includes(normalized)) return "YES";
  if (["CANCEL", "N", "NO", "ABORT", "NEVERMIND"].includes(normalized)) return "CANCEL";
  if (["STOP", "UNSUBSCRIBE", "BLOCK"].includes(normalized)) return "STOP";
  if (["START", "SUBSCRIBE", "JOIN", "RESUME"].includes(normalized)) return "START";
  
  // Default to interpreting as a calendar creation prompt (e.g., "Add soccer practice at 5")
  return "CREATE_EVENT";
}

/**
 * 5. FUTURE-READY SCROLL / TODO PLACEHOLDERS
 */

/**
 * TODO: AI SMS EVENT PARSER
 * Integrates Gemini server-side SDK to parse raw natural language (e.g., "dentist Eli Friday 2")
 * into structured calendar event fields.
 */
export async function parseSmsWithAi(body: string, senderName: string = "User"): Promise<ParsedSmsEvent> {
  // Placeholder implementation for first versions (Eco mode)
  // In the future version, this will call model 'gemini-2.5-flash' using @google/genai
  return {
    title: `SMS Event from ${senderName}`,
    date: null,
    time: null,
    person: [],
    category: "Family",
    color: "indigo",
    notes: `Raw text: ${body}`,
    location: null,
    ambiguous: false,
    clarificationQuestion: null
  };
}

/**
 * TODO: YES/CANCEL CONFIRMATION FLOW REGISTER
 * Registers a pending SMS action and alerts the family member to reply YES or CANCEL
 * before persisting to the permanent Google/Firebase Calendar.
 */
export function registerPendingAction(phone: string, rawMessage: string, draft: any) {
  // Register action with 10 minute TTL
  console.log(`[Pending action registered for ${phone}]: Response expected within 10m.`);
}

/**
 * TODO: GOOGLE CALENDAR EVENT CREATION PROXIER
 * Reauthenticates Google Calendar API or Service accounts under the household owner's ID
 * to dynamically insert, edit, or delete items.
 */
export async function createGoogleCalendarEvent(userId: string, eventDetails: any): Promise<any> {
  console.log(`[Google Calendar Sync]: Creating event for User ID: ${userId}`, eventDetails);
  return { success: true, eventId: "gcal-mock-id" };
}

/**
 * TODO: TWILIO SIGNATURE VALIDATION MIDDLEWARE
 * Verifies that the incoming request actually originated from Twilio
 * using Twilio-Sdk custom header validation and authorization tokens.
 */
export function validateTwilioSignature(req: any, authToken: string): boolean {
  // Before enabling production: Use 'twilio' NPM package to validate the x-twilio-signature
  // req.headers['x-twilio-signature'] === twilio.validateRequest(...)
  return true;
}

/**
 * 6. SECURITY COMPLIANCE CHECKLIST & NOTES
 * 
 * 🔒 SECURITY NOTES:
 * -----------------
 * 1. Twilio Signature Verification:
 *    Always validate incoming HTTP POST requests using the X-Twilio-Signature header in server.ts
 *    to block malicious client calls pretending to be Twilio.
 * 
 * 2. Server-side Secret Keys:
 *    All Twilio credentials (Auth Tokens, Account SIDs) must live strictly in environment variables
 *    and NEVER be bundled with build assets or exposed via API routes.
 * 
 * 3. Idempotency & Message Deduplication:
 *    Verify incoming 'MessageSid' parameters. Store it in sms_messages and ensure no duplicate Sid is
 *    processed twice to avoid infinite billing loops or cascading calendar modifications.
 * 
 * 4. Permission Enforcements:
 *    Reject unrecognized incoming sender numbers. Check if 'isVerified' is true and 'canCreateEvents'
 *    is enabled on the associated 'SmsPhoneMapping' before accepting requests.
 * 
 * 5. Opt-Out Guarding:
 *    Maintain strict compliance with mobile carriers. If a STOP request is received, immediately
 *    add to 'sms_opt_outs' and block all future outgoing SMS transmissions until START is received.
 */
