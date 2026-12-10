import type { GroupMetadata } from '../Types/index.js';
/** why a group status did not go out */
export type GroupStatusBlock = 'not-member' | 'admin-only' | 'community-parent' | 'refused' | 'send-failed';
export type GroupStatusResult = {
    jid: string;
    /** group name when it was known */
    subject?: string;
    ok: boolean;
    /** id of the sent status message */
    id?: string;
    reason?: GroupStatusBlock;
    /** WhatsApp's error code when it refused the message */
    code?: string;
    error?: string;
};
export type SendResult = {
    refused: false;
} | {
    refused: true;
    code: string;
};
type UpdateEmitter = {
    on: (event: any, listener: (arg: any) => void) => unknown;
    off: (event: any, listener: (arg: any) => void) => unknown;
};
/**
 * After a send, wait a short time for WhatsApp to refuse the message.
 * WhatsApp answers a refused message with an error code; a message that is accepted gets no such answer,
 * so "not refused inside the wait" is the best a client can know.
 */
export declare const waitForSendResult: (ev: UpdateEmitter, messageId: string, timeoutMs?: number) => Promise<SendResult>;
/**
 * Check from the group's own data whether a status can be posted there.
 * `isMe` says whether a participant is the logged-in account.
 */
export declare const groupStatusBlock: (metadata: Pick<GroupMetadata, "participants" | "announce" | "isCommunity" | "isCommunityAnnounce">, isMe: (participant: GroupMetadata["participants"][number]) => boolean | Promise<boolean>) => Promise<GroupStatusBlock | undefined>;
/** one plain sentence for a result, ready to show to the bot owner */
export declare const describeGroupStatusResult: (result: GroupStatusResult) => string;
/** StatusAttribution type for a status that belongs to a channel */
export declare const NEWSLETTER_STATUS_ATTRIBUTION = 9;
export type ChannelStatusKind = 'text' | 'image' | 'video' | 'gif' | 'audio' | 'ptt' | 'sticker';
export type ChannelStatusResult = {
    jid: string;
    ok: boolean;
    id: string;
    kind: ChannelStatusKind;
    /** id WhatsApp gave the status, when it sent one */
    serverId?: string;
    /** WhatsApp's error code when it refused */
    code?: string;
    /** true when WhatsApp did not answer in time: the status may or may not be up */
    timedOut?: boolean;
    error?: string;
};
/**
 * Mark ready message content as a channel status and say what kind it is.
 * Only text, photo, video, audio / voice note and sticker can be a channel status.
 */
export declare const buildChannelStatusMessage: (inner: Record<string, any>) => {
    message: Record<string, any>;
    kind: ChannelStatusKind;
};
/** The stanza WhatsApp expects for a channel status */
export declare const buildChannelStatusNode: (jid: string, id: string, kind: ChannelStatusKind, bytes: Uint8Array) => {
    tag: string;
    attrs: {
        to: string;
        id: string;
        type: string;
    };
    content: {
        tag: string;
        attrs: Record<string, string>;
        content: Uint8Array<ArrayBufferLike>;
    }[];
};
/** Read WhatsApp's answer to a channel status */
export declare const readChannelStatusAck: (ack: {
    tag?: string;
    attrs?: Record<string, string>;
} | undefined) => Pick<ChannelStatusResult, "ok" | "serverId" | "code" | "error">;
export {};
//# sourceMappingURL=dex-status.d.ts.map