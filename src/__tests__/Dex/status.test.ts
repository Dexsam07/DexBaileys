import { jest } from '@jest/globals'
import { EventEmitter } from 'events'
import { proto } from '../../../WAProto/index.js'
import { makeDexHelpers } from '../../Socket/dex'
import { parseNewsletterMetadata } from '../../Socket/newsletter'
import { readFileSync } from 'fs'
import { join } from 'path'
import { buildChannelStatusMessage, describeGroupStatusResult, groupStatusBlock, readChannelStatusAck, waitForSendResult } from '../../Utils'

const media = (name: string) => readFileSync(join(process.cwd(), 'Media', name))

const ME = '911:7@s.whatsapp.net'
const ME_LID = '555:7@lid'
const group = (id: string, extra: Record<string, any> = {}) => ({
	id,
	subject: `Group ${id.slice(0, 3)}`,
	participants: [{ id: '555@lid', phoneNumber: '911@s.whatsapp.net', admin: null }, { id: '777@lid', admin: 'admin' }],
	...extra
})

const fakeSock = (groups: Record<string, any>, refuse: Record<string, string> = {}) => {
	const relayed: { jid: string; message: any; id: string }[] = []
	const uploads: string[] = []
	const ev = new EventEmitter()
	const sock: any = {
		ev,
		user: { id: ME, lid: ME_LID },
		signalRepository: { lidMapping: { getLIDForPN: async () => null, getPNForLID: async () => null } },
		sendMessage: jest.fn(),
		groupMetadata: jest.fn(async (jid: string) => {
			if (!groups[jid]) throw new Error('item-not-found')
			return groups[jid]
		}),
		groupFetchAllParticipating: jest.fn(async () => groups),
		waUploadToServer: jest.fn(async (path: string) => {
			uploads.push(path)
			return { mediaUrl: 'https://mmg.whatsapp.net/x', directPath: '/x', meta_hmac: 'h', fbid: 1, ts: 1 }
		}),
		relayMessage: jest.fn(async (jid: string, message: any, opts: any) => {
			if (refuse[jid] === 'throw') throw new Error('Connection Closed')
			relayed.push({ jid, message, id: opts.messageId })
			if (refuse[jid]) {
				setTimeout(() => ev.emit('messages.update', [{ key: { remoteJid: jid, id: opts.messageId, fromMe: true }, update: { status: proto.WebMessageInfo.Status.ERROR, messageStubParameters: [refuse[jid]] } }]), 5)
			}

			return opts.messageId
		})
	}
	const dex = makeDexHelpers(sock, { debug() {}, info() {}, warn() {}, error() {}, trace() {}, child() {} } as any)
	return { sock, dex, relayed, uploads, ev }
}

describe('DexBaileys v1.11 group status results', () => {
	it('waitForSendResult reports a refusal with its code, and "not refused" after the wait', async () => {
		const ev = new EventEmitter()
		const refused = waitForSendResult(ev, 'A1', 500)
		ev.emit('messages.update', [{ key: { id: 'OTHER' }, update: { status: 0, messageStubParameters: ['1'] } }])
		ev.emit('messages.update', [{ key: { id: 'A1' }, update: { status: 3 } }])
		ev.emit('messages.update', [{ key: { id: 'A1' }, update: { status: 0, messageStubParameters: ['403'] } }])
		expect(await refused).toEqual({ refused: true, code: '403' })
		expect(await waitForSendResult(ev, 'A2', 20)).toEqual({ refused: false })
		expect(ev.listenerCount('messages.update')).toBe(0)
	})

	it('groupStatusBlock finds not-member, admin-only and community parent', async () => {
		const isMe = (p: any) => p.id === '555@lid'
		expect(await groupStatusBlock(group('1@g.us') as any, isMe)).toBeUndefined()
		expect(await groupStatusBlock(group('1@g.us', { announce: true }) as any, isMe)).toBe('admin-only')
		expect(await groupStatusBlock(group('1@g.us', { announce: true }) as any, (p: any) => p.id === '777@lid')).toBeUndefined()
		expect(await groupStatusBlock(group('1@g.us', { isCommunity: true }) as any, isMe)).toBe('community-parent')
		expect(await groupStatusBlock(group('1@g.us', { isCommunity: true, isCommunityAnnounce: true }) as any, isMe)).toBeUndefined()
		expect(await groupStatusBlock(group('1@g.us') as any, () => false)).toBe('not-member')
	})

	it('posts to many groups with one upload and an honest result for each', async () => {
		const groups = {
			'111@g.us': group('111@g.us'),
			'222@g.us': group('222@g.us', { announce: true }),
			'333@g.us': group('333@g.us'),
			'444@g.us': group('444@g.us', { participants: [{ id: '999@lid', admin: null }] }),
			'555@g.us': group('555@g.us')
		}
		const { dex, relayed, uploads } = fakeSock(groups, { '333@g.us': '403', '555@g.us': 'throw' })
		const seen: string[] = []
		const results = await dex.postGroupStatus(Object.keys(groups), { image: Buffer.from('fake-image-bytes'), caption: 'Naya update', jpegThumbnail: 'AA==' } as any, {
			gapMs: 0,
			waitMs: 60,
			onResult: r => {
				seen.push(r.jid)
				throw new Error('a broken callback must not stop the run')
			}
		})
		expect(uploads).toHaveLength(1)
		expect(results.map(r => [r.jid, r.ok, r.reason, r.code])).toEqual([
			['111@g.us', true, undefined, undefined],
			['222@g.us', false, 'admin-only', undefined],
			['333@g.us', false, 'refused', '403'],
			['444@g.us', false, 'not-member', undefined],
			['555@g.us', false, 'send-failed', undefined]
		])
		expect(seen).toHaveLength(5)
		// blocked groups were never sent to
		expect(relayed.map(r => r.jid)).toEqual(['111@g.us', '333@g.us'])
		const wire = proto.Message.decode(proto.Message.encode(relayed[0]!.message).finish())
		expect(wire.groupStatusMessageV2!.message!.imageMessage!.caption).toBe('Naya update')
		expect(wire.groupStatusMessageV2!.message!.imageMessage!.contextInfo!.isGroupStatus).toBe(true)
		// every group gets its own id and secret
		expect(relayed[0]!.id).not.toBe(relayed[1]!.id)
		expect(Buffer.from(relayed[0]!.message.messageContextInfo.messageSecret).equals(Buffer.from(relayed[1]!.message.messageContextInfo.messageSecret))).toBe(false)
		expect(describeGroupStatusResult(results[0]!)).toBe('Group 111: sent')
		expect(describeGroupStatusResult(results[2]!)).toMatch(/Group 333: WhatsApp refused the status \(code 403\)/)
		expect(describeGroupStatusResult(results[1]!)).toMatch(/only admins/)
		expect(describeGroupStatusResult(results[4]!)).toMatch(/Connection Closed/)
	})

	it("'all' uses the group list, respects max and refuses non-groups", async () => {
		const groups = { '111@g.us': group('111@g.us'), '222@g.us': group('222@g.us') }
		const { dex, sock, relayed } = fakeSock(groups)
		const results = await dex.postGroupStatus('all', { text: 'Good morning' }, { gapMs: 0, waitMs: 0 })
		expect(results.map(r => r.ok)).toEqual([true, true])
		expect(results[0]!.subject).toBe('Group 111')
		expect(sock.groupMetadata).not.toHaveBeenCalled()
		expect(relayed).toHaveLength(2)
		await expect(dex.postGroupStatus('all', { text: 'x' }, { max: 1 })).rejects.toMatchObject({ output: { statusCode: 400 } })
		await expect(dex.postGroupStatus(['111@g.us', '91@s.whatsapp.net'], { text: 'x' })).rejects.toMatchObject({ output: { statusCode: 400 } })
		await expect(dex.postGroupStatus('120363000000000001@newsletter', { text: 'x' })).rejects.toMatchObject({ output: { statusCode: 400 } })
		expect(relayed).toHaveLength(2)
		expect(await dex.postGroupStatus([], { text: 'x' })).toEqual([])
	})

	it('still tries a group whose details cannot be read, and skipCheck sends without checking', async () => {
		const { dex, relayed, sock } = fakeSock({ '222@g.us': group('222@g.us', { announce: true }) })
		const unknown = await dex.postGroupStatus('999@g.us', { text: 'x' }, { waitMs: 0 })
		expect(unknown[0]).toMatchObject({ ok: true, jid: '999@g.us' })
		const forced = await dex.postGroupStatus('222@g.us', { text: 'x' }, { waitMs: 0, skipCheck: true })
		expect(forced[0]!.ok).toBe(true)
		expect(relayed).toHaveLength(2)
		expect(sock.groupMetadata).toHaveBeenCalledTimes(1)
	})
})

describe('DexBaileys v1.11 channel role', () => {
	const thread = {
		creation_time: '1700000000',
		description: { id: '1', text: 'about', update_time: '1' },
		handle: null,
		invite: 'ABC',
		name: { id: '1', text: 'DEX SHYAM TECH', update_time: '1' },
		picture: { direct_path: '/p', id: 'p1', type: 'IMAGE' },
		preview: { direct_path: '/p', id: 'p1', type: 'PREVIEW' },
		subscribers_count: '120',
		verification: 'UNVERIFIED'
	}

	it("newsletterMetadata now carries this account's role", () => {
		const owner = parseNewsletterMetadata({ id: '1@newsletter', state: { type: 'ACTIVE' }, thread_metadata: thread, viewer_metadata: { mute: 'OFF', role: 'OWNER' } })
		expect(owner).toMatchObject({ id: '1@newsletter', name: 'DEX SHYAM TECH', role: 'OWNER', mute_state: 'OFF', subscribers: 120 })
		// no viewer data at all (not following): no crash, role stays unknown instead of a guess
		const guest = parseNewsletterMetadata({ id: '2@newsletter', state: { type: 'ACTIVE' }, thread_metadata: thread })
		expect(guest).toMatchObject({ id: '2@newsletter', name: 'DEX SHYAM TECH' })
		expect(guest!.role).toBeUndefined()
		// partial data falls back to the best-effort shape and still keeps the role
		const partial = parseNewsletterMetadata({ id: '3@newsletter', thread_metadata: { name: 'Plain name', invite: 'X' }, viewer_metadata: { role: 'ADMIN' } })
		expect(partial).toMatchObject({ id: '3@newsletter', name: 'Plain name', role: 'ADMIN' })
	})
})

describe('DexBaileys v1.11 status with every kind of content', () => {
	const CH = '120363000000000001@newsletter'
	const channelSock = (answer: any = { tag: 'ack', attrs: { class: 'status', server_id: '77' } }) => {
		const base = fakeSock({ '111@g.us': group('111@g.us') })
		const nodes: any[] = []
		const uploadOpts: any[] = []
		base.sock.waUploadToServer = jest.fn(async (_path: string, opts: any) => {
			uploadOpts.push(opts)
			return { mediaUrl: 'https://mmg.whatsapp.net/n', directPath: '/n', meta_hmac: 'h', fbid: 1, ts: 1 }
		})
		base.sock.sendNode = jest.fn(async (node: any) => void nodes.push(node))
		base.sock.waitForMessage = jest.fn(async () => {
			if (answer instanceof Error) throw answer
			return answer
		})
		const dex = makeDexHelpers(base.sock, { debug() {}, info() {}, warn() {}, error() {}, trace() {}, child() {} } as any)
		return { ...base, dex, nodes, uploadOpts }
	}
	const decode = (node: any) => proto.Message.decode(node.content[0].content)
	const kinds: [string, any, string, string][] = [
		['text', { text: 'Naya update aa gaya' }, 'extendedTextMessage', 'text'],
		['image', { image: media('cat.jpeg'), caption: 'photo', jpegThumbnail: 'AA==' }, 'imageMessage', 'image'],
		['video', { video: media('ma_gif.mp4'), caption: 'video', jpegThumbnail: 'AA==' }, 'videoMessage', 'video'],
		['audio', { audio: media('sonata.mp3'), mimetype: 'audio/mpeg', seconds: 5 }, 'audioMessage', 'audio'],
		['voice note', { audio: media('sonata.mp3'), mimetype: 'audio/ogg; codecs=opus', ptt: true, seconds: 5, waveform: new Uint8Array(64) }, 'audioMessage', 'ptt'],
		['sticker', { sticker: media('octopus.webp') }, 'stickerMessage', 'sticker']
	]

	it.each(kinds)('channel status: %s', async (_name, content, key, kind) => {
		const { dex, nodes, uploadOpts } = channelSock()
		const result = await dex.sendChannelStatus(CH, content)
		expect(result).toMatchObject({ ok: true, jid: CH, kind, serverId: '77' })
		const node = nodes[0]
		expect(node.tag).toBe('status')
		expect(node.attrs).toEqual({ to: CH, id: result.id, type: kind === 'text' ? 'text' : 'media' })
		expect(node.content[0].tag).toBe('plaintext')
		expect(node.content[0].attrs).toEqual(kind === 'text' ? {} : { mediatype: kind })
		const wire: any = decode(node)
		expect(wire[key]).toBeTruthy()
		expect(wire[key].contextInfo.statusAttributions[0].type).toBe(9)
		expect(wire[key].contextInfo.featureEligibilities.canBeReshared).toBe(true)
		if (kind === 'text') {
			expect(wire.extendedTextMessage.text).toBe('Naya update aa gaya')
			expect(uploadOpts).toHaveLength(0)
		} else {
			// channel media goes up unencrypted: one upload, and no media key in the message
			expect(uploadOpts).toHaveLength(1)
			expect(wire[key].directPath).toBe('/n')
			expect(wire[key].mediaKey?.length || 0).toBe(0)
		}
	})

	it.each(kinds)('group status: %s', async (_name, content, key) => {
		const { dex, relayed } = channelSock()
		const results = await dex.postGroupStatus('111@g.us', content, { waitMs: 0 })
		expect(results[0]!.ok).toBe(true)
		const wire: any = proto.Message.decode(proto.Message.encode(relayed[0]!.message).finish())
		const inner = wire.groupStatusMessageV2.message
		expect(inner[key] || inner.conversation).toBeTruthy()
		if (key !== 'extendedTextMessage') {
			expect(inner[key].contextInfo.isGroupStatus).toBe(true)
			// group media is encrypted, unlike channel media
			expect(inner[key].mediaKey.length).toBe(32)
		}
	})

	it('reports a refusal, a timeout and a broken answer without throwing', async () => {
		const refused = await channelSock({ tag: 'ack', attrs: { error: '403' } }).dex.sendChannelStatus(CH, { text: 'x' })
		expect(refused).toMatchObject({ ok: false, code: '403' })
		expect(refused.error).toMatch(/refused/)
		const late = await channelSock(new Error('Timed Out')).dex.sendChannelStatus(CH, { text: 'x' })
		expect(late).toMatchObject({ ok: false, timedOut: true })
		const closed = await channelSock(new Error('Connection Closed')).dex.sendChannelStatus(CH, { text: 'x' })
		expect(closed).toMatchObject({ ok: false, timedOut: false, error: 'Connection Closed' })
		expect(readChannelStatusAck({ tag: 'iq', attrs: {} }).ok).toBe(false)
		expect(readChannelStatusAck(undefined).ok).toBe(false)
		expect(readChannelStatusAck({ tag: 'ack', attrs: {} })).toEqual({ ok: true, serverId: undefined })
	})

	it('only goes to channels, only with content a status can hold', async () => {
		const { dex, nodes, sock } = channelSock()
		await expect(dex.sendChannelStatus('111@g.us', { text: 'x' })).rejects.toMatchObject({ output: { statusCode: 400 } })
		await expect(dex.sendChannelStatus(CH, { document: Buffer.from('a'), mimetype: 'application/pdf', fileName: 'a.pdf' } as any)).rejects.toMatchObject({ output: { statusCode: 400 } })
		expect(nodes).toHaveLength(0)
		expect(() => buildChannelStatusMessage({ pollCreationMessage: {} })).toThrow(/only be text/)
		expect(buildChannelStatusMessage({ videoMessage: { gifPlayback: true, contextInfo: { mentionedJid: ['a'] } } })).toMatchObject({ kind: 'gif', message: { videoMessage: { contextInfo: { mentionedJid: ['a'] } } } })
		delete sock.sendNode
		const bare = makeDexHelpers(sock, { debug() {}, info() {}, warn() {}, error() {}, trace() {}, child() {} } as any)
		await expect(bare.sendChannelStatus(CH, { text: 'x' })).rejects.toMatchObject({ output: { statusCode: 501 } })
	})
})
