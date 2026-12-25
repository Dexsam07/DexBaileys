/*! DexBaileys v1.15.1 — DEX SHYAM TECH | Shyam Chaudhari | Official library: https://github.com/Dexsam07/DexBaileys */
import { Boom } from '@hapi/boom';
import { executeWMexQuery } from './mex.js';
/* ------------------------------------------------------------------ */
/* DexBaileys v1.12 - username manage (apna username)                  */
/* Lookup (resolveUsername / fetchUsernames) pehle se dex.ts me hai;   */
/* ye file apne account ka username get/set/remove/check aur uski     */
/* key (pin) sambhalti hai.                                            */
/* ------------------------------------------------------------------ */
/**
 * w:mex persisted query ids for username self-management.
 *
 * doc_ids unverified, real account par test baki: ye ids ek Android
 * reverse-engineering report se aaye hain. WhatsApp Web ke ids alag ho sakte
 * hain aur har release me badal bhi sakte hain. Galat id par server error
 * dega (chup-chaap kuch nahi bigdega); sahi ids milte hi sirf ye constants
 * badalne hain. Variables ka shape (`{ input: { ... } }`) bhi unverified hai.
 */
export const USERNAME_QUERY_IDS = {
    check: '26124072630599518',
    get: '32618050064506055',
    set: '27108705368767936',
    pinSet: '25529696019976770'
};
/** naam saaf karo: aage-peeche ki jagah aur '@' hatao, chhote akshar karo */
export const normalizeUsername = (name) => String(name ?? '')
    .trim()
    .replace(/^@/, '')
    .toLowerCase();
/**
 * Local check, server ko kuch nahi jata.
 * Rules: 3-35 akshar, sirf letters, digits, '_' aur '.'.
 */
export const validateUsername = (name) => {
    const username = normalizeUsername(name);
    if (!username) {
        return { valid: false, username, reason: 'username khaali hai' };
    }
    if (username.length < 3) {
        return { valid: false, username, reason: 'username kam se kam 3 akshar ka hona chahiye' };
    }
    if (username.length > 35) {
        return { valid: false, username, reason: 'username zyada se zyada 35 akshar ka ho sakta hai' };
    }
    if (!/^[a-z0-9._]+$/.test(username)) {
        return { valid: false, username, reason: "username me sirf letters, digits, '_' aur '.' chal sakte hain" };
    }
    return { valid: true, username };
};
const assertValidUsername = (name) => {
    const result = validateUsername(name);
    if (!result.valid) {
        throw new Boom(`invalid username: ${result.reason}`, {
            statusCode: 400,
            data: { error: result.reason, username: result.username }
        });
    }
    return result.username;
};
/** key saaf karo: trim + bade akshar */
export const normalizeUsernameKey = (key) => String(key ?? '')
    .trim()
    .toUpperCase();
/**
 * Local check: key ya to 4 digits ki hoti hai ya 6 bade letters/digits ki.
 * Sahi ho to saaf ki hui key, warna Boom 400 (wajah data.error me).
 */
export const validateUsernameKey = (key) => {
    const clean = normalizeUsernameKey(key);
    if (!/^\d{4}$/.test(clean) && !/^[A-Z0-9]{6}$/.test(clean)) {
        const reason = 'username key 4 digits ya 6 bade letters/digits ki honi chahiye';
        throw new Boom(`invalid username key: ${reason}`, { statusCode: 400, data: { error: reason } });
    }
    return clean;
};
/* Server ke jawab ka exact shape unverified hai, isliye parser naram hai:
   nested object me kahin bhi mile hue jaane-pehchane field utha leta hai. */
const findField = (value, keys, depth = 0) => {
    if (!value || typeof value !== 'object' || depth > 6) {
        return undefined;
    }
    const obj = value;
    for (const key of keys) {
        if (obj[key] !== undefined && obj[key] !== null) {
            return obj[key];
        }
    }
    for (const item of Object.values(obj)) {
        const found = findField(item, keys, depth + 1);
        if (found !== undefined) {
            return found;
        }
    }
    return undefined;
};
const asString = (value) => typeof value === 'string' && value ? value : typeof value === 'number' ? String(value) : null;
export const parseOwnUsername = (data) => ({
    username: asString(findField(data, ['username'])),
    state: asString(findField(data, ['state', 'username_state', 'status'])),
    key: asString(findField(data, ['key', 'pin', 'username_key', 'username_pin']))
});
export const parseUsernameAvailability = (username, data) => {
    const rawAvailable = findField(data, ['available', 'is_available', 'isAvailable']);
    const state = asString(findField(data, ['state', 'username_state', 'status']));
    const available = typeof rawAvailable === 'boolean'
        ? rawAvailable
        : typeof rawAvailable === 'string'
            ? rawAvailable.toLowerCase() === 'true'
            : state
                ? state.toUpperCase() === 'AVAILABLE'
                : undefined;
    if (available === undefined) {
        throw new Boom('username check ka jawab samajh nahi aaya', { statusCode: 502, data: { username } });
    }
    const rawSuggestions = findField(data, ['suggestions', 'suggested_usernames', 'alternatives']);
    const suggestions = Array.isArray(rawSuggestions)
        ? rawSuggestions
            .map(item => (typeof item === 'string' ? item : asString(findField(item, ['username']))))
            .filter((item) => !!item)
        : [];
    return { username, available, suggestions };
};
/**
 * Apne username ke helper, socket se bandhe hue.
 *
 * Har function w:mex persisted query bhejta hai; server mana kare to uska
 * error saaf Boom bankar throw hota hai. doc_ids aur variables ka shape
 * unverified hai (upar USERNAME_QUERY_IDS dekho) — asli account par test
 * baki hai, aur username feature har account par khula ho ye bhi pakka nahi.
 */
export const makeUsernameHelpers = (sock) => {
    const mex = (variables, queryId) => executeWMexQuery(variables, queryId, '', sock.query, sock.generateMessageTag);
    const remember = (username) => {
        const me = sock.authState?.creds?.me;
        if (!me) {
            return;
        }
        me.username = username ?? undefined;
        sock.ev?.emit('creds.update', { me: { ...me } });
    };
    return {
        /** apna username, state aur key; username na ho to sab null */
        getUsername: async () => {
            const own = parseOwnUsername(await mex({}, USERNAME_QUERY_IDS.get));
            remember(own.username);
            return own;
        },
        /** naam khaali hai ya nahi, aur na ho to server ke sujhaye naam */
        checkUsernameAvailability: async (name) => {
            const username = assertValidUsername(name);
            const data = await mex({ input: { username } }, USERNAME_QUERY_IDS.check);
            return parseUsernameAvailability(username, data);
        },
        /** apna username set karo (galat naam par Boom 400, server mana kare to uska error) */
        setUsername: async (name) => {
            const username = assertValidUsername(name);
            const own = parseOwnUsername(await mex({ input: { username } }, USERNAME_QUERY_IDS.set));
            const result = { ...own, username: own.username ?? username };
            remember(result.username);
            return result;
        },
        /** apna username hatao */
        removeUsername: async () => {
            const own = parseOwnUsername(await mex({ input: { username: null } }, USERNAME_QUERY_IDS.set));
            remember(null);
            return { ...own, username: null };
        },
        /** username key (pin) set karo: 4 digits ya 6 bade letters/digits */
        setUsernameKey: async (key) => {
            const clean = validateUsernameKey(key);
            const own = parseOwnUsername(await mex({ input: { pin: clean } }, USERNAME_QUERY_IDS.pinSet));
            return { ...own, key: own.key ?? clean };
        },
        /** username key (pin) hatao */
        removeUsernameKey: async () => {
            const own = parseOwnUsername(await mex({ input: { pin: null } }, USERNAME_QUERY_IDS.pinSet));
            return { ...own, key: null };
        },
        /** local check, server ko kuch nahi jata */
        validateUsername,
        normalizeUsername
    };
};
