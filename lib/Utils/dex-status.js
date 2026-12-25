/*! DexBaileys v1.15.1 — DEX SHYAM TECH | Shyam Chaudhari | Official library: https://github.com/Dexsam07/DexBaileys */
import { WAMessageStatus } from '../Types/index.js';
/**
 * After a send, wait a short time for WhatsApp to refuse the message.
 * WhatsApp answers a refused message with an error code; a message that is accepted gets no such answer,
 * so "not refused inside the wait" is the best a client can know.
 */
export const waitForSendResult = (ev, messageId, timeoutMs = 4000) => new Promise(resolve => {
    const finish = (result) => {
        clearTimeout(timer);
        ev.off('messages.update', onUpdate);
        resolve(result);
    };
    const onUpdate = (updates) => {
        for (const item of updates || []) {
            if (item?.key?.id !== messageId || item.update?.status !== WAMessageStatus.ERROR)
                continue;
            finish({ refused: true, code: String(item.update.messageStubParameters?.[0] ?? 'unknown') });
            return;
        }
    };
    const timer = setTimeout(() => finish({ refused: false }), Math.max(0, timeoutMs));
    ev.on('messages.update', onUpdate);
});
/**
 * Check from the group's own data whether a status can be posted there.
 * `isMe` says whether a participant is the logged-in account.
 */
export const groupStatusBlock = async (metadata, isMe) => {
    let me;
    for (const participant of metadata.participants || []) {
        if (await isMe(participant)) {
            me = participant;
            break;
        }
    }
    if (!me)
        return 'not-member';
    // the parent of a community holds no chat of its own
    if (metadata.isCommunity && !metadata.isCommunityAnnounce)
        return 'community-parent';
    if (metadata.announce && !me.admin)
        return 'admin-only';
    return undefined;
};
const BLOCK_TEXT = {
    'not-member': 'this account is not a member of the group',
    'admin-only': 'only admins can send in this group and this account is not an admin',
    'community-parent': 'this is the parent of a community, it has no chat to post in',
    refused: 'WhatsApp refused the status',
    'send-failed': 'the status could not be sent'
};
/** one plain sentence for a result, ready to show to the bot owner */
export const describeGroupStatusResult = (result) => {
    const name = result.subject || result.jid;
    if (result.ok)
        return `${name}: sent`;
    const why = result.reason ? BLOCK_TEXT[result.reason] : 'failed';
    const extra = result.code ? ` (code ${result.code})` : result.error ? ` (${result.error})` : '';
    return `${name}: ${why}${extra}`;
};
// ---------------------------------------------------------------------------
// Channel status: the 24-hour status on a WhatsApp channel
// ---------------------------------------------------------------------------
/** StatusAttribution type for a status that belongs to a channel */
export const NEWSLETTER_STATUS_ATTRIBUTION = 9;
const CHANNEL_STATUS_KEYS = ['extendedTextMessage', 'imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage'];
/**
 * Mark ready message content as a channel status and say what kind it is.
 * Only text, photo, video, audio / voice note and sticker can be a channel status.
 */
export const buildChannelStatusMessage = (inner) => {
    const content = { ...inner };
    if (typeof content.conversation === 'string' && !content.extendedTextMessage) {
        content.extendedTextMessage = { text: content.conversation };
        delete content.conversation;
    }
    const key = CHANNEL_STATUS_KEYS.find(name => content[name]);
    if (!key)
        throw new Error('a channel status can only be text, a photo, a video, audio or a sticker');
    content[key] = {
        ...content[key],
        contextInfo: {
            ...(content[key].contextInfo || {}),
            statusAttributions: [{ type: NEWSLETTER_STATUS_ATTRIBUTION }],
            featureEligibilities: { canBeReshared: true }
        }
    };
    const kind = key === 'extendedTextMessage'
        ? 'text'
        : key === 'imageMessage'
            ? 'image'
            : key === 'videoMessage'
                ? content[key].gifPlayback
                    ? 'gif'
                    : 'video'
                : key === 'audioMessage'
                    ? content[key].ptt
                        ? 'ptt'
                        : 'audio'
                    : 'sticker';
    return { message: content, kind };
};
/** The stanza WhatsApp expects for a channel status */
export const buildChannelStatusNode = (jid, id, kind, bytes) => ({
    tag: 'status',
    attrs: { to: jid, id, type: kind === 'text' ? 'text' : 'media' },
    content: [{ tag: 'plaintext', attrs: (kind === 'text' ? {} : { mediatype: kind }), content: bytes }]
});
/** Read WhatsApp's answer to a channel status */
export const readChannelStatusAck = (ack) => {
    if (!ack || ack.tag !== 'ack')
        return { ok: false, error: 'WhatsApp sent an answer that is not an ack' };
    const error = ack.attrs?.error;
    if (error !== undefined && error !== null && error !== '') {
        return { ok: false, code: String(error), error: `WhatsApp refused the channel status (code ${error})` };
    }
    return { ok: true, serverId: ack.attrs?.server_id || undefined };
};
