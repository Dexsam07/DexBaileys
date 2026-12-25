/*! DexBaileys v1.15.0 — DEX SHYAM TECH | Shyam Chaudhari | Official library: https://github.com/Dexsam07/DexBaileys */
import makeWASocket from './Socket/index.js';
export * from '../WAProto/index.js';
export * from './Utils/index.js';
export * from './Types/index.js';
export * from './Defaults/index.js';
export * from './WABinary/index.js';
export * from './WAM/index.js';
export * from './WAUSync/index.js';
export * from './Store/make-in-memory-store.js';
export { makeDexHelpers } from './Socket/dex.js';
export { normalizeUsername, normalizeUsernameKey, USERNAME_QUERY_IDS, validateUsername, validateUsernameKey } from './Socket/username.js';
export { makeWASocket };
export default makeWASocket;
