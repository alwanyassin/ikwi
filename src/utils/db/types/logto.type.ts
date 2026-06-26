export interface LogtoUser {
  id: string;
  username?: string;
  primaryEmail?: string;
  primaryPhone?: string;
  name?: string;
  avatar?: string;
  customData?: Record<string, unknown>;
  identities?: Record<string, unknown>;
  lastSignInAt?: number;
  createdAt: number;
  updatedAt: number;
  profile?: UserProfile;
  applicationId?: string;
  isSuspended?: boolean;
  hasPassword?: boolean;
}

export interface UserProfile {
  familyName?: string;
  givenName?: string;
  middleName?: string;
  nickname?: string;
  preferredUsername?: string;
  profile?: string;
  picture?: string;
  website?: string;
  email?: string;
  emailVerified?: boolean;
  gender?: string;
  birthdate?: string;
  zoneinfo?: string;
  locale?: string;
  phoneNumber?: string;
  phoneNumberVerified?: boolean;
  address?: {
    formatted?: string;
    streetAddress?: string;
    locality?: string;
    region?: string;
    postalCode?: string;
    country?: string;
  };
  updatedAt?: number;
}

export interface Organization {
  id: string;
  name: string;
  description?: string;
  customData?: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export interface UpdateUserPasswordRequest {
  userId: string;
  password: string;
}

export interface UpdateUserPictureRequest {
  userId: string;
  picture: string;
}

export interface UpdateUserProfileRequest {
  userId: string;
  profile: {
    familyName?: string;
    givenName?: string;
    middleName?: string;
    nickname?: string;
    preferredUsername?: string;
    profile?: string;
    picture?: string;
    website?: string;
    email?: string;
    emailVerified?: boolean;
    gender?: string;
    birthdate?: string;
    zoneinfo?: string;
    locale?: string;
    phoneNumber?: string;
    phoneNumberVerified?: boolean;
    address?: {
      formatted?: string;
      streetAddress?: string;
      locality?: string;
      region?: string;
      postalCode?: string;
      country?: string;
    };
  };
}

export interface CheckUserAuthRequest {
  userId: string;
  resource?: string;
  scopes?: string[];
}

export interface AddUserToOrganizationRequest {
  userId: string;
  organizationId: string;
  organizationRoles?: string[];
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
}

export interface LogtoM2MTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope?: string;
}

export interface ErrorResponse {
  error: string;
  error_description?: string;
  status: number;
}

export interface ApiKeyValidation {
  isValid: boolean;
  message?: string;
}

export interface AuthenticatedContext {
  apiKeyValid: boolean;
  requestId?: string;
}
