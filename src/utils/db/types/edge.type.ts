export type Edge = {
    id: string;
    in: string;
    out: string;
}

export type EdgeForActivity = Edge & {
    member: {
        image?: string;
        name: string;
    };
    submission: {
        status: string;
        type: string;
        createdAt: Date;
    }
}