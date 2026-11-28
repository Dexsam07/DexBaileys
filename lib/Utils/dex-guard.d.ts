import type { AnyMessageContent, MiscMessageGenerationOptions, WAMessage } from '../Types/index.js';
export type SyncKeyRequestResult = 'none' | 'already-asked' | 'requested' | 'failed';
/**
 * Asks the phone for app state sync keys this device does not have.
 * Every key id is asked for once only, unless `retryAfterMs` has passed.
 */
export declare const createSyncKeyRequester: (request: (keyIds: string[]) => Promise<unknown>, options?: {
    retryAfterMs?: number;
    now?: () => number;
    onError?: (error: unknown) => void;
}) => {
    ask: (keyIds: (string | undefined | null)[]) => Promise<SyncKeyRequestResult>;
    asked: () => string[];
    reset: () => void;
};
export type OfflineDrainStatus = 'complete' | 'timeout';
/**
 * After login the server replays what was missed while offline and then says "done".
 * If that "done" never arrives the socket would wait forever with its events held back.
 * This watch calls `onDone` exactly once: with 'complete' when the server finishes,
 * or with 'timeout' when nothing arrived for `timeoutMs`.
 */
export declare const createOfflineDrainWatch: (onDone: (status: OfflineDrainStatus) => void, options?: {
    timeoutMs?: number;
    setTimer?: (fn: () => void, ms: number) => unknown;
    clearTimer?: (id: unknown) => void;
}) => {
    /** call once logged in */
    start: () => void;
    /** call for every offline stanza received, pushes the deadline forward */
    touch: () => void;
    /** call when the server says the offline replay is over */
    complete: () => boolean;
    stop: () => void;
    isFinished: () => boolean;
};
export type DisconnectAction = 'reconnect' | 'reconnect-now' | 'wait' | 'relogin' | 'stop';
export type DisconnectRisk = 'none' | 'low' | 'high';
export type DisconnectInfo = {
    code?: number;
    reason: string;
    action: DisconnectAction;
    risk: DisconnectRisk;
    /** a plain sentence fit for a log or an owner message */
    message: string;
};
/** Read a `connection.update` close error (or a status code) and say what it means and what to do */
export declare const classifyDisconnect: (error: unknown) => DisconnectInfo;
export type WarmupOptions = {
    /** messages allowed on the first day, default 20 */
    startPerDay?: number;
    /** limit once warm-up is over, default 1000 */
    maxPerDay?: number;
    /** days the warm-up lasts, default 7 */
    days?: number;
};
/** Daily message limit for a number that is `ageDays` days old (0 = first day). Grows evenly up to `maxPerDay`. */
export declare const warmupLimit: (ageDays: number, options?: WarmupOptions) => number;
export type GuardLevel = 'ok' | 'careful' | 'danger';
export type GuardStatus = {
    level: GuardLevel;
    /** 0 to 100 */
    risk: number;
    reasons: string[];
    paused: boolean;
    pausedUntil?: number;
    ageDays: number;
    sentToday: number;
    limitToday: number;
    newChatsToday: number;
    newChatLimit: number;
    disconnectsLastHour: number;
    failedSendsLastHour: number;
    lastDisconnect?: DisconnectInfo;
};
export type GuardOptions = WarmupOptions & {
    /** when this number was first linked (ms). Without it, or a `file`, the guard counts from its first run */
    firstSeenAt?: number;
    /** JSON file that remembers the first-linked day and today's counters across restarts */
    file?: string;
    /** how many chats never messaged before may be opened per day, default 15 */
    newChatsPerDay?: number;
    /** gap between two sends in ms, default 1500 */
    minDelayMs?: number;
    /** extra random gap in ms, default 1500 */
    jitterMs?: number;
    /** how long sending stays paused after a danger signal, default 30 minutes */
    pauseMs?: number;
    /** called when the level changes */
    onLevel?: (status: GuardStatus) => void;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
    random?: () => number;
};
type GuardEvents = {
    on: (event: any, listener: (arg: any) => void) => void;
    off: (event: any, listener: (arg: any) => void) => void;
};
type GuardSender = {
    sendMessage: (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
};
/**
 * A sending guard for bot numbers: warm-up limit for a new number, a cap on new chats per day,
 * human-like gaps, and an automatic pause when WhatsApp shows a warning sign.
 * It lowers the risk of a ban. It cannot promise that a number will not be banned.
 */
export declare const createGuard: (sock: GuardSender, ev: GuardEvents, options?: GuardOptions) => {
    /** send through the guard: waits its turn, refuses with a 429 error when a limit or pause applies */
    send: <T = WAMessage | undefined>(jid: string, content: AnyMessageContent, sendOptions?: MiscMessageGenerationOptions) => Promise<T>;
    /** would a message to this chat go out right now */
    canSend: (jid: string) => Promise<boolean>;
    status: () => Promise<GuardStatus>;
    /** mark chats as already known (for example everyone who wrote to the bot first) so they do not count as new */
    markKnown: (...jids: string[]) => Promise<void>;
    pause: (ms?: number) => void;
    resume: () => void;
    idle: () => Promise<void>;
    stop: () => void;
};
export type VoiceNoteOptions = {
    ffmpegPath?: string;
    /** opus bitrate, default '32k' */
    bitrate?: string;
    /** cut the audio after this many seconds */
    maxSeconds?: number;
};
export type VoiceNote = {
    /** ogg/opus, mono, 48 kHz: what WhatsApp records itself */
    data: Buffer;
    seconds: number;
    /** 64 bars, each 0 to 100 */
    waveform: Uint8Array;
    mimetype: 'audio/ogg; codecs=opus';
};
/** 64 loudness bars (0 to 100) from signed 16-bit mono PCM */
export declare const waveformFromPcm: (pcm: Buffer, bars?: number) => Uint8Array<ArrayBuffer>;
/**
 * Turn any audio (mp3, m4a, wav, a video's sound...) into a real WhatsApp voice note:
 * ogg/opus mono with its length and waveform, ready to send with `ptt: true`.
 */
export declare const toVoiceNote: (input: Buffer, options?: VoiceNoteOptions) => Promise<VoiceNote>;
export {};
//# sourceMappingURL=dex-guard.d.ts.map