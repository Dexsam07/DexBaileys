<div align="center">

# DexBaileys — v1.11.0

**Fast, clean WhatsApp Web library for Node.js — buttons, photo reactions, channels, status and LID helpers built in.**

Maintained by **Shyam Chaudhari** · **DEX SHYAM TECH**

[![Version](https://img.shields.io/badge/version-1.11.0-blue)](https://github.com/Dexsam07/DexBaileys)
[![Node](https://img.shields.io/badge/node-%3E%3D20-green)](https://nodejs.org)
[![License](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)
[![Channel](https://img.shields.io/badge/WhatsApp-DEX%20SHYAM%20TECH-25D366)](https://whatsapp.com/channel/0029VbBgXTsKwqSKZKy38w2o)

</div>

---

## What is DexBaileys?

DexBaileys is a WebSocket library for WhatsApp Web multi-device.
It is a drop-in replacement for Baileys v7: every normal Baileys API works the same way, so an existing bot keeps running without changes — and gets buttons, photo reactions, safer reconnects and owner checks that survive LIDs on top.

- No auto-follow of any channel, no hidden channel IDs, no remote config URLs
- No number ban-check tool that talks to WhatsApp registration servers
- Built `lib/` is committed, so nothing is compiled on install

---

## ✅ Features

### 1. Buttons, lists and carousels
**File:** `src/Utils/interactive.ts`

`sendMessage` accepts `buttons`, `sections` (list), `nativeFlow` (reply / link / copy / call / list buttons, with an optional image, video or document on top) and `cards` (carousel). The extra `biz` node WhatsApp needs is added automatically.

```js
// reply buttons
await sock.sendMessage(jid, {
	text: 'Choose one',
	footer: 'DexBaileys',
	buttons: [
		{ id: 'menu', text: 'Menu' },
		{ id: 'ping', text: 'Ping' }
	]
})

// list
await sock.sendMessage(jid, {
	text: 'All commands',
	buttonText: 'Open list',
	sections: [{ title: 'Main', rows: [{ title: 'Menu', id: '.menu', description: 'Show menu' }] }]
})

// link / copy / call / reply buttons, with an optional image on top
await sock.sendMessage(jid, {
	image: { url: 'https://example.com/photo.jpg' },
	caption: 'DEX SHYAM TECH',
	footer: 'Tap a button',
	nativeFlow: [
		{ text: 'Channel', url: 'https://whatsapp.com/channel/XXXXXXXX' },
		{ text: 'Copy code', copy: 'DEX-1234' },
		{ text: 'Owner', id: '.owner' }
	]
})

// carousel: every card needs an image or a video
await sock.sendMessage(jid, {
	text: 'Swipe',
	cards: [
		{ image: { url: 'https://example.com/1.jpg' }, title: 'One', caption: 'First', nativeFlow: [{ text: 'Pick', id: '1' }] },
		{ image: { url: 'https://example.com/2.jpg' }, title: 'Two', caption: 'Second', nativeFlow: [{ text: 'Pick', id: '2' }] }
	]
})
```

A tapped button arrives in `messages.upsert` as `buttonsResponseMessage`, `listResponseMessage` or
`interactiveResponseMessage`. WhatsApp decides which of these it renders on each app version, so test on a
real phone before relying on one.

---

### 2. Photo / sticker reactions (animated too)
**File:** `src/Socket/dex.ts`

Put up to 30 sticker or photo reactions on one message. Every distinct sticker is uploaded once and reused for 6 hours.

```js
await sock.sendStickerReaction(msg.key, [stickerA, stickerB], { count: 16, delayMs: 300 })
```

New in v1.3: moving stickers stay moving. An animated webp is detected on its own, and a photo, GIF or short video given as a Buffer is converted to a sticker first (first 6 seconds, 512x512, under 900 KB).

```js
import { makeStickerWebp, isAnimatedWebp } from 'dexbaileys'

await sock.sendStickerReaction(msg.key, videoBuffer, { count: 10 }) // converted automatically

const { data, isAnimated } = await makeStickerWebp(videoBuffer, { maxSeconds: 6, fps: 12 })
```

Photos and GIFs need the optional `sharp` package, videos need `ffmpeg` on the host. A ready webp needs neither.

**Emoji tap shortcut (v1.3):** put an emoji on any message and that message gets the photo reactions, no command needed.

```js
// only the linked account's own emoji triggers it by default
const tap = sock.stickerReactOnTap([stickerA, stickerB], { count: 16, delayMs: 300, emoji: ['🔥'] })
tap.stop()

// or run anything on an emoji tap
sock.onReactionTap(async ({ key, emoji, reactor }) => { /* ... */ }, {
	allow: e => sock.isSameUser(e.reactor, '917384287404'),
	cooldownMs: 3000
})
```

Removed reactions, reactions older than 60 seconds and taps inside the cooldown are ignored.

---

### 3. Owner check that survives LIDs
**File:** `src/Utils/dex-extras.ts`

WhatsApp often sends a LID instead of a phone number, and bots then reject their own owner. `isSameUser` matches a number, bare digits, a device JID and the LID of one person.

```js
if (await sock.isSameUser(msg.key.participant || msg.key.remoteJid, '917384287404')) {
	/* owner */
}

const { pn, lid } = await sock.resolveUserJids('917384287404')
const lidJid = await sock.getLIDForPN('917384287404@s.whatsapp.net')
const pnJid = await sock.getPNForLID('123456789@lid')
```

---

### 4. Albums
**File:** `src/Socket/dex.ts`

```js
await sock.sendAlbum(jid, [
	{ image: { url: 'https://example.com/1.jpg' }, caption: 'One' },
	{ video: { url: './clip.mp4' } }
])
```

---

### 5. View-once download
**File:** `src/Socket/dex.ts`

Works on the view-once message itself or on a reply to it, and gives a clear error when the media key is gone.

```js
const { type, data, caption } = await sock.downloadViewOnce(msg)
```

---

### 6. Status helpers

```js
sock.ev.on('messages.upsert', async ({ messages }) => {
	const m = messages[0]
	if (m.key.remoteJid === 'status@broadcast' && !m.key.fromMe) {
		await sock.readStatus(m.key)
		await sock.reactToStatus(m.key, '🔥')
	}
})

await sock.sendStatus({ text: 'Hello from DexBaileys' })
```

Encrypted `<status>` stanzas are decoded like normal messages.

---

### 7. Channels (newsletters)
**File:** `src/Socket/newsletter.ts`

```js
const jid = await sock.newsletterJidFromInvite('https://whatsapp.com/channel/XXXXXXXX')
const info = await sock.newsletterMetadata('invite', 'https://whatsapp.com/channel/XXXXXXXX')
const mine = await sock.newsletterSubscribed()
```

Also: `newsletterFollow` subscribes to live updates, `newsletterVotePoll`, and a `newsletter.message` event. Nothing is ever followed unless your code calls `newsletterFollow`.

---

### 8. Reconnect manager
**File:** `src/Utils/reconnect-manager.ts`

```js
import makeWASocket, { createReconnectManager, fetchLatestWaWebVersion, useMultiFileAuthState } from 'dexbaileys'

const { state, saveCreds } = await useMultiFileAuthState('session')
const manager = createReconnectManager({
	connect: ({ version }) => makeWASocket({ auth: state, ...(version ? { version } : {}) }),
	onSocket: sock => {
		sock.ev.on('creds.update', saveCreds)
	},
	versionProvider: async () => (await fetchLatestWaWebVersion()).version,
	onGiveUp: code => console.log('stopped reconnecting, code', code)
})
await manager.start()
```

It waits 1s, 2s, 4s… (max 30s) between attempts, never reconnects a logged-out session, and never
runs two sockets at once.

---

### 9. Pairing and QR fixes
**File:** `src/Socket/socket.ts`

- `requestPairingCode('+91 73842-87404')` cleans the number, waits for the WhatsApp handshake, allows one request at a time and rolls back cleanly on failure
- The QR on screen is refreshed when WhatsApp rotates the pairing secret, so QR linking no longer hangs
- Pre-key upload stops retrying on a closed socket, and start-up queries no longer crash the connection when one of them fails

---

### 10. WhatsApp version memory
**File:** `src/Utils/dex-extras.ts`

Remembers the newest WhatsApp Web version on disk, so a restart or a failed version fetch never falls back to an older revision (the cause of repeated 408 disconnects).

```js
import { createVersionStore, fetchLatestWaWebVersion } from 'dexbaileys'

const versions = createVersionStore({ file: './session/wa-version.json', fetchLatest: fetchLatestWaWebVersion })
const sock = makeWASocket({ auth: state, version: await versions.resolve() })
```

---

### 11. Send queue
**File:** `src/Utils/dex-extras.ts`

Spaces out messages for broadcast style commands: global gap, per-chat gap and a per-minute cap.

```js
const queue = sock.createSendQueue({ minDelayMs: 1500, perChatDelayMs: 3000, maxPerMinute: 20 })
for (const jid of jids) queue.send(jid, { text: 'Hello' })
await queue.idle()
```

---

### 12. Session that survives a restart
**File:** `src/Utils/dex-bot.ts`

The whole session in one file (written atomically), plus a session string for hosts that wipe the disk on restart.

```js
import makeWASocket, { useSingleFileAuthState } from 'dexbaileys'

const auth = await useSingleFileAuthState('data/session.json', { sessionId: process.env.SESSION_ID })
const sock = makeWASocket({ auth: auth.state })
sock.ev.on('creds.update', auth.saveCreds)

// once logged in: put this string in the SESSION_ID env var
const sessionId = auth.exportSessionId()
```

The session string works like a password. Never post it in a chat or a public repo.

---

### 13. Group cache and group helpers
**Files:** `src/Utils/dex-bot.ts`, `src/Socket/dex.ts`

Group metadata is cached inside the socket and kept fresh from group events, so admin checks and group sends do not ask WhatsApp every time.

```js
const group = await sock.getGroup(jid)            // cached
const admins = await sock.groupAdmins(jid)
if (await sock.isGroupAdmin(jid, sender)) { /* ... */ }
if (await sock.isBotAdmin(jid)) { /* ... */ }

await sock.tagAll(jid, 'Meeting at 9')            // hidden tag
await sock.tagAll(jid, 'Admins', { adminsOnly: true, showList: true })
```

Pass your own `cachedGroupMetadata` in the config to use a different cache.

---

### 14. Message helper
**File:** `src/Utils/dex-bot.ts`

```js
sock.ev.on('messages.upsert', async ({ messages }) => {
	const m = sock.serialize(messages[0])
	if (m.fromMe || !m.text) return

	if (m.text === '.ping') await m.reply('pong')
	if (m.text === '.save' && m.quoted?.isMedia) {
		const file = await m.quoted.download()
		await m.react('✅')
	}
})
```

`m.text` also returns the id of a tapped button or list row. Other fields: `m.chat`, `m.sender`, `m.isGroup`, `m.pushName`, `m.type`, `m.mentions`, `m.isMedia`, `m.quoted`, `m.send()`, `m.delete()`, `m.download()`.

---

### 15. Anti-delete
**File:** `src/Utils/dex-bot.ts`

```js
const watcher = sock.onMessageDeleted(async ({ chat, deletedBy, message }) => {
	if (message) await sock.sendMessage(chat, { forward: message })
})
// watcher.stop()
```

Only messages the bot saw while it was running can be restored (2,000 messages, 6 hours by default).

---

### 16. Send with typing
**File:** `src/Socket/dex.ts`

```js
await sock.sendWithTyping(jid, { text: 'Hello there' })            // wait depends on text length
await sock.sendWithTyping(jid, { text: 'Hi' }, { typingMs: 1500 })
```

---

### 17. Status auto helper
**File:** `src/Utils/dex-bot.ts`

```js
const auto = sock.autoStatus({
	react: ['🔥', '❤️'],
	onStatus: async status => {
		if (status.isMedia) await fs.promises.writeFile(`status-${status.key.id}`, await status.download())
	}
})
// auto.stop()
```

---

### 18. Stickers with your pack name
**File:** `src/Utils/dex-plus.ts`

```js
// photo, GIF, short video or webp: converted if needed, then tagged
await sock.sendSticker(jid, buffer, { pack: 'DEX SHYAM TECH', author: 'Shyam' })

// or tag a webp yourself
const tagged = addStickerExif(webp, { pack: 'My Pack', author: 'Me', emojis: ['🔥'] })
```

---

### 19. Self-destruct, typewriter and scheduled messages
**File:** `src/Socket/dex.ts`

```js
// deleted for everyone after 30 seconds
const timer = await sock.sendSelfDestruct(jid, { text: 'OTP: 4821' }, 30)
// timer.cancel() keeps it

// one message that is edited until the full text stands
await sock.sendTypewriter(jid, 'Loading DEX menu, please wait', { steps: 5, delayMs: 700 })

// send later: a Date, or a delay in ms
const job = sock.schedule(jid, { text: 'Good morning' }, new Date('2026-12-01T07:00:00+05:30'))
sock.listScheduled()
sock.cancelScheduled(job.id)
```

Scheduled and self-destruct timers live in memory; they are lost if the process restarts.

---

### 20. Quiz polls, hidden voters, spoilers
**File:** `src/Utils/messages.ts`

```js
await sock.sendMessage(jid, { poll: { name: 'Capital of India?', values: ['Delhi', 'Mumbai'], correctAnswer: 'Delhi' } })
await sock.sendMessage(jid, { poll: { name: 'Vote', values: ['A', 'B'], hideVoter: true, canAddOption: true } })
await sock.sendSpoiler(jid, { text: 'tap to read' })
```

These are newer WhatsApp message types. Older WhatsApp apps may not show them.

---

### 21. Usernames
**File:** `src/Socket/dex.ts`

```js
const user = await sock.resolveUsername('@someone') // { username, jid, lid, pn, exists } or null
const names = await sock.fetchUsernames(jid1, jid2) // [{ jid, username }]
```

---

### 22. Channel status event
**File:** `src/Utils/dex-plus.ts`

`sock.newsletterMetadata('jid', id)` also returns `role` (OWNER, ADMIN, SUBSCRIBER or GUEST) since v1.11; it is left empty when WhatsApp does not send it.

```js
sock.ev.on('newsletter.status', status => {
	console.log(status.id, status.message, status.viewsCount, status.reactions)
})
```

---

### 23. Move a session, check health
**File:** `src/Utils/dex-plus.ts`

```js
// folder -> one file (or a SESSION_ID string -> folder / file), no pairing again
await migrateSession({ folder: 'auth_info' }, { file: 'session.json' })

sock.health() // { state, uptimeMs, lastMessageAt, messagesReceived, disconnects, lastDisconnectCode, healthy }
sock.health(10 * 60 * 1000) // healthy only if something arrived in the last 10 minutes
```

---

### 24. Session in a database
**File:** `src/Utils/dex-store.ts`

For hosts that wipe files on every restart (Railway, Render, Heroku, Koyeb). No extra package is installed by DexBaileys; bring the database client you already use.

```js
import { useKeyValueAuthState, mongoKeyValueStore, redisKeyValueStore } from 'dexbaileys'

// MongoDB
const { state, saveCreds, clear } = await useKeyValueAuthState(
  mongoKeyValueStore(db.collection('session')),
  { prefix: 'bot1:', sessionId: process.env.SESSION_ID } // both optional
)

// Redis (ioredis or node-redis)
await useKeyValueAuthState(redisKeyValueStore(redis))

// Keyv (any Keyv backend: SQLite, Postgres, MySQL, ...)
await useKeyValueAuthState(new Keyv('sqlite://session.sqlite'))

const sock = makeWASocket({ auth: state })
sock.ev.on('creds.update', saveCreds)
await clear() // after a logout

// move an existing login into the database, no pairing again
await migrateSession({ folder: 'auth_info' }, { store: mongoKeyValueStore(db.collection('session')) })
```

---

### 25. Speed pack
**Files:** `src/Utils/dex-store.ts`, `src/Defaults/index.ts`, `src/Socket/socket.ts`

Nothing to call, it is on by default:

- Device list cache lives 30 minutes (was 5) and the Signal key cache 15 minutes (was 5), so fewer lookups before each send
- Each connect asks WhatsApp which web version it is serving (kept for 1 hour, dropped on a `405`), so pairing does not fail on an old version. Passing your own `version` pins it; add `syncWaWebVersion: true` to keep the sync as well, or `syncWaWebVersion: false` to switch it off
- The Signal library's session dumps are hidden from the console (`quietSignalLogs: false` or `DEX_BAILEYS_VERBOSE=1` shows them again; errors are never hidden)
- A link preview that takes longer than 2.5 seconds is skipped and the text goes out without it (`linkPreviewTimeoutMs`)

---

### 26. HD photo and video
**Files:** `src/Utils/messages.ts`, `src/Utils/messages-media.ts`

```js
await sock.sendMessage(jid, { image: { url: './photo.jpg' }, caption: 'HD', hd: true })
await sock.sendHD(jid, { video: { url: './clip.mp4' } })
```

DexBaileys never re-compresses your file, with or without `hd`. What `hd: true` changes is the preview: 200 px wide instead of 32 px, so the photo looks sharp before it finishes loading.

---

### 27. Sticker pack in one message
**File:** `src/Utils/dex-pack.ts`, `src/Socket/dex.ts`

Send a whole pack (up to 60 stickers); the receiver adds it with one tap. Photos, GIFs and short videos are converted to stickers for you.

```js
await sock.sendStickerPack(jid, {
  name: 'DEX Pack',
  publisher: 'Shyam Chaudhari',
  description: 'optional',
  stickers: [webp1, webp2, { data: photoBuffer, emojis: ['🔥'] }],
  trayIcon: pngBuffer // optional: made from the first sticker when left out (needs sharp)
})
```

---

### 28. Group status
**File:** `src/Utils/dex-pack.ts`, `src/Utils/dex-status.ts`, `src/Socket/dex.ts`

Post a status inside a group: text, photo, video, voice note or sticker.

```js
await sock.sendGroupStatus(groupJid, { image: buffer, caption: 'Hello group' })
await sock.sendGroupStatus(groupJid, { text: 'Good morning' }, { backgroundColor: '#B00020' })
```

> Group status is a new WhatsApp feature. Members on an older app may not see it.

**One status to many groups, with a real result for each** (v1.11)

```js
const results = await sock.postGroupStatus([groupA, groupB], { image: buffer, caption: 'Naya update' })
// or every group the account is in (50 at most in one call, change with { max })
const all = await sock.postGroupStatus('all', { text: 'Good morning' })

for (const r of results) console.log(sock.describeGroupStatusResult(r))
// "My Group: sent"
// "Other Group: only admins can send in this group and this account is not an admin"
```

- The photo or video is uploaded once and reused for every group.
- A group is skipped, with the reason, when the account is not a member, when only admins can send, or when it is the parent of a community.
- After each send the library waits 4 seconds for WhatsApp to refuse it (`waitMs`). `ok: true` means WhatsApp did not refuse it in that time; it is not a proof that members saw it.
- 2 seconds between groups by default (`gapMs`). Posting to many groups at once can get a number restricted.

**Channel status** (the 24-hour status on your own channel, v1.11)

```js
const r = await sock.sendChannelStatus(channelJid, { text: 'Naya update aa gaya' })
await sock.sendChannelStatus(channelJid, { image: buffer, caption: 'Photo' })
await sock.sendChannelStatus(channelJid, { video: buffer, caption: 'Video' })
await sock.sendChannelStatus(channelJid, { audio: buffer, mimetype: 'audio/mpeg' })
await sock.sendChannelStatus(channelJid, { sticker: webpBuffer })

if (!r.ok) console.log(r.code, r.error) // WhatsApp refused it, or did not answer in time
```

- The account must be the owner or an admin of the channel, and WhatsApp must have given that channel the status feature.
- It never throws for a refusal. Read `ok`, `code` and `timedOut`.
- Text is proven on a real channel. Photo, video, audio and sticker follow the same route but are not proven on a real channel yet.

---

### 29. SQLite session
**File:** `src/Utils/dex-pack.ts`

The whole login in one `auth.db` file, using the SQLite built into Node (22.5 or newer). No extra package.

```js
import { useSqliteAuthState } from 'dexbaileys'

const { state, saveCreds, clear, close } = await useSqliteAuthState('./session/auth.db', {
  migrateFromFolder: 'auth_info',        // optional: copy an old session folder in once
  sessionId: process.env.SESSION_ID      // optional
})
const sock = makeWASocket({ auth: state })
sock.ev.on('creds.update', saveCreds)
```

---

### 30. Stability pack
**File:** `src/Utils/dex-guard.ts`, `src/Socket/chats.ts`, `src/Socket/messages-send.ts`, `src/Socket/socket.ts`

On by default, nothing to call.

- When chat settings cannot sync because a sync key is missing, DexBaileys now asks the phone for that key (once per key) instead of only waiting.
- If WhatsApp never says "offline messages finished" after login, the socket stops waiting after 60 seconds and releases the held events, so the bot does not sit silent.

```js
const sock = makeWASocket({
  auth: state,
  autoRequestSyncKeys: true,       // default
  offlineDrainTimeoutMs: 60_000    // default, 0 turns it off
})
await sock.requestAppStateSyncKey([keyId])   // manual, rarely needed
```

---

### 31. Anti-ban guard
**File:** `src/Utils/dex-guard.ts`

Warm-up limit for a new number, a cap on new chats per day, human-like gaps, and an automatic pause when WhatsApp shows a warning sign.

```js
const guard = sock.createGuard({
  file: './session/guard.json',   // remembers the first day and today's count
  startPerDay: 20, maxPerDay: 1000, days: 7,
  newChatsPerDay: 15,
  onLevel: s => console.log(s.level, s.reasons)
})

await guard.send(jid, { text: 'Hello' })   // throws a 429 error when a limit or pause applies
console.log(await guard.status())          // level, risk 0-100, sentToday, limitToday...

sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
  if (connection === 'close') {
    const why = sock.classifyDisconnect(lastDisconnect?.error)
    console.log(why.reason, why.action, why.message)   // e.g. 'logged-out', 'relogin'
  }
})
```

> The guard lowers the risk. It cannot promise that a number will never be banned.

---

### 32. Any audio as a voice note
**File:** `src/Utils/dex-guard.ts`, `src/Socket/dex.ts`

Send an mp3, m4a, wav or a video's sound as a real voice note (ogg/opus, with length and waveform). Needs `ffmpeg` on the host.

```js
await sock.sendVoiceNote(jid, mp3Buffer)
await sock.sendVoiceNote(jid, mp3Buffer, { maxSeconds: 60, quoted: msg })
```

---

### 33. Wait for a reply
**File:** `src/Utils/dex-smart.ts`, `src/Socket/dex.ts`

Ask something and wait for that user's next message or button tap. Good for step-by-step menus, forms and quizzes.

```js
const answer = await sock.ask(jid, 'Aapka naam kya hai?', { from: sender, timeoutMs: 30000 })
if (!answer) return sock.sendMessage(jid, { text: 'Time khatam' })
await sock.sendMessage(jid, { text: `Welcome, ${answer.text}!` })

// or only wait
const reply = await sock.waitForReply(jid, { from: sender, quotedId: sent.key.id, filter: (m, text) => /^\d+$/.test(text) })
```

`from` also matches when WhatsApp shows the sender as a LID. The result is `undefined` when the time is up.

---

### 34. Message store that survives a restart
**File:** `src/Utils/dex-smart.ts`

Messages are kept in one SQLite file, so `getMessage` (retries, poll results) and anti-delete still work after a restart. Needs Node 22.5 or newer.

```js
import makeWASocket, { createMessageStore } from 'dexbaileys'

const store = await createMessageStore('./messages.db', { max: 20000, ttlMs: 7 * 24 * 60 * 60 * 1000 })
const sock = makeWASocket({ auth: state, getMessage: store.getMessage })
store.bind(sock.ev)

store.load(jid, id)      // the full stored message
store.recent(jid, 20)    // newest first
```

---

### 35. Outbox
**File:** `src/Utils/dex-smart.ts`, `src/Socket/dex.ts`

A message sent while the bot is offline waits (in a file, so a restart does not lose it) and goes out when the connection is back.

```js
const outbox = sock.createOutbox({ file: './outbox.json' })
const result = await outbox.send(jid, { text: 'Order confirm ho gaya' })   // { status: 'sent' | 'queued' }
outbox.on('flushed', count => console.log(count, 'sent'))
```

> A send that failed half way may already have reached WhatsApp, so a retry can in rare cases deliver a message twice.

---

### 36. Webhook bridge
**File:** `src/Utils/dex-smart.ts`, `src/Socket/dex.ts`

Connect a website or shop. Incoming messages are POSTed to your URL (signed), and your site can send a message with one HTTP request.

```js
const hook = sock.createWebhook({
  secret: process.env.HOOK_SECRET,   // required, at least 16 characters
  url: 'https://mystore.com/wa',     // incoming messages go here (optional)
  port: 3000, host: '0.0.0.0'        // POST /send is served here (optional)
})
```

```bash
curl -X POST http://localhost:3000/send -H "x-dex-secret: $HOOK_SECRET" \
  -H "content-type: application/json" -d '{"to":"919876543210","text":"Naya order #1024"}'
```

- Without the right `x-dex-secret` the answer is 401 and nothing is sent. Keep the secret in an environment variable, never in the code.
- Outgoing calls carry `x-dex-signature` (sha256 HMAC of the body); check it with `signWebhookBody(body, secret)`.
- 30 messages a minute by default (`sendPerMinute`); text only. Pass `send: outbox.send` to use the outbox.

---

### 37. Easy buttons with a text fallback
**File:** `src/Utils/dex-buttons.ts`, `src/Socket/dex.ts`

One call for every button kind. A button can be a plain string, `{ id, text }`, `{ url }`, `{ copy }`, `{ call }`, `{ sections }` or a raw `{ name, buttonParamsJson }`. `buttons`, `interactiveButtons` and `nativeFlow` are the same list.

```js
const res = await sock.sendButtons(jid, {
  title: 'DEMON-MD', text: 'Kya chahiye?', footer: 'by Shyam',
  image: 'https://example.com/menu.jpg',            // optional
  buttons: [
    { id: '.menu', text: 'Menu' },
    { copy: 'ABC123', text: 'Copy code' },
    { url: 'https://whatsapp.com/channel/0029VbBgXTsKwqSKZKy38w2o', text: 'Channel' }
  ]
})
res.sentAs   // 'buttons', or 'text' when a numbered text menu was sent instead

// send buttons and wait for the pick: a tap, the number, or the label typed out
const pick = await sock.choose(jid, { text: 'Pakka delete karu?', buttons: ['Haan', 'Nahi'] }, { from: sender, timeoutMs: 30000 })
if (pick?.id === 'Haan') { /* ... */ }

sock.getButtonReplyId(msg)   // id of the tapped button or list row
```

`sock.sendInteractiveMessage` is the same call under the name many bots already use.

> The text menu goes out when sending the buttons fails. If WhatsApp accepts the message but a phone does not draw the buttons, the library cannot know that.

---

### 38. More built in

- Encrypted message edits are decrypted and emitted as `messages.update`
- `makeInMemoryStore` is included (bounded history, JSON snapshot)
- Large media is encrypted through a temp file instead of RAM
- Spoofed self-only protocol messages from other people are dropped
- Faster offline queue, parallel key-cache reads, TCP no-delay
- Default browser is `Browsers.macOS('Chrome')`; `Browsers.androidPhone('Chrome')` is available as an option

---

## Install

### From GitHub
```bash
npm install github:Dexsam07/DexBaileys
```

### In your `package.json`
```json
"dexbaileys": "github:Dexsam07/DexBaileys"
```

### In a bot that already imports `@whiskeysockets/baileys`
```json
"@whiskeysockets/baileys": "github:Dexsam07/DexBaileys"
```

Requires Node.js 20 or newer.

---

## Quick Start

```js
import makeWASocket, { useMultiFileAuthState } from 'dexbaileys'

const { state, saveCreds } = await useMultiFileAuthState('session')

const sock = makeWASocket({ auth: state })

sock.ev.on('creds.update', saveCreds)

sock.ev.on('messages.upsert', async ({ messages }) => {
	const m = messages[0]
	if (!m.message || m.key.fromMe) return
	await sock.sendMessage(m.key.remoteJid, { text: 'Hello from DexBaileys' })
})
```

CommonJS projects can load it with `const baileys = await import('dexbaileys')`, or with `require('dexbaileys')` on Node.js 22.12 or newer.

---

## Optional in-memory store

```js
import makeWASocket, { makeInMemoryStore, useMultiFileAuthState } from 'dexbaileys'

const store = makeInMemoryStore({ maxMessagesPerChat: 1000 })
store.readFromFile('./baileys_store.json')

const { state, saveCreds } = await useMultiFileAuthState('./session')
const sock = makeWASocket({
	auth: state,
	getMessage: async key => store.loadMessage(key.remoteJid, key.id)?.message
})

store.bind(sock.ev)
sock.ev.on('creds.update', saveCreds)
setInterval(() => store.writeToFile('./baileys_store.json'), 10_000).unref()
```

---

## Build from source

```bash
npm install --ignore-scripts
npm run build
npm test
```

---

## Disclaimer

This project is not affiliated with, associated with, authorized by, or endorsed by WhatsApp or Meta.
"WhatsApp" and related marks are registered trademarks of their respective owners.
Use responsibly and in accordance with WhatsApp's Terms of Service. Button, carousel and photo-reaction rendering depends on the WhatsApp app version, so test on a real phone.

---

<div align="center">

**DexBaileys v1.11.0** — Maintained by Shyam Chaudhari (DEX SHYAM TECH)

MIT licence · see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE)

</div>
