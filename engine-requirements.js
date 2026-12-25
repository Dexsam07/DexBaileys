/*! DexBaileys v1.13.0 — DEX SHYAM TECH | Shyam Chaudhari | Official library: https://github.com/Dexsam07/DexBaileys — code protected hai, bina permission copy/edit mat karo. */
const major = parseInt(process.versions.node.split('.')[0], 10);

if (major < 20) {
  console.error(
    `\n❌ This package requires Node.js 20+ to run reliably.\n` +
    `   You are using Node.js ${process.versions.node}.\n` +
    `   Please upgrade to Node.js 20+ to proceed.\n`
  );
  process.exit(1);
}
