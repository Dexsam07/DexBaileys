import { jest } from '@jest/globals'
import { EventEmitter } from 'events'
import { makeDexHelpers } from '../../Socket/dex'
import {
	buildButtonsContent,
	buttonLabel,
	buttonsFallbackText,
	chooseWithButtons,
	generateWAMessageContent,
	getButtonReplyId,
	getMessageText,
	listButtonChoices,
	sendButtons,
	toNativeFlowButtons
} from '../../Utils'

const CHAT = '919000000001@s.whatsapp.net'
const MIXED = [
	'Menu',
	{ id: '.ping', text: 'Ping' },
	{ buttonId: '.alive', buttonText: 'Alive' },
	{ copy: 'ABC123', text: 'Copy code' },
	{ url: 'https://example.com', text: 'Site' },
	{ call: '+919000000001', text: 'Call' },
	{ text: 'More', sections: [{ title: 'S', rows: [{ id: '.a', title: 'A' }, { rowId: '.b', title: 'B' }] }] },
	{ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: 'Raw', id: '.raw' }) },
	null,
	{ nothing: true }
] as any[]

const flowReply = (params: any) => ({
	key: { remoteJid: CHAT, id: 'F' + Math.random(), fromMe: false },
	message: { interactiveResponseMessage: { nativeFlowResponseMessage: { name: 'quick_reply', paramsJson: JSON.stringify(params) } } }
})
const textMsg = (body: string) => ({ key: { remoteJid: CHAT, id: 'T' + Math.random(), fromMe: false }, message: { conversation: body } })
const makeSock = (failButtons = false) => {
	const ev = new EventEmitter()
	const sent: any[] = []
	const sendMessage = jest.fn(async (_jid: string, content: any) => {
		if (failButtons && content.nativeFlow) throw new Error('not-acceptable')
		sent.push(content)
		return { key: { id: 'S' + sent.length } } as any
	})
	return { ev, sent, sendMessage }
}

describe('DexBaileys v1.10 easy buttons', () => {
	it('accepts every button shape and drops unusable ones', () => {
		const rows = toNativeFlowButtons(MIXED)
		expect(rows).toHaveLength(8)
		expect(rows[0]).toEqual({ id: 'Menu', text: 'Menu' })
		expect(rows[2]).toMatchObject({ id: '.alive', text: 'Alive' })
		expect(rows.map(buttonLabel)).toEqual(['Menu', 'Ping', 'Alive', 'Copy code', 'Site', 'Call', 'More', 'Raw'])
		expect(toNativeFlowButtons(undefined)).toEqual([])
		expect(toNativeFlowButtons({ id: 1, text: 'one' } as any)).toEqual([{ id: '1', text: 'one', icon: undefined }])
	})

	it('lists the choices and writes a numbered text menu that keeps links and codes', () => {
		const choices = listButtonChoices(MIXED)
		expect(choices.map(c => [c.number, c.kind, c.id])).toEqual([
			[1, 'reply', 'Menu'], [2, 'reply', '.ping'], [3, 'reply', '.alive'], [4, 'copy', undefined], [5, 'url', undefined],
			[6, 'call', undefined], [7, 'row', '.a'], [8, 'row', '.b'], [9, 'reply', '.raw']
		])
		const text = buttonsFallbackText({ title: 'DEMON-MD', text: 'Chuno', footer: 'by Shyam', buttons: MIXED })
		expect(text).toContain('DEMON-MD\n\nChuno')
		expect(text).toContain('2. Ping')
		expect(text).toContain('4. Copy code: ABC123')
		expect(text).toContain('5. Site: https://example.com')
		expect(text).toContain('8. B')
		expect(text.trim().endsWith('by Shyam')).toBe(true)
	})

	it('builds content the library really encodes as a native flow message', async () => {
		const content = buildButtonsContent({ text: 'Hi', title: 'T', footer: 'F', interactiveButtons: MIXED })
		const wa: any = await generateWAMessageContent(content, { upload: (async () => ({})) as any } as any)
		const im = wa.interactiveMessage || wa.viewOnceMessage?.message?.interactiveMessage
		expect(im.body.text).toBe('Hi')
		expect(im.footer.text).toBe('F')
		expect(im.nativeFlowMessage.buttons.map((b: any) => b.name)).toEqual([
			'quick_reply', 'quick_reply', 'quick_reply', 'cta_copy', 'cta_url', 'cta_call', 'single_select', 'quick_reply'
		])
		expect(buildButtonsContent({ text: 'plain', title: 'T' })).toEqual({ text: 'T\n\nplain' })
		expect(buildButtonsContent({ image: 'https://x/y.jpg', caption: 'c', buttons: ['a'] })).toMatchObject({ image: { url: 'https://x/y.jpg' }, caption: 'c' })
	})

	it('sendButtons: buttons, plain, text fallback, and fallback none', async () => {
		const ok = makeSock()
		expect((await sendButtons(ok, CHAT, { text: 'x', buttons: ['a', 'b'] })).sentAs).toBe('buttons')
		expect(ok.sent[0].nativeFlow).toHaveLength(2)
		expect((await sendButtons(ok, CHAT, { text: 'x' })).sentAs).toBe('plain')

		const bad = makeSock(true)
		const res = await sendButtons(bad, CHAT, { text: 'x', buttons: ['a', 'b'], mentions: [CHAT] })
		expect(res.sentAs).toBe('text')
		expect((res.error as Error).message).toBe('not-acceptable')
		expect(bad.sent[0].text).toContain('1. a\n2. b')
		expect(bad.sent[0].mentions).toEqual([CHAT])
		await expect(sendButtons(bad, CHAT, { text: 'x', buttons: ['a'], fallback: 'none' })).rejects.toThrow('not-acceptable')
	})

	it('reads the tapped id from every reply kind', () => {
		expect(getButtonReplyId(flowReply({ id: '.ping' }) as any)).toBe('.ping')
		expect(getButtonReplyId(flowReply({ selectedId: '.x' }) as any)).toBe('.x')
		expect(getMessageText(flowReply({ selected_id: '.y' }).message as any)).toBe('.y')
		expect(getButtonReplyId({ buttonsResponseMessage: { selectedButtonId: 'b1' } } as any)).toBe('b1')
		expect(getButtonReplyId({ listResponseMessage: { singleSelectReply: { selectedRowId: 'r1' } } } as any)).toBe('r1')
		expect(getButtonReplyId(textMsg('hello') as any)).toBeUndefined()
		expect(getButtonReplyId(undefined)).toBeUndefined()
	})

	it('choose: a tap, a number from the text menu, or the label all work; junk is ignored', async () => {
		const buttons = [{ id: '.yes', text: 'Haan' }, { url: 'https://example.com', text: 'Site' }, { id: '.no', text: 'Nahi' }]
		const s1 = makeSock()
		const tap = chooseWithButtons(s1, CHAT, { text: 'Pakka?', buttons }, { timeoutMs: 1000 })
		await new Promise(r => setTimeout(r, 5))
		s1.ev.emit('messages.upsert', { type: 'notify', messages: [textMsg('kya?'), textMsg('2'), flowReply({ id: '.no' })] })
		expect(await tap).toMatchObject({ id: '.no', label: 'Nahi', number: 3, sentAs: 'buttons' })

		const s2 = makeSock(true)
		const num = chooseWithButtons(s2, CHAT, { text: 'Pakka?', buttons }, { timeoutMs: 1000 })
		await new Promise(r => setTimeout(r, 5))
		s2.ev.emit('messages.upsert', { type: 'notify', messages: [textMsg('9'), textMsg('1')] })
		expect(await num).toMatchObject({ id: '.yes', sentAs: 'text' })

		const s3 = makeSock()
		const label = chooseWithButtons(s3, CHAT, { text: 'Pakka?', buttons }, { timeoutMs: 1000 })
		await new Promise(r => setTimeout(r, 5))
		s3.ev.emit('messages.upsert', { type: 'notify', messages: [textMsg(' haan ')] })
		expect((await label)?.id).toBe('.yes')

		expect(await chooseWithButtons(makeSock(), CHAT, { text: 'x', buttons }, { timeoutMs: 20 })).toBeUndefined()
	})

	it('socket has sendButtons, sendInteractiveMessage, choose and getButtonReplyId', async () => {
		const s = makeSock()
		const sock: any = { ...s, user: { id: '919000000099@s.whatsapp.net' }, signalRepository: { lidMapping: { getLIDForPN: async () => null, getPNForLID: async () => null } } }
		const dex: any = makeDexHelpers(sock, { debug() {}, info() {}, warn() {}, error() {}, trace() {}, child() {} } as any)
		expect((await dex.sendButtons(CHAT, { text: 'x', buttons: ['a'] })).sentAs).toBe('buttons')
		expect((await dex.sendInteractiveMessage(CHAT, { text: 'x', interactiveButtons: [{ id: 'a', text: 'A' }] })).sentAs).toBe('buttons')
		expect(typeof dex.choose).toBe('function')
		expect(dex.getButtonReplyId(flowReply({ id: 'z' }))).toBe('z')
	})
})
