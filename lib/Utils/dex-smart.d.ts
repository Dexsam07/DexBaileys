import { EventEmitter } from 'events';
import { type IncomingMessage, type ServerResponse } from 'http';
import { proto } from '../../WAProto/index.js';
import type { AnyMessageContent, MiscMessageGenerationOptions, WAMessage, WAMessageKey } from '../Types/index.js';
type Events = {
    on: (event: any, listener: (arg: any) => void) => void;
    off: (event: any, listener: (arg: any) => void) => void;
};
type Sender = {
    sendMessage: (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
};
export type WaitForReplyOptions = {
    /** only accept a message from this user (or one of these users) */
    from?: string | string[];
    /** give up after this long (default 60 seconds); the result is then undefined */
    timeoutMs?: number;
    /** only accept a message that quotes the message with this id */
    quotedId?: string;
    /** extra test; return false to keep waiting */
    filter?: (message: WAMessage, text: string) => boolean | Promise<boolean>;
    /** also accept messages sent by the linked account itself (default false) */
    includeFromMe?: boolean;
    /** how two users are compared; the socket passes its PN/LID aware check */
    sameUser?: (a: string, b: string) => boolean | Promise<boolean>;
    /** stop waiting early */
    signal?: AbortSignal;
};
export type ReplyResult = {
    message: WAMessage;
    /** typed text, or the id of the button / list row that was tapped */
    text: string;
    chat: string;
    sender: string;
};
/**
 * Wait for the next message in `jid` that fits the options.
 * Resolves with the reply, or with undefined when the time is up.
 */
export declare const waitForReply: (ev: Events, jid: string, options?: WaitForReplyOptions) => Promise<ReplyResult | undefined>;
export type MessageStoreOptions = {
    /** most messages kept (default 20000); the oldest go first */
    max?: number;
    /** how long a message is kept (default 7 days, 0 = for ever) */
    ttlMs?: number;
    /** also keep status updates (default false) */
    includeStatus?: boolean;
    table?: string;
    now?: () => number;
};
/**
 * Keeps received and sent messages in one SQLite file, so `getMessage`,
 * anti-delete and poll results still work after a restart.
 * Needs Node 22.5 or newer.
 */
export declare const createMessageStore: (file: string, options?: MessageStoreOptions) => Promise<{
    /** start saving what the socket receives and sends; returns a function that stops it */
    bind: (ev: Events) => () => void;
    save: (msg: WAMessage) => boolean;
    /** the full stored message */
    load: (jid: string | null | undefined, id: string | null | undefined) => WAMessage | undefined;
    /** give this to makeWASocket as `getMessage` */
    getMessage: (key: WAMessageKey) => Promise<proto.IMessage | undefined>;
    /** newest first */
    recent: (jid: string, limit?: number) => WAMessage[];
    delete: (jid: string, id: string) => undefined;
    prune: () => void;
    count: () => number;
    close: () => void;
}>;
export type MessageStore = Awaited<ReturnType<typeof createMessageStore>>;
export type OutboxOptions = {
    /** JSON file the waiting messages are kept in; without it they only live in memory */
    file?: string;
    /** how often one message is tried before it is dropped (default 5) */
    maxAttempts?: number;
    /** most messages waiting at once (default 500) */
    maxPending?: number;
    /** a waiting message older than this is dropped (default 24 hours, 0 = never) */
    maxAgeMs?: number;
    /** pause between two messages while the outbox empties (default 1500 ms) */
    gapMs?: number;
    now?: () => number;
    onError?: (error: unknown) => void;
};
export type OutboxItem = {
    id: string;
    jid: string;
    content: AnyMessageContent;
    options?: MiscMessageGenerationOptions;
    queuedAt: number;
    attempts: number;
    lastError?: string;
};
export type OutboxResult = {
    status: 'sent';
    message: WAMessage | undefined;
} | {
    status: 'queued';
    id: string;
};
/**
 * Sends right away while the connection is open. When it is not, or the send
 * fails, the message waits (in a file, if one is given) and goes out as soon
 * as the connection is open again.
 *
 * A send that failed half way may already have reached WhatsApp, so a retry
 * can in rare cases deliver the same message twice.
 */
export declare const createOutbox: (sock: Sender & {
    ev: Events;
}, options?: OutboxOptions) => {
    /** send now, or keep the message until the connection is back */
    send: (jid: string, content: AnyMessageContent, sendOptions?: MiscMessageGenerationOptions) => Promise<OutboxResult>;
    /** try to send everything that is waiting; resolves with how many went out */
    flush: () => Promise<number>;
    /** tell the outbox the connection state yourself (it also listens to connection.update) */
    setOnline: (value: boolean) => void;
    pending: () => {
        id: string;
        jid: string;
        content: AnyMessageContent;
        options?: MiscMessageGenerationOptions;
        queuedAt: number;
        attempts: number;
        lastError?: string;
    }[];
    size: () => number;
    /** remove one waiting message */
    cancel: (id: string) => Promise<boolean>;
    clear: () => Promise<void>;
    on: (event: "queued" | "sent" | "dropped" | "flushed", listener: (...args: any[]) => void) => () => EventEmitter<[never]>;
    ready: Promise<void>;
    stop: () => void;
};
export type Outbox = ReturnType<typeof createOutbox>;
export type WebhookOptions = {
    /** shared secret, at least 16 characters. Required: without it anybody could send from your number */
    secret: string;
    /** incoming messages are POSTed to this address (optional) */
    url?: string;
    /** start an HTTP server on this port so your site can POST /send (optional) */
    port?: number;
    /** address the server listens on (default 127.0.0.1; use 0.0.0.0 on Railway and similar hosts) */
    host?: string;
    /** also forward messages sent by the linked account (default false) */
    includeFromMe?: boolean;
    /** forward group messages too (default true) */
    groups?: boolean;
    /** most /send requests per minute (default 30) */
    sendPerMinute?: number;
    /** biggest request body accepted (default 64 KB) */
    maxBodyBytes?: number;
    /** how the message is sent; give outbox.send or a guard here if you use one */
    send?: (jid: string, content: AnyMessageContent) => Promise<unknown>;
    /** give up on a slow webhook after this long (default 10 seconds) */
    timeoutMs?: number;
    fetch?: typeof fetch;
    now?: () => number;
    onError?: (error: unknown) => void;
};
export type WebhookPayload = {
    event: 'message';
    id: string;
    chat: string;
    sender: string;
    fromMe: boolean;
    isGroup: boolean;
    pushName: string;
    text: string;
    type: string | undefined;
    timestamp: number;
};
/** sha256 HMAC of the body, the value of the `x-dex-signature` header */
export declare const signWebhookBody: (body: string, secret: string) => string;
/** "919876543210" or a full jid -> jid; undefined when it is neither */
export declare const webhookTargetJid: (to: unknown) => string | undefined;
/**
 * Connects the socket to a website or shop.
 *  - out: every incoming message is POSTed to `url` as JSON, signed with `x-dex-signature`
 *  - in:  POST /send { "to": "9198...", "text": "..." } with the header `x-dex-secret`
 */
export declare const createWebhook: (sock: Sender & {
    ev: Events;
}, options: WebhookOptions) => {
    handle: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
    /** resolves with the port once the server is listening (undefined when no port was given) */
    listening: Promise<number> | undefined;
    stats: () => {
        forwarded: number;
        forwardFailed: number;
        received: number;
        rejected: number;
    };
    close: () => Promise<void>;
};
export type Webhook = ReturnType<typeof createWebhook>;
export {};
//# sourceMappingURL=dex-smart.d.ts.map