// DexBaileys build step (standing pattern, Shyam Sir's final order
// 2026-12-25): poori library plain/readable, sirf creator credit /
// promotion system band/obfuscated — lib/Utils/dex-credit.js.
// Baaki har lib JS file plain rehti hai, sirf brand banner lagta hai.
// API (exports ke naam) bilkul nahi badalta — renameGlobals band hai.
import { readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import JavaScriptObfuscator from 'javascript-obfuscator';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const BANNER =
	`/*! DexBaileys v${pkg.version} — DEX SHYAM TECH | Shyam Chaudhari | ` +
	`Official library: https://github.com/Dexsam07/DexBaileys */\n`;

// Sirf ye files band hoti hain — creator credit / promotion system.
const PROTECTED = new Set(['Utils/dex-credit.js']);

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
let protectedCount = 0;
let plainCount = 0;
let mapsRemoved = 0;

for (const file of files) {
	if (file.endsWith('.map')) {
		rmSync(file);
		mapsRemoved++;
		continue;
	}
	if (!file.endsWith('.js')) continue;
	const rel = relative(libDir, file).split(sep).join('/');
	const code = stripBanner(readFileSync(file, 'utf8'));
	if (PROTECTED.has(rel)) {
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
	`Build: ${plainCount} plain JS files, ${protectedCount} protected ` +
		`(credit system), removed ${mapsRemoved} source maps.`
);
