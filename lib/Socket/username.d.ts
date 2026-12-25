import type { AuthenticationCreds } from '../Types/index.js';
import type { BinaryNode } from '../WABinary/index.js';
/**
 * w:mex persisted query ids for username self-management.
 *
 * doc_ids unverified, real account par test baki: ye ids ek Android
 * reverse-engineering report se aaye hain. WhatsApp Web ke ids alag ho sakte
 * hain aur har release me badal bhi sakte hain. Galat id par server error
 * dega (chup-chaap kuch nahi bigdega); sahi ids milte hi sirf ye constants
 * badalne hain. Variables ka shape (`{ input: { ... } }`) bhi unverified hai.
 */
export declare const USERNAME_QUERY_IDS: {
    readonly check: "26124072630599518";
    readonly get: "32618050064506055";
    readonly set: "27108705368767936";
    readonly pinSet: "25529696019976770";
};
/** apne account ka username, jaisa server ne bataya (na ho to sab null) */
export type OwnUsername = {
    username: string | null;
    /** server ki state string, jab bheji gayi ho (maslan 'ACTIVE') */
    state: string | null;
    /** username key / pin, jab set ho */
    key: string | null;
};
export type UsernameAvailability = {
    username: string;
    available: boolean;
    /** server ke diye hue dusre naam, jab ye wala na mile */
    suggestions: string[];
};
export type UsernameValidation = {
    valid: boolean;
    /** saaf kiya hua naam (trim, '@' hata kar, chhote akshar) */
    username: string;
    /** valid na ho to wajah */
    reason?: string;
};
/** naam saaf karo: aage-peeche ki jagah aur '@' hatao, chhote akshar karo */
export declare const normalizeUsername: (name: unknown) => string;
/**
 * Local check, server ko kuch nahi jata.
 * Rules: 3-35 akshar, sirf letters, digits, '_' aur '.'.
 */
export declare const validateUsername: (name: unknown) => UsernameValidation;
/** key saaf karo: trim + bade akshar */
export declare const normalizeUsernameKey: (key: unknown) => string;
/**
 * Local check: key ya to 4 digits ki hoti hai ya 6 bade letters/digits ki.
 * Sahi ho to saaf ki hui key, warna Boom 400 (wajah data.error me).
 */
export declare const validateUsernameKey: (key: unknown) => string;
export declare const parseOwnUsername: (data: unknown) => OwnUsername;
export declare const parseUsernameAvailability: (username: string, data: unknown) => UsernameAvailability;
type UsernameDeps = {
    query: (node: BinaryNode) => Promise<BinaryNode>;
    generateMessageTag: () => string;
    authState?: {
        creds: AuthenticationCreds;
    };
    ev?: {
        emit: (event: 'creds.update', update: Partial<AuthenticationCreds>) => unknown;
    };
};
/**
 * Apne username ke helper, socket se bandhe hue.
 *
 * Har function w:mex persisted query bhejta hai; server mana kare to uska
 * error saaf Boom bankar throw hota hai. doc_ids aur variables ka shape
 * unverified hai (upar USERNAME_QUERY_IDS dekho) — asli account par test
 * baki hai, aur username feature har account par khula ho ye bhi pakka nahi.
 */
export declare const makeUsernameHelpers: (sock: UsernameDeps) => {
    /** apna username, state aur key; username na ho to sab null */
    getUsername: () => Promise<OwnUsername>;
    /** naam khaali hai ya nahi, aur na ho to server ke sujhaye naam */
    checkUsernameAvailability: (name: string) => Promise<UsernameAvailability>;
    /** apna username set karo (galat naam par Boom 400, server mana kare to uska error) */
    setUsername: (name: string) => Promise<OwnUsername>;
    /** apna username hatao */
    removeUsername: () => Promise<OwnUsername>;
    /** username key (pin) set karo: 4 digits ya 6 bade letters/digits */
    setUsernameKey: (key: string) => Promise<OwnUsername>;
    /** username key (pin) hatao */
    removeUsernameKey: () => Promise<OwnUsername>;
    /** local check, server ko kuch nahi jata */
    validateUsername: (name: unknown) => UsernameValidation;
    normalizeUsername: (name: unknown) => string;
};
export {};
