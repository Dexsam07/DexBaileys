// DexBaileys protected build step.
// tsc build ke baad lib/ ki har .js file ko obfuscate karta hai taaki code
// human padh/edit na kar sake, lekin Node/hosting par bilkul normal chale.
// API (exports ke naam) bilkul nahi badalta — renameGlobals band hai.
import { readdirSync, readFileSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import JavaScriptObfuscator from 'javascript-obfuscator';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const BANNER =
	`/*! DexBaileys v${pkg.version} — DEX SHYAM TECH | Shyam Chaudhari | ` +
	`Official library: https://github.com/Dexsam07/DexBaileys — ` +
	`code protected hai, bina permission copy/edit mat karo. */\n`;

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

const libDir = join(root, 'lib');
const files = walk(libDir);
let jsCount = 0;
let mapsRemoved = 0;
let beforeBytes = 0;
let afterBytes = 0;

for (const file of files) {
	if (file.endsWith('.map')) {
		// Source maps me asal code hota hai — package me nahi jayenge.
		rmSync(file);
		mapsRemoved++;
		continue;
	}
	if (!file.endsWith('.js')) continue; // .d.ts waise hi rehte hain
	const code = readFileSync(file, 'utf8');
	beforeBytes += Buffer.byteLength(code);
	const result = JavaScriptObfuscator.obfuscate(code, OPTIONS).getObfuscatedCode();
	const out = BANNER + result + '\n';
	writeFileSync(file, out);
	afterBytes += Buffer.byteLength(out);
	jsCount++;
}

// engine-requirements.js install ke time chalta hai — use plain rakha hai
// (sirf brand banner), taaki kisi ki install na toote.
const enginePath = join(root, 'engine-requirements.js');
const engine = readFileSync(enginePath, 'utf8');
if (!engine.startsWith('/*! DexBaileys')) {
	writeFileSync(enginePath, BANNER + engine);
}

console.log(
	`Obfuscated ${jsCount} JS files, removed ${mapsRemoved} source maps. ` +
		`lib JS size: ${(beforeBytes / 1024 / 1024).toFixed(2)} MB -> ${(afterBytes / 1024 / 1024).toFixed(2)} MB`
);
