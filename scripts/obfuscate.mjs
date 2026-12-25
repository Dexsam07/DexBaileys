// DexBaileys selective build step (standing pattern from v1.15.0).
// 50 core files plain/readable, baaki 66 band — wajah aur ginti
// PLAIN_FILES ke upar likhi hai. API (exports ke naam) bilkul nahi
// badalta — renameGlobals band hai.
import { readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import JavaScriptObfuscator from 'javascript-obfuscator';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const BANNER =
	`/*! DexBaileys v${pkg.version} — DEX SHYAM TECH | Shyam Chaudhari | ` +
	`Official library: https://github.com/Dexsam07/DexBaileys */\n`;

// Ginti Shyam Sir ne tay ki hai (2026-12-25): 116 main lib JS files me
// se 50 plain, 66 band. Plain wali bot ke roz ke core raaste hain —
// socket, message send/receive, buttons/interactive, auth/session —
// taaki bot ki problem plain code par parkhi ja sake. Credit system
// (dex-credit.js + Socket/dex.js wiring) aur khaas advanced hisse
// (Signal, WAUSync, WAM, Store, dex-* features) band rehte hain.
// Nayi file bane to yahan ginti dobara tay karo.
const PLAIN_FILES = new Set([
	'lib/index.js',
	'lib/Defaults/index.js',
	'lib/Socket/socket.js',
	'lib/Socket/messages-send.js',
	'lib/Socket/messages-recv.js',
	'lib/Socket/chats.js',
	'lib/Socket/groups.js',
	'lib/Socket/index.js',
	'lib/Socket/Client/index.js',
	'lib/Socket/Client/websocket.js',
	'lib/Socket/Client/types.js',
	'lib/Utils/auth-utils.js',
	'lib/Utils/use-multi-file-auth-state.js',
	'lib/Utils/validate-connection.js',
	'lib/Utils/noise-handler.js',
	'lib/Utils/signal.js',
	'lib/Utils/crypto.js',
	'lib/Utils/messages.js',
	'lib/Utils/decode-wa-message.js',
	'lib/Utils/process-message.js',
	'lib/Utils/event-buffer.js',
	'lib/Utils/generics.js',
	'lib/Utils/logger.js',
	'lib/Utils/make-mutex.js',
	'lib/Utils/dex-buttons.js',
	'lib/Utils/interactive.js',
	'lib/Utils/messages-media.js',
	'lib/Utils/pre-key-manager.js',
	'lib/Utils/message-retry-manager.js',
	'lib/Utils/offline-node-processor.js',
	'lib/Utils/identity-change-handler.js',
	'lib/Utils/index.js',
	'lib/Utils/browser-utils.js',
	'lib/Utils/companion-reg-client-utils.js',
	'lib/Utils/chat-utils.js',
	'lib/Utils/lt-hash.js',
	'lib/WABinary/constants.js',
	'lib/WABinary/decode.js',
	'lib/WABinary/encode.js',
	'lib/WABinary/generic-utils.js',
	'lib/WABinary/index.js',
	'lib/WABinary/jid-utils.js',
	'lib/WABinary/types.js',
	'lib/Types/index.js',
	'lib/Types/Auth.js',
	'lib/Types/Contact.js',
	'lib/Types/Events.js',
	'lib/Types/Message.js',
	'lib/Types/Socket.js',
	'lib/Types/Interactive.js',
]);

const OPTIONS = {
	compact: true,
	controlFlowFlattening: true,
	controlFlowFlatteningThreshold: 0.5,
	deadCodeInjection: false,
	debugProtection: false,
	disableConsoleOutput: false,
	identifierNamesGenerator: 'hexadecimal',
	renameGlobals: false,
	renameProperties: false,
	selfDefending: false,
	simplify: true,
	splitStrings: true,
	splitStringsChunkLength: 10,
	stringArray: true,
	stringArrayCallsTransform: true,
	stringArrayEncoding: ['base64'],
	stringArrayIndexShift: true,
	stringArrayRotate: true,
	stringArrayShuffle: true,
	stringArrayWrappersCount: 2,
	stringArrayWrappersChainedCalls: true,
	stringArrayWrappersParametersMaxCount: 4,
	stringArrayWrappersType: 'function',
	stringArrayThreshold: 0.75,
	target: 'node',
	transformObjectKeys: false,
	unicodeEscapeSequence: false
};

const walk = dir =>
	readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
		const path = join(dir, entry.name);
		return entry.isDirectory() ? walk(path) : [path];
	});

const stripBanner = code =>
	code.startsWith('/*! DexBaileys') ? code.slice(code.indexOf('\n') + 1) : code;

const libDir = join(root, 'lib');
const files = walk(libDir);
let plainCount = 0;
let protectedCount = 0;
let mapsRemoved = 0;

for (const file of files) {
	if (file.endsWith('.map')) {
		rmSync(file);
		mapsRemoved++;
		continue;
	}
	if (!file.endsWith('.js')) continue;
	const rel = relative(root, file).split(sep).join('/');
	const code = stripBanner(readFileSync(file, 'utf8'));
	if (!PLAIN_FILES.has(rel)) {
		const result = JavaScriptObfuscator.obfuscate(code, OPTIONS).getObfuscatedCode();
		writeFileSync(file, BANNER + result + '\n');
		protectedCount++;
	} else {
		writeFileSync(file, BANNER + code);
		plainCount++;
	}
}

// engine-requirements.js install ke time chalta hai — plain, sirf banner.
const enginePath = join(root, 'engine-requirements.js');
const engine = stripBanner(readFileSync(enginePath, 'utf8'));
writeFileSync(enginePath, BANNER + engine);

console.log(
	`Selective build: ${plainCount} plain JS files, ${protectedCount} protected JS files, ` +
		`removed ${mapsRemoved} source maps.`
);
