import { Membership } from "./member.type";

export enum SubmissionStatus {
    PENDING = "PENDING",
    APPROVED = "APPROVED",
    REJECTED = "REJECTED",
    CANCELED = "CANCELED",
    REVIEW = "REVIEW",
    EDITED = "EDITED"
}

export enum SubmissionType {
    MEMBERSHIP_NEW = "MEMBERSHIP_NEW",
    MEMBERSHIP_RENEWAL = "MEMBERSHIP_RENEWAL",
    DOCUMENT = "DOCUMENT",
    OTHER = "OTHER",
}

export type Submission = {
    id: string;
    status: SubmissionStatus;
    type: SubmissionType;
    createdAt: string;
    updatedAt: string;
    member: {
        id: string;
        name: string;
        email: string;
    };
}

export type SubmissionMembership = Submission & {
    request: Membership
}

export type SubmissionMembershipForm = {
    status: SubmissionStatus;
    type: SubmissionType;
} & {
    request: Membership
}