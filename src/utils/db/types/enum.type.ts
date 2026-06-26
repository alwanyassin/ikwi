export enum Record {
  USER = "user",
  NOTIFICATION = "notification",
  MEDIA = "media",
  ARTICLE = "article",
  INVOICE = "invoice",
  PAYMENT = "payment",
  HISTORY = "history",
  COMMENT = "comment",
  VIDEO = "video",
  MEMBER = "member"
}

export enum ValidationStatus {
  REVIEW = "REVIEW",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
}

export enum CommentStatus {
  PENDING = "PENDING",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
  SPAM = "SPAM",
  REPORT = "REPORT",
  DELETE = "DELETE",
}

export enum ArticleStatus {
  DRAFT = "DRAFT",
  PENDING = "PENDING",
  REVIEW = "REVIEW",
  REJECTED = "REJECTED",
  APPROVED = "APPROVED",
  DELETED = "DELETED",
  PUBLISHED = "PUBLISHED",
  EDITED = "EDITED",
}

export enum NotificationType {
  COMMENT = "COMMENT",
  REACTION = "REACTION",
  FOLLOW = "FOLLOW",
  MENTION = "MENTION",
  REPLY = "REPLY",
  LIKE = "LIKE",
  SYSTEM = "SYSTEM",
  ARTICLE = "ARTICLE",
  ALERT = "ALERT",
  SOCIAL = "SOCIAL",
}

export enum Priority {
  LOW = "LOW",
  MEDIUM = "MEDIUM",
  HIGH = "HIGH",
}
