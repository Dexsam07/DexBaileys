import type { Contact } from './Contact.js';
import type { WAMessageAddressingMode } from './Message.js';
export type GroupParticipant = Contact & {
    isAdmin?: boolean;
    isSuperAdmin?: boolean;
    admin?: 'admin' | 'superadmin' | null;
};
export type ParticipantAction = 'add' | 'remove' | 'promote' | 'demote' | 'modify';
export type RequestJoinAction = 'created' | 'revoked' | 'rejected';
export type RequestJoinMethod = 'invite_link' | 'linked_group_join' | 'non_admin_add' | undefined;
export interface GroupMetadata {
    id: string;
    notify?: string;
    /** group uses 'lid' or 'pn' to send messages */
    addressingMode?: WAMessageAddressingMode;
    owner: string | undefined;
    ownerPn?: string | undefined;
    ownerUsername?: string | undefined;
    owner_country_code?: string | undefined;
    subject: string;
    /** group subject owner */
    subjectOwner?: string;
    subjectOwnerPn?: string;
    subjectOwnerUsername?: string;
    /** group subject modification date */
    subjectTime?: number;
    creation?: number;
    desc?: string;
    descOwner?: string;
    descOwnerPn?: string;
    descOwnerUsername?: string;
    descId?: string;
    descTime?: number;
    /** if this group is part of a community, it returns the jid of the community to which it belongs */
    linkedParent?: string;
    /** is set when the group only allows admins to change group settings */
    restrict?: boolean;
    /** is set when the group only allows admins to write messages */
    announce?: boolean;
    /** is set when WhatsApp has suspended this group (members cannot use it until it is restored) */
    suspended?: boolean;
    /**
     * whether members may report messages to the group admins.
     * Undefined when WhatsApp did not send the setting, so "unknown" is not read as "off".
     */
    allowAdminReports?: boolean;
    /** is set when the group also allows members to add participants */
    memberAddMode?: boolean;
    /** Request approval to join the group */
    joinApprovalMode?: boolean;
    /** is this a community */
    isCommunity?: boolean;
    /** is this the announce of a community */
    isCommunityAnnounce?: boolean;
    /** number of group participants */
    size?: number;
    participants: GroupParticipant[];
    ephemeralDuration?: number;
    inviteCode?: string;
    /** the person who added you to group or changed some setting in group */
    author?: string;
    authorPn?: string;
    authorUsername?: string;
}
/**
 * One message that group members reported to the admins.
 * Reporter JIDs may be LIDs or phone-number JIDs, whichever WhatsApp sent.
 */
export interface GroupAdminReport {
    messageId: string;
    /** JID of the member who sent the reported message, when WhatsApp includes it */
    participant?: string;
    reporters: {
        jid: string; /** unix seconds, when WhatsApp includes it */
        timestamp?: number;
    }[];
}
export interface WAGroupCreateResponse {
    status: number;
    gid?: string;
    participants?: [{
        [key: string]: {};
    }];
}
export interface GroupModificationResponse {
    status: number;
    participants?: {
        [key: string]: {};
    };
}
