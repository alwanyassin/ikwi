export interface Member {
    id: string;
    name: string;
    email: string;
    image?: string | null | undefined;
    bio?: string;
    gender: string;
    membershipId?: string;
    instagram?: string;
    youtube?: string;
    facebook?: string;
    twitter?: string;
    linkedin?: string;
    tiktok?: string;
    accounts: { providerId: string }[];
    _count: {
        notifications: number
    };
}

export type MemberWithMembership = Member & {
    membership: Membership;
}

export type MemberWithMembershipForm = Member & {
    membership: Membership;
}

export type Membership = {
    name: string;
    address: string;
    entityId: string;
    birthDate: string;
    gender: string;
    phone: string;
    email: string;
    education: string;
    profession: string;
    province: string;
    city: string;
    district: string;
    village: string;
    postalCode: string;
    status: string | null;
    start: string | null;
    end: string | null;
    company: {
        name: string;
        address: string;
        phone: string;
        email: string;
        website: string;
        type: string;
        description: string;
        logo: string;
    };
    attachments: {
        id: string;
        name: string;
        url: string;
    }[];
}