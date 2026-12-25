import { proto } from '../../WAProto/index.js';
import { type BinaryNode } from './types.js';
export declare const getBinaryNodeChildren: (node: BinaryNode | undefined, childTag: string) => BinaryNode[];
export declare const getBinaryNodeChild: (node: BinaryNode | undefined, childTag: string) => BinaryNode | undefined;
export declare const getAllBinaryNodeChildren: ({ content }: BinaryNode) => BinaryNode[];
export declare const getBinaryNodeChildBuffer: (node: BinaryNode | undefined, childTag: string) => Uint8Array<ArrayBufferLike> | Buffer<ArrayBufferLike> | undefined;
export declare const getBinaryNodeChildString: (node: BinaryNode | undefined, childTag: string) => string | undefined;
export declare const getBinaryNodeChildUInt: (node: BinaryNode, childTag: string, length: number) => number | undefined;
export declare const assertNodeErrorFree: (node: BinaryNode) => void;
export declare const reduceBinaryNodeToDictionary: (node: BinaryNode, tag: string) => {
    [_: string]: string;
};
export declare const getBinaryNodeMessages: ({ content }: BinaryNode) => proto.WebMessageInfo[];
export declare function binaryNodeToString(node: BinaryNode | BinaryNode['content'], i?: number): string;
/**
 * The `biz` child node WhatsApp expects on a message stanza that carries
 * buttons, a list or native flow buttons. Without it the receiving client
 * drops the interactive part of the message.
 */
export declare const getBizBinaryNode: (message: proto.IMessage) => BinaryNode;
/**
 * Repair the `biz` node a caller supplied through `additionalNodes` so an
 * interactive message always carries the shape current WhatsApp clients
 * render and make tappable: `interactive[type=native_flow v=1]` wrapping
 * `native_flow[v=9 name=mixed]` (special flows keep their own name).
 * Older button helper packages attach their own `biz` node; when its
 * `native_flow` version/name is missing or stale the phone shows the
 * buttons but taps do nothing, and the auto-added node used to be skipped
 * just because a `biz` node was already present. Extra children the caller
 * added (for example a `bot` node) are preserved.
 */
export declare const normalizeBizBinaryNode: (message: proto.IMessage, additionalNodes?: BinaryNode[]) => BinaryNode[];
