import type { proto } from '../../WAProto/index.js';
import type { WAMediaUpload } from './Message.js';
/** One row inside a list / single_select section */
export type InteractiveListRow = {
    title: string;
    id?: string;
    rowId?: string;
    description?: string;
    header?: string;
};
export type InteractiveListSection = {
    title?: string;
    rows: InteractiveListRow[];
};
/**
 * A button for `nativeFlow` messages and carousel cards.
 * The shape decides the button kind:
 *  - `{ text, id }`        quick reply
 *  - `{ text, url }`       open link
 *  - `{ text, copy }`      copy code
 *  - `{ text, call }`      call a phone number
 *  - `{ text, sections }`  single-select list
 *  - `{ name, buttonParamsJson }` raw native flow button (advanced)
 */
export type NativeFlowButton = {
    text?: string;
    id: string;
    icon?: string;
} | {
    text?: string;
    url: string;
    useWebview?: boolean;
    icon?: string;
} | {
    text?: string;
    copy: string;
    icon?: string;
} | {
    text?: string;
    call: string;
    icon?: string;
} | {
    text?: string;
    sections: InteractiveListSection[];
    icon?: string;
} | {
    name: string;
    buttonParamsJson: string;
};
/**
 * A limited-time offer card shown with a native flow message: a promo code
 * (tap to copy) or a link, with an optional countdown.
 * When both `copyCode` and `url` are given, `copyCode` wins.
 *
 * Limit: the card is sent to every device as-is. WhatsApp Web may not render
 * the offer card, so also write the code/link in the message text when Web
 * users matter.
 */
export type LimitedTimeOffer = {
    /** text shown on the offer card */
    text: string;
    /** promo code the tap copies */
    copyCode?: string;
    /** link the tap opens (ignored when `copyCode` is given) */
    url?: string;
    /** when the offer ends: a Date or a Unix timestamp in milliseconds */
    expirationTime?: Date | number;
};
/** A classic reply button, or a single-select list when `sections` is given */
export type SimpleButton = {
    id: string;
    text: string;
} | {
    text: string;
    sections: InteractiveListSection[];
} | {
    name: string;
    paramsJson: string;
};
/** Optional media shown above the text. Give only one. */
export type InteractiveHeaderMedia = {
    image?: WAMediaUpload;
    video?: WAMediaUpload;
    document?: WAMediaUpload;
    mimetype?: string;
    fileName?: string;
    /** body text when a media header is used */
    caption?: string;
};
type InteractiveCommon = {
    /** body text (use `caption` instead when sending media) */
    text?: string;
    footer?: string;
    mentions?: string[];
    mentionAll?: boolean;
    contextInfo?: proto.IContextInfo;
};
/** Classic reply buttons (max 3 is what WhatsApp renders) */
export type ButtonsMessageContent = InteractiveCommon & InteractiveHeaderMedia & {
    buttons: SimpleButton[];
};
/** Classic list message */
export type ListMessageContent = InteractiveCommon & {
    sections: InteractiveListSection[];
    /** label of the button that opens the list */
    buttonText: string;
    title?: string;
};
/** Modern interactive message: quick reply, URL, copy, call, list */
export type NativeFlowMessageContent = InteractiveCommon & InteractiveHeaderMedia & {
    nativeFlow: NativeFlowButton[];
    /** limited-time offer card (promo code / link with countdown) */
    limitedTimeOffer?: LimitedTimeOffer;
    title?: string;
    subtitle?: string;
};
export type CarouselCard = {
    image?: WAMediaUpload;
    video?: WAMediaUpload;
    title?: string;
    subtitle?: string;
    /** card body text */
    caption?: string;
    footer?: string;
    nativeFlow?: NativeFlowButton[];
    /** limited-time offer card on this card */
    limitedTimeOffer?: LimitedTimeOffer;
};
/** Swipeable cards; every card needs an image or a video */
export type CarouselMessageContent = InteractiveCommon & {
    cards: CarouselCard[];
};
export type InteractiveMessageContent = ButtonsMessageContent | ListMessageContent | NativeFlowMessageContent | CarouselMessageContent;
export {};
