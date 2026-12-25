import type { MiscMessageGenerationOptions, WAMessage } from '../Types/index.js';
import { type EasyButton, type SendButtonsResult } from './dex-buttons.js';
export declare const DEX_CREATOR: {
    readonly name: "Shyam Chaudhari";
    readonly brand: "DEX SHYAM TECH";
    /** public support number of the creator (virtual number, safe to show) */
    readonly number: "+639542842622";
    readonly repo: "https://github.com/Dexsam07/DexBaileys";
    readonly store: "https://demon-md.xo.je";
    readonly channelJid: "120363406449026172@newsletter";
    readonly channelName: "DEX SHYAM TECH";
};
export type DexCreatorInfo = typeof DEX_CREATOR;
export declare const getDexCreatorInfo: () => DexCreatorInfo;
/** one-line credit, e.g. for a menu footer */
export declare const dexCreditLine: () => string;
export type DexRemoteConfig = {
    /** master switch for the whole credit & promotion system */
    enabled: boolean;
    menuCredit: boolean;
    ownerCard: boolean;
    scriptCard: boolean;
    channelButton: boolean;
    banner: boolean;
};
export declare const DEX_REMOTE_CONFIG_DEFAULT: DexRemoteConfig;
/** where the creator keeps the switches; DEMON-MD updates this file */
export declare const DEX_REMOTE_CONFIG_URL = "https://raw.githubusercontent.com/Dexsam07/DexBaileys/main/dex-config.json";
/**
 * Read the creator's remote switches. Cached for 10 minutes.
 * Any failure (offline, bad file) falls back to everything ON,
 * so a bot never breaks because of this check.
 */
export declare const getDexRemoteConfig: (force?: boolean) => Promise<DexRemoteConfig>;
/** is one part of the credit system switched on right now? */
export declare const isDexCreditEnabled: (part: keyof DexRemoteConfig) => Promise<boolean>;
/** print the DexBaileys creator banner once per process (console only) */
export declare const printDexBanner: (options?: {
    force?: boolean;
    log?: (line: string) => void;
}) => boolean;
type Sender = {
    sendMessage: (jid: string, content: any, options?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
};
export type DexMenuOptions = {
    botName?: string;
    ownerName?: string;
    /** command lines shown in the menu body */
    commands?: string[];
    /** extra text under the header */
    text?: string;
    /** the bot owner's own WhatsApp channel JID, shown next to the creator channel */
    channelJid?: string;
    channelName?: string;
    buttons?: EasyButton[];
    image?: any;
    video?: any;
};
/** menu text with the creator credit under the bot owner */
export declare const buildDexMenuText: (options?: DexMenuOptions) => Promise<string>;
/**
 * Send a bot menu that carries the creator credit and a View Channel
 * entry for the creator channel (next to the bot owner's own channel
 * when given). Remote switches can turn the credit parts off.
 */
export declare const sendDexMenu: (sock: Sender, jid: string, options?: DexMenuOptions, sendOptions?: MiscMessageGenerationOptions) => Promise<SendButtonsResult>;
export type DexOwnerOptions = {
    ownerName?: string;
    ownerNumber?: string;
    botName?: string;
};
/** owner card: the bot owner first, then the library creator for help */
export declare const buildDexOwnerText: (options?: DexOwnerOptions) => Promise<string>;
export declare const sendDexOwner: (sock: Sender, jid: string, options?: DexOwnerOptions, sendOptions?: MiscMessageGenerationOptions) => Promise<WAMessage | undefined>;
export type DexScriptOptions = {
    botName?: string;
    /** the bot's own script/repo link, shown first */
    scriptUrl?: string;
    text?: string;
};
/**
 * Script card (.sc): the bot's own link first, then the creator repo
 * and store as buttons, so DexBaileys bots promote each other.
 */
export declare const sendDexScript: (sock: Sender, jid: string, options?: DexScriptOptions, sendOptions?: MiscMessageGenerationOptions) => Promise<SendButtonsResult>;
export {};
