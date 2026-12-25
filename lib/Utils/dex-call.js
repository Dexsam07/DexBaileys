/*! DexBaileys v1.15.1 — DEX SHYAM TECH | Shyam Chaudhari | Official library: https://github.com/Dexsam07/DexBaileys */
import { Boom } from '@hapi/boom';
import { CALL_AUDIO_PREFIX, CALL_VIDEO_PREFIX } from '../Defaults/index.js';
import { jidNormalizedUser } from '../WABinary/index.js';
const normalizeCaller = (value) => {
    const raw = String(value ?? '').trim();
    if (!raw) {
        throw new Boom('a caller entry cannot be empty', { statusCode: 400 });
    }
    if (raw.includes('@')) {
        const normalized = jidNormalizedUser(raw);
        if (!normalized) {
            throw new Boom(`"${raw}" is not a valid caller JID`, { statusCode: 400 });
        }
        return normalized;
    }
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
        throw new Boom(`"${raw}" is not a valid phone number`, { statusCode: 400 });
    }
    return `${digits}@s.whatsapp.net`;
};
const normalizeList = (list, name) => {
    if (list === undefined) {
        return new Set();
    }
    if (!Array.isArray(list)) {
        throw new Boom(`${name} must be an array of numbers or JIDs`, { statusCode: 400 });
    }
    return new Set(list.map(normalizeCaller));
};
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
export const createAntiCall = (sock, options = {}) => {
    if (!sock || typeof sock.ev?.on !== 'function' || typeof sock.rejectCall !== 'function') {
        throw new Boom('createAntiCall needs a socket with ev.on and rejectCall', { statusCode: 400 });
    }
    if (typeof sock.ev.off !== 'function' && typeof sock.ev.removeListener !== 'function') {
        throw new Boom('createAntiCall needs ev.off or ev.removeListener so it can be stopped', { statusCode: 400 });
    }
    const whitelist = normalizeList(options.whitelist, 'whitelist');
    const blacklist = normalizeList(options.blacklist, 'blacklist');
    const rejectAll = options.rejectAll ?? blacklist.size === 0;
    const rejectGroupCalls = options.rejectGroupCalls ?? true;
    const rejectVideoCalls = options.rejectVideoCalls ?? true;
    const message = options.message?.trim() || undefined;
    if (message && typeof sock.sendMessage !== 'function') {
        throw new Boom('createAntiCall message needs a socket with sendMessage', { statusCode: 400 });
    }
    let enabled = options.enabled ?? true;
    let stopped = false;
    const handled = new Set();
    const stats = { seen: 0, rejected: 0, allowed: 0, whitelisted: 0, messagesSent: 0, errors: 0 };
    const callerJids = (call) => [call.from, call.callerPn, call.chatId]
        .filter((jid) => !!jid && !jid.endsWith('@g.us'))
        .map(jid => jidNormalizedUser(jid))
        .filter(Boolean);
    const decide = (call) => {
        const callers = callerJids(call);
        if (callers.some(jid => whitelist.has(jid))) {
            return 'whitelist';
        }
        if (callers.some(jid => blacklist.has(jid))) {
            return 'blacklist';
        }
        if (!rejectAll) {
            return 'not-blacklisted';
        }
        if (call.isGroup && !rejectGroupCalls) {
            return 'group-allowed';
        }
        if (call.isVideo && !rejectVideoCalls) {
            return 'video-allowed';
        }
        return 'rejected';
    };
    const handleOffer = async (call) => {
        stats.seen++;
        let decision;
        if (!enabled) {
            decision = 'disabled';
        }
        else if (call.offline) {
            // the call already ended while this device was offline; rejecting now means nothing
            decision = 'offline';
        }
        else {
            decision = decide(call);
        }
        if (decision === 'rejected' || decision === 'blacklist') {
            if (!call.id || !call.from) {
                stats.errors++;
                decision = 'error';
            }
            else {
                try {
                    await sock.rejectCall(call.id, call.from);
                    stats.rejected++;
                    if (message) {
                        const to = callerJids(call)[0];
                        if (to) {
                            await sock.sendMessage(to, { text: message });
                            stats.messagesSent++;
                        }
                    }
                }
                catch {
                    stats.errors++;
                    decision = 'error';
                }
            }
        }
        else {
            stats.allowed++;
            if (decision === 'whitelist') {
                stats.whitelisted++;
            }
        }
        try {
            options.onCall?.(call, decision);
        }
        catch {
            // a broken log callback must not break call handling
        }
    };
    const listener = (calls) => {
        if (stopped || !Array.isArray(calls)) {
            return;
        }
        for (const call of calls) {
            if (!call || call.status !== 'offer') {
                continue;
            }
            // the same offer can be delivered twice; reject it only once
            if (call.id) {
                if (handled.has(call.id)) {
                    continue;
                }
                handled.add(call.id);
                if (handled.size > 200) {
                    handled.delete(handled.values().next().value);
                }
            }
            void handleOffer(call);
        }
    };
    sock.ev.on('call', listener);
    return {
        stop: () => {
            if (stopped) {
                return;
            }
            stopped = true;
            if (typeof sock.ev.off === 'function') {
                sock.ev.off('call', listener);
            }
            else {
                sock.ev.removeListener('call', listener);
            }
        },
        stats: () => ({ ...stats }),
        setEnabled: (value) => {
            enabled = !!value;
        },
        isEnabled: () => enabled
    };
};
/**
 * Create a WhatsApp call link and return the full URL, ready to send:
 * `https://call.whatsapp.com/video/<token>` or `https://call.whatsapp.com/voice/<token>`.
 * Whoever opens the link joins from their own phone; the bot does not join the call.
 */
export const createCallLinkUrl = async (sock, type = 'video', event, timeoutMs) => {
    if (!sock || typeof sock.createCallLink !== 'function') {
        throw new Boom('createCallLinkUrl needs a socket with createCallLink', { statusCode: 400 });
    }
    if (type !== 'audio' && type !== 'video') {
        throw new Boom('a call link is either "audio" or "video"', { statusCode: 400 });
    }
    const token = await sock.createCallLink(type, event, timeoutMs);
    if (!token) {
        throw new Boom('WhatsApp did not return a call-link token', { statusCode: 502 });
    }
    return (type === 'video' ? CALL_VIDEO_PREFIX : CALL_AUDIO_PREFIX) + token;
};
