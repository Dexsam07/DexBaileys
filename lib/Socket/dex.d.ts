import { Boom } from '@hapi/boom';
import type { Transform } from 'stream';
import type { AnyMediaMessageContent, AnyMessageContent, GroupMetadata, MiscMessageGenerationOptions, SocketConfig, WAMediaUpload, WAMessage, WAMessageKey } from '../Types/index.js';
import { type AutoStatusOptions, type AntiCallOptions, type ChannelStatusResult, type GroupStatusResult, type EasyButtonsContent, type DexMenuOptions, type DexOwnerOptions, type DexScriptOptions, type OutboxOptions, type WaitForReplyOptions, type WebhookOptions, type GuardOptions, type VoiceNoteOptions, type DeletedMessageEvent, type DeleteWatcherOptions, type StickerPackInfo, type StickerPackItem, type GroupCache, type ReactionTapEvent, type ReactionTapOptions, type SendQueueOptions, type StickerExifOptions, type StickerWebpOptions, type TypingOptions, type ViewOnceMediaType } from '../Utils/index.js';
import { USyncQuery } from '../WAUSync/index.js';
import { makeCommunitiesSocket } from './communities.js';
export type StickerReactionOptions = {
    /** how many sticker reactions to add (1 to 30, default 1) */
    count?: number;
    /** wait between two reactions in ms (default 0) */
    delayMs?: number;
    /** force the animated flag; by default it is read from the webp itself */
    animated?: boolean;
    /** photos, GIFs and short videos given as a Buffer are turned into a sticker first (default true) */
    convert?: boolean | StickerWebpOptions;
};
export type StickerTapOptions = ReactionTapOptions & StickerReactionOptions;
export type UsernameResult = {
    username: string;
    jid: string;
    lid?: string;
    pn?: string;
    exists: boolean;
};
export type AlbumItem = Extract<AnyMediaMessageContent, {
    image: WAMediaUpload;
} | {
    video: WAMediaUpload;
}>;
export type StickerPackOptions = StickerPackInfo & {
    /** webp stickers; photos, GIFs and short videos are converted */
    stickers: (Buffer | StickerPackItem)[];
    /** png shown as the pack icon; made from the first sticker when left out */
    trayIcon?: Buffer;
    convert?: StickerWebpOptions;
};
type DexBase = Pick<ReturnType<typeof makeCommunitiesSocket>, 'sendMessage' | 'relayMessage' | 'waUploadToServer' | 'updateMediaMessage' | 'signalRepository' | 'user' | 'ev' | 'sendPresenceUpdate' | 'groupMetadata' | 'readStatus' | 'reactToStatus' | 'executeUSyncQuery' | 'rejectCall' | 'createCallLink' | 'query' | 'generateMessageTag' | 'authState'>;
/** the DexBaileys helper methods, bound to a socket */
export type TagAllOptions = MiscMessageGenerationOptions & {
    /** only mention the admins */
    adminsOnly?: boolean;
    /** write the @numbers under the text (default false = hidden tag) */
    showList?: boolean;
};
export declare const makeDexHelpers: (sock: DexBase, logger: SocketConfig["logger"], sharedGroupCache?: GroupCache) => {
    /** one snapshot of the connection: state, uptime, last message, disconnect count */
    health: (quietMs?: number) => {
        scheduled: number;
        state: "connecting" | "open" | "close";
        connectedAt?: number;
        uptimeMs: number;
        lastMessageAt?: number;
        messagesReceived: number;
        disconnects: number;
        lastDisconnectAt?: number;
        lastDisconnectCode?: number;
        healthy: boolean;
    };
    /**
     * React to a message with one or more stickers / photos (the round
     * pictures WhatsApp shows around a message). Animated webp stays
     * animated; a photo, GIF or short video Buffer is converted first.
     */
    sendStickerReaction: (key: WAMessageKey, stickers: WAMediaUpload | WAMediaUpload[], options?: StickerReactionOptions) => Promise<string[]>;
    /** call `handler` when an emoji is put on a message (default: only by the linked account) */
    onReactionTap: (handler: (event: ReactionTapEvent) => unknown, options?: ReactionTapOptions) => {
        stop: () => void;
        idle: () => Promise<void>;
    };
    /**
     * Emoji shortcut: when the linked account (or whoever `allow` accepts)
     * puts an emoji on a message, that message gets the sticker reactions.
     */
    stickerReactOnTap: (stickers: WAMediaUpload | WAMediaUpload[], options?: StickerTapOptions) => {
        stop: () => void;
        idle: () => Promise<void>;
    };
    /** same person? works across phone number, bare digits and LID */
    isSameUser: (a: string | undefined | null, b: string | undefined | null) => Promise<boolean>;
    /** phone-number JID and LID of a user, as far as they are known locally */
    resolveUserJids: (jid: string) => Promise<{
        pn?: string;
        lid?: string;
    }>;
    /** send several photos / videos as one album */
    sendAlbum: (jid: string, items: AlbumItem[], options?: MiscMessageGenerationOptions & {
        delayMs?: number;
    }) => Promise<{
        album: WAMessage;
        items: WAMessage[];
    }>;
    /**
     * Download the view-once photo / video / voice note in `message`, or in
     * the message it replies to.
     */
    downloadViewOnce: <T extends "buffer" | "stream" = "buffer">(message: WAMessage, type?: T) => Promise<{
        type: ViewOnceMediaType;
        mimetype: string | undefined;
        caption: string | undefined;
        data: T extends "stream" ? Transform : Buffer;
    }>;
    /** group metadata cache, kept fresh from the socket's group events */
    groupCache: {
        get: (jid: string, force?: boolean) => Promise<GroupMetadata>;
        lookup: (jid: string) => GroupMetadata | undefined;
        set: (data: GroupMetadata) => void;
        delete: (jid: string) => boolean;
        clear: () => void;
        size: () => number;
        bind: (ev: {
            on: (event: any, listener: (arg: any) => void) => void;
            off: (event: any, listener: (arg: any) => void) => void;
        }) => () => void;
        setFetcher: (fetch: (jid: string) => Promise<GroupMetadata>) => void;
    };
    /** group metadata from the cache (asks WhatsApp only when it is missing or `fresh` is true) */
    getGroup: (jid: string, fresh?: boolean) => Promise<GroupMetadata>;
    /** JIDs of the group's admins */
    groupAdmins: (jid: string) => Promise<string[]>;
    /** is `user` an admin of the group? works with a number, a JID or a LID */
    isGroupAdmin: (jid: string, user: string) => Promise<boolean>;
    /** is the linked account itself an admin of the group? */
    isBotAdmin: (jid: string) => Promise<boolean>;
    /** mention everybody (or only the admins) in a group */
    tagAll: (jid: string, text?: string, options?: TagAllOptions) => Promise<WAMessage | undefined>;
    /** text, sender, quoted, reply(), react() and download() for a received message */
    serialize: (message: WAMessage) => {
        key: import("../index.js").proto.IMessageKey & {
            remoteJidAlt?: string;
            remoteJidUsername?: string;
            participantAlt?: string;
            participantUsername?: string;
            server_id?: string;
            addressingMode?: string;
            isViewOnce?: boolean;
            editActorJid?: string;
            editActorFromMe?: boolean;
            editActorPushName?: string;
        };
        id: string;
        chat: string;
        isGroup: boolean;
        fromMe: boolean;
        sender: string;
        pushName: string;
        type: string | undefined;
        text: string;
        mentions: string[];
        isMedia: boolean;
        message: import("../index.js").proto.IMessage | undefined;
        quoted: {
            key: WAMessageKey;
            id: string;
            sender: string;
            fromMe: boolean;
            type: string | undefined;
            text: string;
            isMedia: boolean;
            message: import("../index.js").proto.IMessage | undefined;
            raw: WAMessage;
            download: () => Promise<Buffer<ArrayBufferLike>>;
        } | undefined;
        raw: WAMessage;
        reply: (reply: string | AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<any>;
        send: (reply: string | AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<any>;
        react: (emoji: string) => Promise<any>;
        delete: () => Promise<any>;
        download: () => Promise<Buffer<ArrayBufferLike>>;
    };
    /** call `handler` with the original message when somebody deletes a message for everyone */
    onMessageDeleted: (handler: (event: DeletedMessageEvent) => unknown, options?: DeleteWatcherOptions) => {
        stop: () => void;
        size: () => number;
        idle: () => Promise<void>;
    };
    /** show "typing..." (or "recording...") for a moment, then send */
    sendWithTyping: (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions & TypingOptions) => Promise<WAMessage | undefined>;
    /** view, react to and collect incoming statuses */
    autoStatus: (options?: AutoStatusOptions) => {
        stop: () => void;
        idle: () => Promise<void>;
    };
    /** a queue that spaces out sendMessage calls, see createSendQueue */
    createSendQueue: (options?: SendQueueOptions) => {
        send: <T = WAMessage | undefined>(jid: string, content: AnyMessageContent, sendOptions?: MiscMessageGenerationOptions) => Promise<T>;
        readonly size: number;
        clear: () => void;
        idle: () => Promise<void>;
    };
    /** wait for the next message in a chat (typed text or a tapped button); undefined when the time is up */
    waitForReply: (jid: string, options?: WaitForReplyOptions) => Promise<import("../index.js").ReplyResult | undefined>;
    /** send a question, then wait for the answer; by default only an answer from `options.from` counts */
    ask: (jid: string, question: string | AnyMessageContent, options?: WaitForReplyOptions & {
        sendOptions?: MiscMessageGenerationOptions;
    }) => Promise<import("../index.js").ReplyResult | undefined>;
    /** messages sent while offline wait and go out when the connection is back */
    createOutbox: (options?: OutboxOptions) => {
        send: (jid: string, content: AnyMessageContent, sendOptions?: MiscMessageGenerationOptions) => Promise<import("../index.js").OutboxResult>;
        flush: () => Promise<number>;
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
        cancel: (id: string) => Promise<boolean>;
        clear: () => Promise<void>;
        on: (event: "queued" | "sent" | "dropped" | "flushed", listener: (...args: any[]) => void) => () => import("events")<[never]>;
        ready: Promise<void>;
        stop: () => void;
    };
    /** connect a website or shop: incoming messages go to a URL, POST /send sends a message */
    createWebhook: (options: WebhookOptions) => {
        handle: (req: import("http").IncomingMessage, res: import("http").ServerResponse) => Promise<void>;
        listening: Promise<number> | undefined;
        stats: () => {
            forwarded: number;
            forwardFailed: number;
            received: number;
            rejected: number;
        };
        close: () => Promise<void>;
    };
    /** buttons in one call (any button shape); a numbered text menu goes out when buttons cannot be sent */
    sendButtons: (jid: string, content: EasyButtonsContent, options?: MiscMessageGenerationOptions) => Promise<import("../index.js").SendButtonsResult>;
    /** same as sendButtons, under the name many bots already use */
    sendInteractiveMessage: (jid: string, content: EasyButtonsContent, options?: MiscMessageGenerationOptions) => Promise<import("../index.js").SendButtonsResult>;
    /** send buttons and wait for the pick: a tap, the number from the text menu, or the label typed out */
    choose: (jid: string, content: EasyButtonsContent, options?: WaitForReplyOptions & {
        sendOptions?: MiscMessageGenerationOptions;
    }) => Promise<import("../index.js").ChooseResult | undefined>;
    /** id of the button or list row a user tapped */
    getButtonReplyId: (message: WAMessage | import("../index.js").proto.IMessage | null | undefined) => string | undefined;
    /** bot menu with the DexBaileys creator credit and View Channel entry */
    sendDexMenu: (jid: string, options?: DexMenuOptions, sendOptions?: MiscMessageGenerationOptions) => Promise<import("../index.js").SendButtonsResult>;
    /** owner card: bot owner first, then the library creator for help */
    sendDexOwner: (jid: string, options?: DexOwnerOptions, sendOptions?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    /** script card (.sc): bot link plus creator repo and store buttons */
    sendDexScript: (jid: string, options?: DexScriptOptions, sendOptions?: MiscMessageGenerationOptions) => Promise<import("../index.js").SendButtonsResult>;
    /** DexBaileys creator name, brand, number, repo, store and channel */
    getDexCreatorInfo: () => import("../index.js").DexCreatorInfo;
    /** creator remote on/off switches for the credit system (cached) */
    getDexRemoteConfig: (force?: boolean) => Promise<import("../index.js").DexRemoteConfig>;
    getUsername: () => Promise<import("./username.js").OwnUsername>;
    checkUsernameAvailability: (name: string) => Promise<import("./username.js").UsernameAvailability>;
    setUsername: (name: string) => Promise<import("./username.js").OwnUsername>;
    removeUsername: () => Promise<import("./username.js").OwnUsername>;
    setUsernameKey: (key: string) => Promise<import("./username.js").OwnUsername>;
    removeUsernameKey: () => Promise<import("./username.js").OwnUsername>;
    validateUsername: (name: unknown) => import("./username.js").UsernameValidation;
    normalizeUsername: (name: unknown) => string;
    /**
     * Send a sticker carrying your pack name and author. A photo, GIF or
     * short video Buffer is converted to a sticker first.
     */
    sendSticker: (jid: string, sticker: Buffer, options?: MiscMessageGenerationOptions & StickerExifOptions & {
        convert?: StickerWebpOptions;
    }) => Promise<WAMessage | undefined>;
    /** send a message that deletes itself for everyone after `seconds` */
    sendSelfDestruct: (jid: string, content: AnyMessageContent, seconds: number, options?: MiscMessageGenerationOptions) => Promise<{
        message: WAMessage | undefined;
        /** resolves true once the message was deleted */
        done: Promise<boolean>;
        /** keep the message after all */
        cancel: () => boolean;
    }>;
    /** the text appears piece by piece: one message that is edited until it is complete */
    sendTypewriter: (jid: string, text: string, options?: MiscMessageGenerationOptions & {
        steps?: number;
        delayMs?: number;
    }) => Promise<WAMessage | undefined>;
    /** send later: `when` is a Date or a delay in ms. Kept in memory only. */
    schedule: (jid: string, content: AnyMessageContent, when: Date | number, sendOptions?: MiscMessageGenerationOptions) => import("../index.js").ScheduledMessage;
    cancelScheduled: (id: string) => boolean;
    listScheduled: () => import("../index.js").ScheduledMessage[];
    /** photo or video with a larger, sharper preview; the file itself is sent as it is */
    sendHD: (jid: string, content: AnyMediaMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    /** a whole sticker pack in one message; the receiver adds it with one tap */
    sendStickerPack: (jid: string, pack: StickerPackOptions) => Promise<{
        message: WAMessage;
        stickerPackId: string;
        stickers: number;
    }>;
    /** post a status inside a group (text, photo, video, voice or sticker) */
    sendGroupStatus: (jid: string, content: AnyMessageContent, options?: {
        backgroundColor?: string;
        font?: number;
    }) => Promise<WAMessage>;
    /**
     * Post one status to one group, many groups or every group ('all') and get an honest result per group.
     * The media is uploaded once. Groups where WhatsApp does not allow it are skipped with the reason.
     */
    postGroupStatus: (target: string | string[] | "all", content: AnyMessageContent, options?: {
        backgroundColor?: string;
        font?: number;
        /** pause between groups, default 2000 ms */
        gapMs?: number;
        /** how long to wait for WhatsApp to refuse each one, default 4000 ms, 0 = do not wait */
        waitMs?: number;
        /** most groups in one call, default 50 */
        max?: number;
        /** skip the member / admin-only check */
        skipCheck?: boolean;
        onResult?: (result: GroupStatusResult) => void;
    }) => Promise<GroupStatusResult[]>;
    /** one plain sentence for a postGroupStatus result */
    describeGroupStatusResult: (result: GroupStatusResult) => string;
    /**
     * Post a 24-hour status on a channel this account owns or is an admin of:
     * text, photo, video, audio / voice note or sticker. Never throws for a refusal: read `ok`.
     */
    sendChannelStatus: (jid: string, content: AnyMessageContent, options?: {
        backgroundColor?: string;
        font?: number;
        /** wait for WhatsApp's answer, default 20000 ms */ waitMs?: number;
    }) => Promise<ChannelStatusResult>;
    /** send any audio (mp3, m4a, wav, a video's sound) as a real voice note with its waveform. Needs ffmpeg */
    sendVoiceNote: (jid: string, audio: Buffer, options?: MiscMessageGenerationOptions & VoiceNoteOptions) => Promise<WAMessage | undefined>;
    /** a sending guard: warm-up limit, new-chat cap, human gaps and an automatic pause on warning signs */
    createGuard: (options?: GuardOptions) => {
        send: <T = WAMessage | undefined>(jid: string, content: AnyMessageContent, sendOptions?: MiscMessageGenerationOptions) => Promise<T>;
        canSend: (jid: string) => Promise<boolean>;
        status: () => Promise<import("../index.js").GuardStatus>;
        markKnown: (...jids: string[]) => Promise<void>;
        pause: (ms?: number) => void;
        resume: () => void;
        idle: () => Promise<void>;
        stop: () => void;
    };
    /**
     * Automatically reject incoming calls (whitelist kabhi reject nahi hoga).
     * Returns { stop, stats, setEnabled, isEnabled }.
     */
    createAntiCall: (options?: AntiCallOptions) => import("../index.js").AntiCallHandle;
    /**
     * A full WhatsApp call link, ready to send:
     * https://call.whatsapp.com/video/<token> (or /voice/ for audio).
     * Link kholne wala apne phone se join karega; bot call me nahi ghusega.
     */
    createCallLinkUrl: (type?: "audio" | "video", event?: {
        startTime: number;
    }, timeoutMs?: number) => Promise<string>;
    /** what a `connection.update` close error means and what to do about it */
    classifyDisconnect: (error: unknown) => import("../index.js").DisconnectInfo;
    /** experimental: content hidden behind a tap-to-reveal blur */
    sendSpoiler: (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    /** find the account behind a WhatsApp @username */
    resolveUsername: (username: string, pin?: string) => Promise<UsernameResult | null>;
    /** the @username of each given account (null when it has none) */
    fetchUsernames: (...jids: string[]) => Promise<{
        jid: string;
        username: string | null;
    }[]>;
};
/** DexBaileys helpers on top of the regular socket */
export declare const makeDexSocket: (config: SocketConfig) => {
    /** one snapshot of the connection: state, uptime, last message, disconnect count */
    health: (quietMs?: number) => {
        scheduled: number;
        state: "connecting" | "open" | "close";
        connectedAt?: number;
        uptimeMs: number;
        lastMessageAt?: number;
        messagesReceived: number;
        disconnects: number;
        lastDisconnectAt?: number;
        lastDisconnectCode?: number;
        healthy: boolean;
    };
    /**
     * React to a message with one or more stickers / photos (the round
     * pictures WhatsApp shows around a message). Animated webp stays
     * animated; a photo, GIF or short video Buffer is converted first.
     */
    sendStickerReaction: (key: WAMessageKey, stickers: WAMediaUpload | WAMediaUpload[], options?: StickerReactionOptions) => Promise<string[]>;
    /** call `handler` when an emoji is put on a message (default: only by the linked account) */
    onReactionTap: (handler: (event: ReactionTapEvent) => unknown, options?: ReactionTapOptions) => {
        stop: () => void;
        idle: () => Promise<void>;
    };
    /**
     * Emoji shortcut: when the linked account (or whoever `allow` accepts)
     * puts an emoji on a message, that message gets the sticker reactions.
     */
    stickerReactOnTap: (stickers: WAMediaUpload | WAMediaUpload[], options?: StickerTapOptions) => {
        stop: () => void;
        idle: () => Promise<void>;
    };
    /** same person? works across phone number, bare digits and LID */
    isSameUser: (a: string | undefined | null, b: string | undefined | null) => Promise<boolean>;
    /** phone-number JID and LID of a user, as far as they are known locally */
    resolveUserJids: (jid: string) => Promise<{
        pn?: string;
        lid?: string;
    }>;
    /** send several photos / videos as one album */
    sendAlbum: (jid: string, items: AlbumItem[], options?: MiscMessageGenerationOptions & {
        delayMs?: number;
    }) => Promise<{
        album: WAMessage;
        items: WAMessage[];
    }>;
    /**
     * Download the view-once photo / video / voice note in `message`, or in
     * the message it replies to.
     */
    downloadViewOnce: <T extends "buffer" | "stream" = "buffer">(message: WAMessage, type?: T) => Promise<{
        type: ViewOnceMediaType;
        mimetype: string | undefined;
        caption: string | undefined;
        data: T extends "stream" ? Transform : Buffer;
    }>;
    /** group metadata cache, kept fresh from the socket's group events */
    groupCache: {
        get: (jid: string, force?: boolean) => Promise<GroupMetadata>;
        lookup: (jid: string) => GroupMetadata | undefined;
        set: (data: GroupMetadata) => void;
        delete: (jid: string) => boolean;
        clear: () => void;
        size: () => number;
        bind: (ev: {
            on: (event: any, listener: (arg: any) => void) => void;
            off: (event: any, listener: (arg: any) => void) => void;
        }) => () => void;
        setFetcher: (fetch: (jid: string) => Promise<GroupMetadata>) => void;
    };
    /** group metadata from the cache (asks WhatsApp only when it is missing or `fresh` is true) */
    getGroup: (jid: string, fresh?: boolean) => Promise<GroupMetadata>;
    /** JIDs of the group's admins */
    groupAdmins: (jid: string) => Promise<string[]>;
    /** is `user` an admin of the group? works with a number, a JID or a LID */
    isGroupAdmin: (jid: string, user: string) => Promise<boolean>;
    /** is the linked account itself an admin of the group? */
    isBotAdmin: (jid: string) => Promise<boolean>;
    /** mention everybody (or only the admins) in a group */
    tagAll: (jid: string, text?: string, options?: TagAllOptions) => Promise<WAMessage | undefined>;
    /** text, sender, quoted, reply(), react() and download() for a received message */
    serialize: (message: WAMessage) => {
        key: import("../index.js").proto.IMessageKey & {
            remoteJidAlt?: string;
            remoteJidUsername?: string;
            participantAlt?: string;
            participantUsername?: string;
            server_id?: string;
            addressingMode?: string;
            isViewOnce?: boolean;
            editActorJid?: string;
            editActorFromMe?: boolean;
            editActorPushName?: string;
        };
        id: string;
        chat: string;
        isGroup: boolean;
        fromMe: boolean;
        sender: string;
        pushName: string;
        type: string | undefined;
        text: string;
        mentions: string[];
        isMedia: boolean;
        message: import("../index.js").proto.IMessage | undefined;
        quoted: {
            key: WAMessageKey;
            id: string;
            sender: string;
            fromMe: boolean;
            type: string | undefined;
            text: string;
            isMedia: boolean;
            message: import("../index.js").proto.IMessage | undefined;
            raw: WAMessage;
            download: () => Promise<Buffer<ArrayBufferLike>>;
        } | undefined;
        raw: WAMessage;
        reply: (reply: string | AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<any>;
        send: (reply: string | AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<any>;
        react: (emoji: string) => Promise<any>;
        delete: () => Promise<any>;
        download: () => Promise<Buffer<ArrayBufferLike>>;
    };
    /** call `handler` with the original message when somebody deletes a message for everyone */
    onMessageDeleted: (handler: (event: DeletedMessageEvent) => unknown, options?: DeleteWatcherOptions) => {
        stop: () => void;
        size: () => number;
        idle: () => Promise<void>;
    };
    /** show "typing..." (or "recording...") for a moment, then send */
    sendWithTyping: (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions & TypingOptions) => Promise<WAMessage | undefined>;
    /** view, react to and collect incoming statuses */
    autoStatus: (options?: AutoStatusOptions) => {
        stop: () => void;
        idle: () => Promise<void>;
    };
    /** a queue that spaces out sendMessage calls, see createSendQueue */
    createSendQueue: (options?: SendQueueOptions) => {
        send: <T = WAMessage | undefined>(jid: string, content: AnyMessageContent, sendOptions?: MiscMessageGenerationOptions) => Promise<T>;
        readonly size: number;
        clear: () => void;
        idle: () => Promise<void>;
    };
    /** wait for the next message in a chat (typed text or a tapped button); undefined when the time is up */
    waitForReply: (jid: string, options?: WaitForReplyOptions) => Promise<import("../index.js").ReplyResult | undefined>;
    /** send a question, then wait for the answer; by default only an answer from `options.from` counts */
    ask: (jid: string, question: string | AnyMessageContent, options?: WaitForReplyOptions & {
        sendOptions?: MiscMessageGenerationOptions;
    }) => Promise<import("../index.js").ReplyResult | undefined>;
    /** messages sent while offline wait and go out when the connection is back */
    createOutbox: (options?: OutboxOptions) => {
        send: (jid: string, content: AnyMessageContent, sendOptions?: MiscMessageGenerationOptions) => Promise<import("../index.js").OutboxResult>;
        flush: () => Promise<number>;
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
        cancel: (id: string) => Promise<boolean>;
        clear: () => Promise<void>;
        on: (event: "queued" | "sent" | "dropped" | "flushed", listener: (...args: any[]) => void) => () => import("events")<[never]>;
        ready: Promise<void>;
        stop: () => void;
    };
    /** connect a website or shop: incoming messages go to a URL, POST /send sends a message */
    createWebhook: (options: WebhookOptions) => {
        handle: (req: import("http").IncomingMessage, res: import("http").ServerResponse) => Promise<void>;
        listening: Promise<number> | undefined;
        stats: () => {
            forwarded: number;
            forwardFailed: number;
            received: number;
            rejected: number;
        };
        close: () => Promise<void>;
    };
    /** buttons in one call (any button shape); a numbered text menu goes out when buttons cannot be sent */
    sendButtons: (jid: string, content: EasyButtonsContent, options?: MiscMessageGenerationOptions) => Promise<import("../index.js").SendButtonsResult>;
    /** same as sendButtons, under the name many bots already use */
    sendInteractiveMessage: (jid: string, content: EasyButtonsContent, options?: MiscMessageGenerationOptions) => Promise<import("../index.js").SendButtonsResult>;
    /** send buttons and wait for the pick: a tap, the number from the text menu, or the label typed out */
    choose: (jid: string, content: EasyButtonsContent, options?: WaitForReplyOptions & {
        sendOptions?: MiscMessageGenerationOptions;
    }) => Promise<import("../index.js").ChooseResult | undefined>;
    /** id of the button or list row a user tapped */
    getButtonReplyId: (message: WAMessage | import("../index.js").proto.IMessage | null | undefined) => string | undefined;
    /** bot menu with the DexBaileys creator credit and View Channel entry */
    sendDexMenu: (jid: string, options?: DexMenuOptions, sendOptions?: MiscMessageGenerationOptions) => Promise<import("../index.js").SendButtonsResult>;
    /** owner card: bot owner first, then the library creator for help */
    sendDexOwner: (jid: string, options?: DexOwnerOptions, sendOptions?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    /** script card (.sc): bot link plus creator repo and store buttons */
    sendDexScript: (jid: string, options?: DexScriptOptions, sendOptions?: MiscMessageGenerationOptions) => Promise<import("../index.js").SendButtonsResult>;
    /** DexBaileys creator name, brand, number, repo, store and channel */
    getDexCreatorInfo: () => import("../index.js").DexCreatorInfo;
    /** creator remote on/off switches for the credit system (cached) */
    getDexRemoteConfig: (force?: boolean) => Promise<import("../index.js").DexRemoteConfig>;
    getUsername: () => Promise<import("./username.js").OwnUsername>;
    checkUsernameAvailability: (name: string) => Promise<import("./username.js").UsernameAvailability>;
    setUsername: (name: string) => Promise<import("./username.js").OwnUsername>;
    removeUsername: () => Promise<import("./username.js").OwnUsername>;
    setUsernameKey: (key: string) => Promise<import("./username.js").OwnUsername>;
    removeUsernameKey: () => Promise<import("./username.js").OwnUsername>;
    validateUsername: (name: unknown) => import("./username.js").UsernameValidation;
    normalizeUsername: (name: unknown) => string;
    /**
     * Send a sticker carrying your pack name and author. A photo, GIF or
     * short video Buffer is converted to a sticker first.
     */
    sendSticker: (jid: string, sticker: Buffer, options?: MiscMessageGenerationOptions & StickerExifOptions & {
        convert?: StickerWebpOptions;
    }) => Promise<WAMessage | undefined>;
    /** send a message that deletes itself for everyone after `seconds` */
    sendSelfDestruct: (jid: string, content: AnyMessageContent, seconds: number, options?: MiscMessageGenerationOptions) => Promise<{
        message: WAMessage | undefined;
        /** resolves true once the message was deleted */
        done: Promise<boolean>;
        /** keep the message after all */
        cancel: () => boolean;
    }>;
    /** the text appears piece by piece: one message that is edited until it is complete */
    sendTypewriter: (jid: string, text: string, options?: MiscMessageGenerationOptions & {
        steps?: number;
        delayMs?: number;
    }) => Promise<WAMessage | undefined>;
    /** send later: `when` is a Date or a delay in ms. Kept in memory only. */
    schedule: (jid: string, content: AnyMessageContent, when: Date | number, sendOptions?: MiscMessageGenerationOptions) => import("../index.js").ScheduledMessage;
    cancelScheduled: (id: string) => boolean;
    listScheduled: () => import("../index.js").ScheduledMessage[];
    /** photo or video with a larger, sharper preview; the file itself is sent as it is */
    sendHD: (jid: string, content: AnyMediaMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    /** a whole sticker pack in one message; the receiver adds it with one tap */
    sendStickerPack: (jid: string, pack: StickerPackOptions) => Promise<{
        message: WAMessage;
        stickerPackId: string;
        stickers: number;
    }>;
    /** post a status inside a group (text, photo, video, voice or sticker) */
    sendGroupStatus: (jid: string, content: AnyMessageContent, options?: {
        backgroundColor?: string;
        font?: number;
    }) => Promise<WAMessage>;
    /**
     * Post one status to one group, many groups or every group ('all') and get an honest result per group.
     * The media is uploaded once. Groups where WhatsApp does not allow it are skipped with the reason.
     */
    postGroupStatus: (target: string | string[] | "all", content: AnyMessageContent, options?: {
        backgroundColor?: string;
        font?: number;
        /** pause between groups, default 2000 ms */
        gapMs?: number;
        /** how long to wait for WhatsApp to refuse each one, default 4000 ms, 0 = do not wait */
        waitMs?: number;
        /** most groups in one call, default 50 */
        max?: number;
        /** skip the member / admin-only check */
        skipCheck?: boolean;
        onResult?: (result: GroupStatusResult) => void;
    }) => Promise<GroupStatusResult[]>;
    /** one plain sentence for a postGroupStatus result */
    describeGroupStatusResult: (result: GroupStatusResult) => string;
    /**
     * Post a 24-hour status on a channel this account owns or is an admin of:
     * text, photo, video, audio / voice note or sticker. Never throws for a refusal: read `ok`.
     */
    sendChannelStatus: (jid: string, content: AnyMessageContent, options?: {
        backgroundColor?: string;
        font?: number;
        /** wait for WhatsApp's answer, default 20000 ms */ waitMs?: number;
    }) => Promise<ChannelStatusResult>;
    /** send any audio (mp3, m4a, wav, a video's sound) as a real voice note with its waveform. Needs ffmpeg */
    sendVoiceNote: (jid: string, audio: Buffer, options?: MiscMessageGenerationOptions & VoiceNoteOptions) => Promise<WAMessage | undefined>;
    /** a sending guard: warm-up limit, new-chat cap, human gaps and an automatic pause on warning signs */
    createGuard: (options?: GuardOptions) => {
        send: <T = WAMessage | undefined>(jid: string, content: AnyMessageContent, sendOptions?: MiscMessageGenerationOptions) => Promise<T>;
        canSend: (jid: string) => Promise<boolean>;
        status: () => Promise<import("../index.js").GuardStatus>;
        markKnown: (...jids: string[]) => Promise<void>;
        pause: (ms?: number) => void;
        resume: () => void;
        idle: () => Promise<void>;
        stop: () => void;
    };
    /**
     * Automatically reject incoming calls (whitelist kabhi reject nahi hoga).
     * Returns { stop, stats, setEnabled, isEnabled }.
     */
    createAntiCall: (options?: AntiCallOptions) => import("../index.js").AntiCallHandle;
    /**
     * A full WhatsApp call link, ready to send:
     * https://call.whatsapp.com/video/<token> (or /voice/ for audio).
     * Link kholne wala apne phone se join karega; bot call me nahi ghusega.
     */
    createCallLinkUrl: (type?: "audio" | "video", event?: {
        startTime: number;
    }, timeoutMs?: number) => Promise<string>;
    /** what a `connection.update` close error means and what to do about it */
    classifyDisconnect: (error: unknown) => import("../index.js").DisconnectInfo;
    /** experimental: content hidden behind a tap-to-reveal blur */
    sendSpoiler: (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    /** find the account behind a WhatsApp @username */
    resolveUsername: (username: string, pin?: string) => Promise<UsernameResult | null>;
    /** the @username of each given account (null when it has none) */
    fetchUsernames: (...jids: string[]) => Promise<{
        jid: string;
        username: string | null;
    }[]>;
    groupParticipantsUpdate: (jid: string, participants: string[], action: import("../index.js").ParticipantAction) => Promise<{
        status: string;
        jid: string | undefined;
        content: import("../index.js").BinaryNode;
    }[]>;
    groupRequestParticipantsUpdate: (jid: string, participants: string[], action: "reject" | "approve") => Promise<{
        status: string;
        jid: string | undefined;
    }[]>;
    groupLeave: (id: string) => Promise<void>;
    communityMetadata: (jid: string) => Promise<GroupMetadata>;
    communityCreate: (subject: string, body: string) => Promise<GroupMetadata | null>;
    communityCreateGroup: (subject: string, participants: string[], parentCommunityJid: string) => Promise<GroupMetadata | null>;
    communityLeave: (id: string) => Promise<void>;
    communityUpdateSubject: (jid: string, subject: string) => Promise<void>;
    communityLinkGroup: (groupJid: string, parentCommunityJid: string) => Promise<void>;
    communityUnlinkGroup: (groupJid: string, parentCommunityJid: string) => Promise<void>;
    communityFetchLinkedGroups: (jid: string) => Promise<{
        communityJid: string;
        isCommunity: boolean;
        linkedGroups: {
            id: string | undefined;
            subject: string;
            creation: number | undefined;
            owner: string | undefined;
            size: number | undefined;
        }[];
    }>;
    communityRequestParticipantsList: (jid: string) => Promise<{
        [key: string]: string;
    }[]>;
    communityRequestParticipantsUpdate: (jid: string, participants: string[], action: "approve" | "reject") => Promise<{
        status: string;
        jid: string | undefined;
    }[]>;
    communityParticipantsUpdate: (jid: string, participants: string[], action: import("../index.js").ParticipantAction) => Promise<{
        status: string;
        jid: string | undefined;
        content: import("../index.js").BinaryNode;
    }[]>;
    communityUpdateDescription: (jid: string, description?: string) => Promise<void>;
    communityInviteCode: (jid: string) => Promise<string | undefined>;
    communityRevokeInvite: (jid: string) => Promise<string | undefined>;
    communityAcceptInvite: (code: string) => Promise<string | undefined>;
    communityRevokeInviteV4: (communityJid: string, invitedJid: string) => Promise<boolean>;
    communityAcceptInviteV4: (key: string | WAMessageKey, inviteMessage: import("../index.js").proto.Message.IGroupInviteMessage) => Promise<any>;
    communityGetInviteInfo: (code: string) => Promise<GroupMetadata>;
    communityToggleEphemeral: (jid: string, ephemeralExpiration: number) => Promise<void>;
    communitySettingUpdate: (jid: string, setting: "announcement" | "not_announcement" | "locked" | "unlocked") => Promise<void>;
    communityMemberAddMode: (jid: string, mode: "admin_add" | "all_member_add") => Promise<void>;
    communityJoinApprovalMode: (jid: string, mode: "on" | "off") => Promise<void>;
    communityFetchAllParticipating: () => Promise<{
        [_: string]: GroupMetadata;
    }>;
    logger: import("../Utils/logger.js").ILogger;
    getOrderDetails: (orderId: string, tokenBase64: string) => Promise<import("../index.js").OrderDetails>;
    getCatalog: ({ jid, limit, cursor }: import("../index.js").GetCatalogOptions) => Promise<{
        products: import("../index.js").Product[];
        nextPageCursor: string | undefined;
    }>;
    getCollections: (jid?: string, limit?: number) => Promise<{
        collections: import("../index.js").CatalogCollection[];
    }>;
    productCreate: (create: import("../index.js").ProductCreate) => Promise<import("../index.js").Product>;
    productDelete: (productIds: string[]) => Promise<{
        deleted: number;
    }>;
    productUpdate: (productId: string, update: import("../index.js").ProductUpdate) => Promise<import("../index.js").Product>;
    updateBussinesProfile: (args: import("../Types/Bussines.js").UpdateBussinesProfileProps) => Promise<any>;
    updateCoverPhoto: (photo: WAMediaUpload) => Promise<number>;
    removeCoverPhoto: (id: string) => Promise<any>;
    sendMessageAck: (node: import("../index.js").BinaryNode, errorCode?: number) => Promise<void>;
    sendRetryRequest: (node: import("../index.js").BinaryNode, forceIncludeKeys?: boolean) => Promise<void>;
    rejectCall: (callId: string, callFrom: string) => Promise<void>;
    fetchMessageHistory: (count: number, oldestMsgKey: WAMessageKey, oldestMsgTimestamp: number | import("long").default) => Promise<string>;
    requestPlaceholderResend: (messageKey: WAMessageKey, msgData?: Partial<WAMessage>) => Promise<string | undefined>;
    messageRetryManager: import("../index.js").MessageRetryManager | null;
    readStatus: (statusKey: WAMessageKey, authorJid?: string) => Promise<void>;
    reactToStatus: (statusKey: WAMessageKey, emoji: string, authorJid?: string) => Promise<string>;
    sendStatus: (content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    userDevicesCache: import("../index.js").PossiblyExtendedCacheStore | import("@cacheable/node-cache").NodeCache<import("../index.js").JidWithDevice[]>;
    devicesMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    issuePrivacyTokens: (jids: string[], timestamp?: number) => Promise<any>;
    assertSessions: (jids: string[], force?: boolean) => Promise<boolean>;
    relayMessage: (jid: string, message: import("../index.js").proto.IMessage, { messageId: msgId, participant, additionalAttributes, additionalNodes, useUserDevicesCache, useCachedGroupMetadata, statusJidList }: import("../index.js").MessageRelayOptions) => Promise<string>;
    sendReceipt: (jid: string, participant: string | undefined, messageIds: string[], type: import("../index.js").MessageReceiptType) => Promise<void>;
    sendReceipts: (keys: WAMessageKey[], type: import("../index.js").MessageReceiptType) => Promise<void>;
    readMessages: (keys: WAMessageKey[]) => Promise<void>;
    refreshMediaConn: (forceGet?: boolean) => Promise<import("../index.js").MediaConnInfo>;
    getMediaHost: () => string;
    waUploadToServer: import("../index.js").WAMediaUploadFunction;
    fetchPrivacySettings: (force?: boolean) => Promise<{
        [_: string]: string;
    }>;
    sendPeerDataOperationMessage: (pdoMessage: import("../index.js").proto.Message.IPeerDataOperationRequestMessage) => Promise<string>;
    requestAppStateSyncKey: (keyIds: string[]) => Promise<string>;
    createParticipantNodes: (recipientJids: string[], message: import("../index.js").proto.IMessage, extraAttrs?: import("../index.js").BinaryNode["attrs"], dsmMessage?: import("../index.js").proto.IMessage) => Promise<{
        nodes: import("../index.js").BinaryNode[];
        shouldIncludeDeviceIdentity: boolean;
    }>;
    getUSyncDevices: (jids: string[], useCache: boolean, ignoreZeroDevices: boolean) => Promise<(import("../index.js").JidWithDevice & {
        jid: string;
    })[]>;
    updateMemberLabel: (jid: string, memberLabel: string) => Promise<string>;
    updateMediaMessage: (message: WAMessage) => Promise<WAMessage>;
    sendMessage: (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
    newsletterCreate: (name: string, description?: string) => Promise<import("../index.js").NewsletterMetadata>;
    newsletterUpdate: (jid: string, updates: import("../index.js").NewsletterUpdate) => Promise<unknown>;
    newsletterSubscribers: (jid: string) => Promise<{
        subscribers: number;
    }>;
    newsletterSubscribed: () => Promise<Record<string, any>[]>;
    newsletterMetadata: (type: "invite" | "jid", key: string) => Promise<import("../index.js").NewsletterMetadata | null>;
    newsletterJidFromInvite: (inviteOrUrl: string) => Promise<string>;
    newsletterFollow: (jid: string) => Promise<unknown>;
    newsletterUnfollow: (jid: string) => Promise<unknown>;
    newsletterMute: (jid: string) => Promise<unknown>;
    newsletterUnmute: (jid: string) => Promise<unknown>;
    newsletterUpdateName: (jid: string, name: string) => Promise<unknown>;
    newsletterUpdateDescription: (jid: string, description: string) => Promise<unknown>;
    newsletterUpdatePicture: (jid: string, content: WAMediaUpload) => Promise<unknown>;
    newsletterRemovePicture: (jid: string) => Promise<unknown>;
    newsletterVotePoll: (jid: string, serverId: string, optionHashes: Uint8Array[]) => Promise<{
        ok: boolean;
        serverId: string;
        optionCount: number;
    }>;
    newsletterReactMessage: (jid: string, serverId: string, reaction?: string) => Promise<void>;
    newsletterFetchMessages: (jid: string, count: number, since: number, after: number) => Promise<any>;
    subscribeNewsletterUpdates: (jid: string) => Promise<{
        duration: string;
    } | null>;
    newsletterAdminCount: (jid: string) => Promise<number>;
    newsletterChangeOwner: (jid: string, newOwnerJid: string) => Promise<void>;
    newsletterDemote: (jid: string, userJid: string) => Promise<void>;
    newsletterDelete: (jid: string) => Promise<void>;
    groupMetadata: (jid: string) => Promise<GroupMetadata>;
    groupCreate: (subject: string, participants: string[]) => Promise<GroupMetadata>;
    groupUpdateSubject: (jid: string, subject: string) => Promise<void>;
    groupRequestParticipantsList: (jid: string) => Promise<{
        [key: string]: string;
    }[]>;
    groupUpdateDescription: (jid: string, description?: string) => Promise<void>;
    groupInviteCode: (jid: string) => Promise<string | undefined>;
    groupRevokeInvite: (jid: string) => Promise<string | undefined>;
    groupAcceptInvite: (code: string) => Promise<string | undefined>;
    groupRevokeInviteV4: (groupJid: string, invitedJid: string) => Promise<boolean>;
    groupAcceptInviteV4: (key: string | WAMessageKey, inviteMessage: import("../index.js").proto.Message.IGroupInviteMessage) => Promise<any>;
    groupGetInviteInfo: (code: string) => Promise<GroupMetadata>;
    groupToggleEphemeral: (jid: string, ephemeralExpiration: number) => Promise<void>;
    groupSettingUpdate: (jid: string, setting: "announcement" | "not_announcement" | "locked" | "unlocked") => Promise<void>;
    groupMemberAddMode: (jid: string, mode: "admin_add" | "all_member_add") => Promise<void>;
    groupJoinApprovalMode: (jid: string, mode: "on" | "off") => Promise<void>;
    groupAllowAdminReports: (jid: string, allow: boolean) => Promise<void>;
    groupReportMessageToAdmins: (jid: string, message: string | WAMessageKey, options?: {
        participant?: string;
        reason?: string;
    }) => Promise<void>;
    groupFetchAdminReports: (jid: string) => Promise<import("../index.js").GroupAdminReport[]>;
    groupFetchAllParticipating: () => Promise<{
        [_: string]: GroupMetadata;
    }>;
    setMissingAppStateKeyHandler: (handler: ((keyIds: string[]) => void) | undefined) => void;
    serverProps: {
        privacyTokenOn1to1: boolean;
        profilePicPrivacyToken: boolean;
        lidTrustedTokenIssueToLid: boolean;
    };
    createCallLink: (type: "audio" | "video", event?: {
        startTime: number;
    }, timeoutMs?: number) => Promise<string | undefined>;
    getBotListV2: () => Promise<import("../index.js").BotListInfo[]>;
    messageMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    receiptMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    appStatePatchMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    notificationMutex: {
        mutex<T>(code: () => Promise<T> | T): Promise<T>;
    };
    upsertMessage: (msg: WAMessage, type: import("../index.js").MessageUpsertType) => Promise<void>;
    appPatch: (patchCreate: import("../index.js").WAPatchCreate) => Promise<void>;
    sendPresenceUpdate: (type: import("../index.js").WAPresence, toJid?: string) => Promise<void>;
    presenceSubscribe: (toJid: string) => Promise<void>;
    profilePictureUrl: (jid: string, type?: "preview" | "image", timeoutMs?: number) => Promise<string | undefined>;
    fetchBlocklist: () => Promise<(string | undefined)[]>;
    fetchStatus: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
    fetchDisappearingDuration: (...jids: string[]) => Promise<import("../index.js").USyncQueryResultList[] | undefined>;
    updateProfilePicture: (jid: string, content: WAMediaUpload, dimensions?: {
        width: number;
        height: number;
    }) => Promise<void>;
    removeProfilePicture: (jid: string) => Promise<void>;
    updateProfileStatus: (status: string) => Promise<void>;
    updateProfileName: (name: string) => Promise<void>;
    updateBlockStatus: (jid: string, action: "block" | "unblock") => Promise<void>;
    updateDisableLinkPreviewsPrivacy: (isPreviewsDisabled: boolean) => Promise<void>;
    updateCallPrivacy: (value: import("../index.js").WAPrivacyCallValue) => Promise<void>;
    updateMessagesPrivacy: (value: import("../index.js").WAPrivacyMessagesValue) => Promise<void>;
    updateLastSeenPrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
    updateOnlinePrivacy: (value: import("../index.js").WAPrivacyOnlineValue) => Promise<void>;
    updateProfilePicturePrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
    updateStatusPrivacy: (value: import("../index.js").WAPrivacyValue) => Promise<void>;
    updateReadReceiptsPrivacy: (value: import("../index.js").WAReadReceiptsValue) => Promise<void>;
    updateGroupsAddPrivacy: (value: import("../index.js").WAPrivacyGroupAddValue) => Promise<void>;
    updateDefaultDisappearingMode: (duration: number) => Promise<void>;
    getBusinessProfile: (jid: string) => Promise<import("../index.js").WABusinessProfile | void>;
    resyncAppState: (collections: readonly ("critical_unblock_low" | "regular_high" | "regular_low" | "critical_block" | "regular")[], isInitialSync: boolean) => Promise<void>;
    chatModify: (mod: import("../index.js").ChatModification, jid: string) => Promise<void>;
    cleanDirtyBits: (type: "account_sync" | "groups", fromTimestamp?: number | string) => Promise<void>;
    addOrEditContact: (jid: string, contact: import("../index.js").proto.SyncActionValue.IContactAction) => Promise<void>;
    removeContact: (jid: string) => Promise<void>;
    placeholderResendCache: import("../index.js").CacheStore;
    addLabel: (jid: string, labels: import("../Types/Label.js").LabelActionBody) => Promise<void>;
    addChatLabel: (jid: string, labelId: string) => Promise<void>;
    removeChatLabel: (jid: string, labelId: string) => Promise<void>;
    addMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
    removeMessageLabel: (jid: string, messageId: string, labelId: string) => Promise<void>;
    star: (jid: string, messages: {
        id: string;
        fromMe?: boolean;
    }[], star: boolean) => Promise<void>;
    addOrEditQuickReply: (quickReply: import("../Types/Bussines.js").QuickReplyAction) => Promise<void>;
    removeQuickReply: (timestamp: string) => Promise<void>;
    type: "md";
    ws: import("./Client/index.js").WebSocketClient;
    ev: import("../index.js").BaileysEventEmitter & {
        process(handler: (events: Partial<import("../index.js").BaileysEventMap>) => void | Promise<void>): () => void;
        buffer(): void;
        createBufferedFunction<A extends any[], T>(work: (...args: A) => Promise<T>): (...args: A) => Promise<T>;
        flush(): boolean;
        isBuffering(): boolean;
        destroy(): void;
    };
    authState: {
        creds: import("../index.js").AuthenticationCreds;
        keys: import("../index.js").SignalKeyStoreWithTransaction;
    };
    signalRepository: import("../index.js").SignalRepositoryWithLIDStore;
    user: import("../index.js").Contact | undefined;
    generateMessageTag: () => string;
    query: (node: import("../index.js").BinaryNode, timeoutMs?: number) => Promise<any>;
    waitForMessage: <T>(msgId: string, timeoutMs?: number | undefined) => Promise<T | undefined>;
    waitForSocketOpen: () => Promise<void>;
    sendRawMessage: (data: Uint8Array | Buffer) => Promise<void>;
    sendNode: (frame: import("../index.js").BinaryNode) => Promise<void>;
    logout: (msg?: string) => Promise<void>;
    end: (error: Error | undefined) => Promise<void>;
    registerSocketEndHandler: (handler: (error: Error | undefined) => void | Promise<void>) => void;
    onUnexpectedError: (err: Error | Boom, msg: string) => void;
    uploadPreKeys: (count?: number) => Promise<void>;
    uploadPreKeysToServerIfRequired: () => Promise<void>;
    digestKeyBundle: () => Promise<void>;
    rotateSignedPreKey: () => Promise<void>;
    requestPairingCode: (phoneNumber: string, customPairingCode?: string) => Promise<string>;
    updateServerTimeOffset: ({ attrs }: import("../index.js").BinaryNode) => void;
    sendUnifiedSession: () => Promise<void>;
    wamBuffer: import("../index.js").BinaryInfo;
    waitForConnectionUpdate: (check: (u: Partial<import("../index.js").ConnectionState>) => Promise<boolean | undefined>, timeoutMs?: number) => Promise<void>;
    sendWAMBuffer: (wamBuffer: Buffer) => Promise<any>;
    executeUSyncQuery: (usyncQuery: USyncQuery) => Promise<import("../index.js").USyncQueryResult | undefined>;
    onWhatsApp: (...phoneNumber: string[]) => Promise<{
        jid: string;
        exists: boolean;
    }[] | undefined>;
    getLIDForPN: (pn: string) => Promise<string | null>;
    getPNForLID: (lid: string) => Promise<string | null>;
    fetchAccountReachoutTimelock: () => Promise<import("../index.js").ReachoutTimelockState>;
    fetchNewChatMessageCap: () => Promise<import("../index.js").NewChatMessageCapInfo>;
};
export {};
