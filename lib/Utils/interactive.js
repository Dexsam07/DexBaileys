/*! DexBaileys v1.15.0 — DEX SHYAM TECH | Shyam Chaudhari | Official library: https://github.com/Dexsam07/DexBaileys */
import { Boom } from '@hapi/boom';
import { proto } from '../../WAProto/index.js';
const has = (obj, key) => obj !== null && typeof obj === 'object' && key in obj && obj[key] !== null && obj[key] !== undefined;
const bad = (message) => new Boom(message, { statusCode: 400 });
/** True when the content asks for buttons, a list, native flow buttons, a carousel or an offer card */
export const hasInteractiveContent = (message) => (has(message, 'buttons') && Array.isArray(message.buttons)) ||
    (has(message, 'sections') && Array.isArray(message.sections)) ||
    (has(message, 'nativeFlow') && Array.isArray(message.nativeFlow)) ||
    (has(message, 'cards') && Array.isArray(message.cards)) ||
    has(message, 'limitedTimeOffer');
/**
 * Check a limited-time offer and return it cleaned up. Throws Boom 400 when
 * the card text is empty or neither a copy code nor a link is given.
 * When both are given, `copyCode` wins and `url` is dropped.
 */
export const validateLimitedTimeOffer = (offer) => {
    const text = typeof offer?.text === 'string' ? offer.text.trim() : '';
    if (!text) {
        throw bad('limitedTimeOffer needs a non-empty text');
    }
    const copyCode = typeof offer.copyCode === 'string' && offer.copyCode.trim() ? offer.copyCode.trim() : undefined;
    const url = !copyCode && typeof offer.url === 'string' && offer.url.trim() ? offer.url.trim() : undefined;
    if (!copyCode && !url) {
        throw bad('limitedTimeOffer needs a copyCode or a url');
    }
    let expirationTime;
    if (offer.expirationTime !== undefined && offer.expirationTime !== null) {
        const ms = offer.expirationTime instanceof Date ? offer.expirationTime.getTime() : Number(offer.expirationTime);
        if (!Number.isFinite(ms) || ms <= 0) {
            throw bad('limitedTimeOffer expirationTime must be a Date or a Unix timestamp in milliseconds');
        }
        expirationTime = ms;
    }
    return { text, copyCode, url, expirationTime };
};
/**
 * The `messageParamsJson` for a native flow message: `{}` normally, or the
 * limited-time offer card when an offer is given.
 *
 * Wire JSON unverified, phone test baki: the `limited_time_offer` key and the
 * `text` / `copy_code` / `url` / `expiration_time` (Unix seconds) field names
 * are the most plausible shape from research, not yet proven on a real phone.
 * A wrong shape fails silently (the card just does not show), so verify with
 * one real message before relying on it.
 */
export const buildMessageParamsJson = (offer) => {
    if (!offer) {
        return JSON.stringify({});
    }
    const clean = validateLimitedTimeOffer(offer);
    const card = { text: clean.text };
    if (clean.copyCode) {
        card.copy_code = clean.copyCode;
    }
    else if (clean.url) {
        card.url = clean.url;
    }
    if (clean.expirationTime) {
        card.expiration_time = Math.floor(clean.expirationTime / 1000);
    }
    return JSON.stringify({ limited_time_offer: card });
};
const normalizeSections = (sections) => sections.map(section => ({
    title: section.title || '',
    rows: (section.rows || []).map(row => ({
        title: row.title,
        description: row.description,
        header: row.header,
        id: row.id ?? row.rowId ?? row.title
    }))
}));
/**
 * Convert the friendly button shapes into WhatsApp native flow buttons.
 * With `limitedTimeOffer`, the offer card rides in `messageParamsJson`
 * (see buildMessageParamsJson; wire JSON unverified, phone test baki).
 * The same card goes to every device: WhatsApp Web may not render it.
 */
export const prepareNativeFlowButtons = (buttons = [], limitedTimeOffer) => ({
    buttons: buttons.map(button => {
        if (has(button, 'name') && has(button, 'buttonParamsJson')) {
            const raw = button;
            return { name: raw.name, buttonParamsJson: raw.buttonParamsJson };
        }
        const b = button;
        const icon = typeof b.icon === 'string' ? b.icon.toUpperCase() : undefined;
        if (has(b, 'id')) {
            return {
                name: 'quick_reply',
                buttonParamsJson: JSON.stringify({ display_text: b.text || 'Click', id: String(b.id), icon })
            };
        }
        if (has(b, 'copy')) {
            return {
                name: 'cta_copy',
                buttonParamsJson: JSON.stringify({ display_text: b.text || 'Copy', copy_code: String(b.copy), icon })
            };
        }
        if (has(b, 'url')) {
            return {
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                    display_text: b.text || 'Open',
                    url: b.url,
                    merchant_url: b.url,
                    webview_interaction: b.useWebview,
                    icon
                })
            };
        }
        if (has(b, 'call')) {
            return {
                name: 'cta_call',
                buttonParamsJson: JSON.stringify({ display_text: b.text || 'Call', phone_number: String(b.call), icon })
            };
        }
        if (has(b, 'sections')) {
            return {
                name: 'single_select',
                buttonParamsJson: JSON.stringify({ title: b.text || 'Select', sections: normalizeSections(b.sections), icon })
            };
        }
        throw bad('Invalid nativeFlow button: give id, url, copy, call, sections or name + buttonParamsJson');
    }),
    messageParamsJson: buildMessageParamsJson(limitedTimeOffer)
});
const pickHeaderMedia = (source, allowDocument) => {
    const kinds = allowDocument ? ['image', 'video', 'document'] : ['image', 'video'];
    const present = kinds.filter(kind => has(source, kind));
    if (present.length > 1) {
        throw bad('Give only one header media (image, video or document)');
    }
    const kind = present[0];
    if (!kind) {
        return undefined;
    }
    const media = { [kind]: source[kind] };
    if (kind === 'document') {
        media.mimetype = source.mimetype || 'application/octet-stream';
        if (source.fileName) {
            media.fileName = source.fileName;
        }
    }
    else if (source.mimetype) {
        media.mimetype = source.mimetype;
    }
    return media;
};
const bodyText = (message) => message.caption ?? message.text ?? '';
const buildButtonsMessage = async (message, options, prepareMedia) => {
    if (!message.buttons.length) {
        throw bad('buttons cannot be empty');
    }
    const { ButtonsMessage } = proto.Message;
    const buttonsMessage = {
        buttons: message.buttons.map(button => {
            const b = button;
            if (has(b, 'sections')) {
                return {
                    type: ButtonsMessage.Button.Type.NATIVE_FLOW,
                    nativeFlowInfo: {
                        name: 'single_select',
                        paramsJson: JSON.stringify({ title: b.text, sections: normalizeSections(b.sections) })
                    }
                };
            }
            if (has(b, 'name')) {
                return {
                    type: ButtonsMessage.Button.Type.NATIVE_FLOW,
                    nativeFlowInfo: { name: b.name, paramsJson: b.paramsJson }
                };
            }
            if (!has(b, 'id') || !has(b, 'text')) {
                throw bad('Each button needs id and text');
            }
            return {
                buttonId: String(b.id),
                buttonText: { displayText: String(b.text) },
                type: ButtonsMessage.Button.Type.RESPONSE
            };
        }),
        contentText: bodyText(message),
        headerType: ButtonsMessage.HeaderType.EMPTY
    };
    const media = pickHeaderMedia(message, true);
    if (media) {
        const prepared = await prepareMedia(media, options);
        if (prepared.imageMessage) {
            buttonsMessage.imageMessage = prepared.imageMessage;
            buttonsMessage.headerType = ButtonsMessage.HeaderType.IMAGE;
        }
        else if (prepared.videoMessage) {
            buttonsMessage.videoMessage = prepared.videoMessage;
            buttonsMessage.headerType = ButtonsMessage.HeaderType.VIDEO;
        }
        else if (prepared.documentMessage) {
            buttonsMessage.documentMessage = prepared.documentMessage;
            buttonsMessage.headerType = ButtonsMessage.HeaderType.DOCUMENT;
        }
    }
    if (message.footer) {
        buttonsMessage.footerText = message.footer;
    }
    return { buttonsMessage };
};
const buildListMessage = (message) => {
    if (!message.sections.length) {
        throw bad('sections cannot be empty');
    }
    if (!message.buttonText) {
        throw bad('buttonText is required for a list message');
    }
    return {
        listMessage: {
            title: message.title,
            description: message.text ?? '',
            buttonText: message.buttonText,
            footerText: message.footer,
            listType: proto.Message.ListMessage.ListType.SINGLE_SELECT,
            sections: message.sections.map(section => ({
                title: section.title || '',
                rows: (section.rows || []).map(row => ({
                    title: row.title,
                    description: row.description,
                    rowId: row.rowId ?? row.id ?? row.title
                }))
            }))
        }
    };
};
const buildHeader = async (source, media, options, prepareMedia) => {
    if (!media) {
        if (!source.title && !source.subtitle) {
            return undefined;
        }
        return { title: source.title || '', subtitle: source.subtitle || '', hasMediaAttachment: false };
    }
    const prepared = await prepareMedia(media, options);
    const header = {
        title: source.title || '',
        subtitle: source.subtitle || '',
        hasMediaAttachment: true
    };
    if (prepared.imageMessage) {
        header.imageMessage = prepared.imageMessage;
    }
    else if (prepared.videoMessage) {
        header.videoMessage = prepared.videoMessage;
    }
    else if (prepared.documentMessage) {
        header.documentMessage = prepared.documentMessage;
    }
    else {
        throw bad('Invalid media type for interactive header');
    }
    return header;
};
const buildNativeFlowMessage = async (message, options, prepareMedia) => {
    const interactiveMessage = {
        body: { text: bodyText(message) },
        nativeFlowMessage: prepareNativeFlowButtons(message.nativeFlow || [], message.limitedTimeOffer)
    };
    const header = await buildHeader(message, pickHeaderMedia(message, true), options, prepareMedia);
    if (header) {
        interactiveMessage.header = header;
    }
    if (message.footer) {
        interactiveMessage.footer = { text: message.footer };
    }
    return { interactiveMessage };
};
const buildCarouselMessage = async (message, options, prepareMedia) => {
    if (!message.cards.length) {
        throw bad('cards cannot be empty');
    }
    const cards = await Promise.all(message.cards.map(async (card, index) => {
        const media = pickHeaderMedia(card, false);
        if (!media) {
            throw bad(`Carousel card ${index + 1} needs an image or a video`);
        }
        const built = {
            header: await buildHeader(card, media, options, prepareMedia),
            body: { text: card.caption ?? '' },
            nativeFlowMessage: prepareNativeFlowButtons(card.nativeFlow || [], card.limitedTimeOffer)
        };
        if (card.footer) {
            built.footer = { text: card.footer };
        }
        return built;
    }));
    const interactiveMessage = {
        body: { text: message.text ?? '' },
        carouselMessage: { cards, messageVersion: 1 }
    };
    if (message.footer) {
        interactiveMessage.footer = { text: message.footer };
    }
    return { interactiveMessage };
};
/**
 * Build the WhatsApp message for buttons / list / native flow / carousel content.
 * `prepareMedia` is injected so this file does not import the media pipeline directly.
 */
export const generateInteractiveContent = async (message, options, prepareMedia) => {
    if (has(message, 'cards')) {
        return buildCarouselMessage(message, options, prepareMedia);
    }
    if (has(message, 'nativeFlow') || has(message, 'limitedTimeOffer')) {
        return buildNativeFlowMessage(message, options, prepareMedia);
    }
    if (has(message, 'buttons')) {
        return buildButtonsMessage(message, options, prepareMedia);
    }
    return buildListMessage(message);
};
/** Interactive messages are only rendered by WhatsApp when the stanza carries a `biz` node */
export const shouldIncludeBizBinaryNode = (message) => !!(message?.buttonsMessage ||
    message?.listMessage ||
    message?.templateMessage ||
    message?.interactiveMessage?.nativeFlowMessage ||
    message?.interactiveMessage?.carouselMessage);
