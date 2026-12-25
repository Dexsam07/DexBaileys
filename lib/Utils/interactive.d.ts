import { proto } from '../../WAProto/index.js';
import type { LimitedTimeOffer, MessageContentGenerationOptions, NativeFlowButton, WAMessageContent } from '../Types/index.js';
type MediaPreparer = (media: any, options: MessageContentGenerationOptions) => Promise<WAMessageContent>;
/** True when the content asks for buttons, a list, native flow buttons, a carousel or an offer card */
export declare const hasInteractiveContent: (message: unknown) => boolean;
/**
 * Check a limited-time offer and return it cleaned up. Throws Boom 400 when
 * the card text is empty or neither a copy code nor a link is given.
 * When both are given, `copyCode` wins and `url` is dropped.
 */
export declare const validateLimitedTimeOffer: (offer: LimitedTimeOffer) => {
    text: string;
    copyCode?: string;
    url?: string;
    expirationTime?: number;
};
/**
 * The `messageParamsJson` for a native flow message: `{}` normally, or the
 * limited-time offer card when an offer is given.
 *
 * Wire JSON unverified, phone test baki: the `limited_time_offer` key and the
 * `text` / `copy_code` / `url` / `expiration_time` (Unix seconds) field names
 * are the most plausible shape from research, not yet proven on a real phone.
 * A wrong shape fails silently (the card just does not show), so verify with
 * one real message before relying on it.
 */
export declare const buildMessageParamsJson: (offer?: LimitedTimeOffer) => string;
/**
 * Convert the friendly button shapes into WhatsApp native flow buttons.
 * With `limitedTimeOffer`, the offer card rides in `messageParamsJson`
 * (see buildMessageParamsJson; wire JSON unverified, phone test baki).
 * The same card goes to every device: WhatsApp Web may not render it.
 */
export declare const prepareNativeFlowButtons: (buttons?: NativeFlowButton[], limitedTimeOffer?: LimitedTimeOffer) => proto.Message.InteractiveMessage.INativeFlowMessage;
/**
 * Build the WhatsApp message for buttons / list / native flow / carousel content.
 * `prepareMedia` is injected so this file does not import the media pipeline directly.
 */
export declare const generateInteractiveContent: (message: any, options: MessageContentGenerationOptions, prepareMedia: MediaPreparer) => Promise<WAMessageContent>;
/** Interactive messages are only rendered by WhatsApp when the stanza carries a `biz` node */
export declare const shouldIncludeBizBinaryNode: (message: proto.IMessage | null | undefined) => boolean;
export {};
