import type { proto } from '../../WAProto/index.js';
import type { AnyMessageContent, LimitedTimeOffer, MiscMessageGenerationOptions, NativeFlowButton, WAMessage } from '../Types/index.js';
import { type ReplyResult, type WaitForReplyOptions } from './dex-smart.js';
/** a button in any of the common shapes: a plain string, `{ id, text }`, `{ url }`, `{ copy }`, `{ call }`, `{ sections }` or a raw `{ name, buttonParamsJson }` */
export type EasyButton = string | NativeFlowButton | {
    buttonText?: string;
    [key: string]: any;
};
export type EasyButtonsContent = {
    text?: string;
    caption?: string;
    title?: string;
    subtitle?: string;
    footer?: string;
    image?: any;
    video?: any;
    document?: any;
    mimetype?: string;
    fileName?: string;
    mentions?: string[];
    contextInfo?: proto.IContextInfo;
    /** the buttons; `interactiveButtons` and `nativeFlow` are accepted as other names for the same list */
    buttons?: EasyButton[] | EasyButton;
    interactiveButtons?: EasyButton[] | EasyButton;
    nativeFlow?: EasyButton[] | EasyButton;
    /**
     * limited-time offer card (promo code / link with countdown) shown with the buttons.
     * Works with no buttons too. The same card goes to every device; WhatsApp Web
     * may not render it, so the text fallback writes the code/link out.
     */
    limitedTimeOffer?: LimitedTimeOffer;
    /** what to do when the button message cannot be sent. Default 'text': a numbered text menu */
    fallback?: 'text' | 'none';
};
type Sender = {
    sendMessage: (jid: string, content: AnyMessageContent, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
};
/** turn one button of any accepted shape into a DexBaileys nativeFlow button; undefined when it is not usable */
export declare const toNativeFlowButton: (button: EasyButton) => NativeFlowButton | undefined;
/** normalize a list of buttons, dropping the unusable ones */
export declare const toNativeFlowButtons: (buttons: EasyButton[] | EasyButton | undefined) => NativeFlowButton[];
/** the label a button shows */
export declare const buttonLabel: (button: EasyButton) => string;
export type ButtonChoice = {
    /** 1-based number in the text menu */
    number: number;
    label: string;
    /** what the bot receives when it is picked (button id / row id); undefined for link, copy and call buttons */
    id?: string;
    kind: 'reply' | 'row' | 'url' | 'copy' | 'call' | 'other';
    /** link, code or phone number of an action button */
    value?: string;
};
/** every pickable thing in a button list, in order: reply buttons, list rows and action buttons (the offer card, when given, comes last) */
export declare const listButtonChoices: (buttons: EasyButton[] | EasyButton | undefined, limitedTimeOffer?: LimitedTimeOffer) => ButtonChoice[];
/** the numbered text menu used when buttons cannot be shown; links, codes and numbers are written out so nothing is lost */
export declare const buttonsFallbackText: (content: EasyButtonsContent, buttons?: EasyButton[] | EasyButton | undefined) => string;
/** build the message content `sendMessage` takes for a button message (an invalid offer throws Boom 400) */
export declare const buildButtonsContent: (content: EasyButtonsContent) => AnyMessageContent;
export type SendButtonsResult = {
    message: WAMessage | undefined;
    /** 'buttons' when the button message went out, 'text' when the numbered menu was sent instead, 'plain' when there were no buttons */
    sentAs: 'buttons' | 'text' | 'plain';
    choices: ButtonChoice[];
    /** why the buttons could not be sent, when sentAs is 'text' */
    error?: unknown;
};
/**
 * Send a message with buttons in one call. Any button shape works.
 * When the button message cannot be sent, a numbered text menu goes out instead (unless `fallback: 'none'`).
 */
export declare const sendButtons: (sock: Sender, jid: string, content: EasyButtonsContent, options?: MiscMessageGenerationOptions) => Promise<SendButtonsResult>;
/** the id of the button or list row a user tapped; undefined when the message is not a button reply */
export declare const getButtonReplyId: (message: WAMessage | proto.IMessage | null | undefined) => string | undefined;
/** match what a user sent (a tap, a number from the text menu, or the label typed out) to one of the choices */
export declare const resolveButtonChoice: (choices: ButtonChoice[], message: WAMessage | undefined, text: string) => ButtonChoice | undefined;
export type ChooseResult = ButtonChoice & {
    reply: ReplyResult;
    sentAs: SendButtonsResult['sentAs'];
};
type Listener = {
    on: (event: any, listener: (arg: any) => void) => any;
    off: (event: any, listener: (arg: any) => void) => any;
};
/**
 * Send buttons and wait for the pick. Works whether the user taps a button,
 * sends the number from the text menu, or types the label. undefined when the time is up.
 */
export declare const chooseWithButtons: (sock: Sender & {
    ev: Listener;
}, jid: string, content: EasyButtonsContent, options?: WaitForReplyOptions & {
    sendOptions?: MiscMessageGenerationOptions;
}) => Promise<ChooseResult | undefined>;
export {};
