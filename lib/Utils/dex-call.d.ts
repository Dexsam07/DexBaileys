import type { WACallEvent } from '../Types/index.js';
/**
 * Call helpers that work on the signalling DexBaileys already has:
 * incoming-call events, rejecting a call, and call links.
 * DexBaileys does not place or answer media calls itself.
 */
/** the part of a socket the anticall helper needs */
export interface AntiCallSocket {
    ev: {
        on(event: 'call', handler: (calls: WACallEvent[]) => void): unknown;
        off?(event: 'call', handler: (calls: WACallEvent[]) => void): unknown;
        removeListener?(event: 'call', handler: (calls: WACallEvent[]) => void): unknown;
    };
    rejectCall(callId: string, callFrom: string): Promise<unknown>;
    sendMessage?(jid: string, content: {
        text: string;
    }): Promise<unknown>;
}
export type AntiCallDecision = 'rejected' | 'whitelist' | 'blacklist' | 'group-allowed' | 'video-allowed' | 'not-blacklisted' | 'disabled' | 'offline' | 'error';
export interface AntiCallOptions {
    /** start rejecting straight away (default true); turn it on/off later with setEnabled */
    enabled?: boolean;
    /**
     * Callers that are never rejected: phone numbers (with country code), phone-number
     * JIDs or LID JIDs. The whitelist always wins, even over the blacklist.
     */
    whitelist?: string[];
    /**
     * When given (and rejectAll is not set), only these callers are rejected and
     * everybody else may ring. Same formats as the whitelist.
     */
    blacklist?: string[];
    /** reject every incoming call except the whitelist (default: true unless a blacklist is given) */
    rejectAll?: boolean;
    /** reject group calls too (default true); false lets group calls ring */
    rejectGroupCalls?: boolean;
    /** reject video calls too (default true); false lets video calls ring */
    rejectVideoCalls?: boolean;
    /** text sent to the caller after their call is rejected, e.g. "Call mat karo, message karo" */
    message?: string;
    /** called for every incoming call offer with what was decided; a throwing callback is ignored */
    onCall?: (call: WACallEvent, decision: AntiCallDecision) => unknown;
}
export interface AntiCallStats {
    /** incoming call offers seen */
    seen: number;
    rejected: number;
    /** offers let through (whitelist, group/video exemption, not blacklisted, disabled, offline) */
    allowed: number;
    whitelisted: number;
    messagesSent: number;
    /** rejects or follow-up messages that failed */
    errors: number;
}
export interface AntiCallHandle {
    /** stop listening; safe to call more than once */
    stop(): void;
    stats(): AntiCallStats;
    setEnabled(enabled: boolean): void;
    isEnabled(): boolean;
}
/**
 * Automatically reject incoming WhatsApp calls.
 *
 * ```js
 * const anticall = sock.createAntiCall({
 *   whitelist: ['917384287404'], // owner ka number kabhi reject nahi hoga
 *   message: 'Call receive nahi hota, message karo.'
 * })
 * anticall.stop()
 * ```
 *
 * Only the incoming 'offer' is acted on; ringing/accept/terminate and the other
 * call updates are ignored, and a stale offline offer is never rejected.
 */
export declare const createAntiCall: (sock: AntiCallSocket, options?: AntiCallOptions) => AntiCallHandle;
/** the part of a socket the call-link helper needs */
export interface CallLinkSocket {
    createCallLink(type: 'audio' | 'video', event?: {
        startTime: number;
    }, timeoutMs?: number): Promise<string | undefined>;
}
/**
 * Create a WhatsApp call link and return the full URL, ready to send:
 * `https://call.whatsapp.com/video/<token>` or `https://call.whatsapp.com/voice/<token>`.
 * Whoever opens the link joins from their own phone; the bot does not join the call.
 */
export declare const createCallLinkUrl: (sock: CallLinkSocket, type?: "audio" | "video", event?: {
    startTime: number;
}, timeoutMs?: number) => Promise<string>;
