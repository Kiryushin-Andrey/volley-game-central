export enum PricingMode {
  PER_PARTICIPANT = 'per_participant',
  TOTAL_COST = 'total_cost'
}

export type PlayerLevel = 'beginner' | 'intermediate' | 'advanced';

// Minimal user info used across UI for player dialogs and click handlers
export interface UserPublicInfo {
  id: number;
  displayName: string;
  telegramUsername?: string | null;
  telegramId: string;
  avatarUrl?: string | null;
  blockReason?: string | null;
  phoneNumber?: string | null;
}

export interface LevelAssignmentRecord {
  displayName: string;
}

export interface UserWithPlayerLevel extends UserPublicInfo {
  playerLevel: PlayerLevel | null;
  playerLevelSetBy: LevelAssignmentRecord | null;
}

export interface User {
  id: number;
  telegramId: string;
  displayName: string;
  telegramUsername?: string | null;
  isAdmin: boolean;
  isTc: boolean;
  createdAt: Date | null;
  blockReason?: string | null;
}

export interface CollectorUser {
  id: number;
  displayName: string;
  telegramUsername?: string | null;
  avatarUrl?: string | null;
}

export type GameFormat = 'recreational' | 'positions';

export type GameCategory = 'thursday-5-1' | 'sunday' | 'other';

/**
 * Fields shared by GET /games (list) and GET /games/:id (detail).
 * List does not need detail-only eligibility / confirmed players / collector fields.
 */
export interface GameSummary {
  id: number;
  dateTime: string;
  maxPlayers: number;
  unregisterDeadlineHours: number;
  paymentAmount: number;
  pricingMode: PricingMode;
  fullyPaid: boolean;
  gameFormat: GameFormat;
  readonly: boolean;
  locationName?: string | null;
  locationLink?: string | null;
  tag?: string | null;
  title?: string | null;
  createdAt: Date | null;
  createdById: number;
  /** Roster this game was generated from; null/undefined for manual games. */
  rosterId?: number | null;
  category: GameCategory;
  guestRegistrationOpensAt: string;
  guestRegistrationOpenDays: number;
}

export interface GameRegistration {
  id: number;
  gameId: number;
  userId: number;
  paid: boolean;
  isWaitlist: boolean;
  bringingTheBall: boolean;
  createdAt: Date | null;
  guestName?: string | null;
  user?: UserPublicInfo;
}

/** List row from GET /games — summary plus counts / self-registration status. */
export interface GameWithStats extends GameSummary {
  totalRegisteredCount: number;
  paidCount?: number;         // For past games
  registeredCount?: number;   // For upcoming games within X days
  isUserRegistered: boolean;
  userRegistration?: GameRegistration;
}

/** Detail payload from GET /games/:id — summary plus confirmed players and self-serve gates. */
export interface Game extends GameSummary {
  /** Always present; `null` when no payment collector is set. */
  collectorUser: CollectorUser | null;
  registrations: GameRegistration[];
  isAssignedAdmin: boolean;
  registrationOpenDays: number;
  registrationOpensAt: string;
  canSelfRegister: boolean;
  canRegisterGuest: boolean;
  /** Open spot offers visible to eligible users (any phase). */
  activeSpotOffers?: SpotOfferSummary[];
  /** Caller's open offers (self and/or guests). */
  myOffers?: SpotOfferSummary[];
  /** Positions level restrictions only; not join timing. */
  canAcceptSpotOffer?: boolean;
}

export interface SpotOfferSummary {
  id: number;
  offererUserId: number;
  guestName: string | null;
  offererDisplayName: string | null;
}

// Telegram WebApp types
declare global {
  interface Window {
    Telegram: {
      WebApp: {
        initData: string;
        initDataUnsafe: {
          user?: {
            id: number;
            first_name: string;
            last_name?: string;
            username?: string;
            language_code?: string;
            photo_url?: string;
          };
        };
        ready: () => void;
        expand: () => void;
        close: () => void;
        MainButton: {
          text: string;
          color: string;
          textColor: string;
          isVisible: boolean;
          isActive: boolean;
          show: () => void;
          hide: () => void;
          enable: () => void;
          disable: () => void;
          setText: (text: string) => void;
          onClick: (callback: () => void) => void;
          offClick: (callback: () => void) => void;
        };
        BackButton: {
          isVisible: boolean;
          show: () => void;
          hide: () => void;
          onClick: (callback: () => void) => void;
          offClick: (callback: () => void) => void;
        };
        themeParams: {
          bg_color: string;
          text_color: string;
          hint_color: string;
          link_color: string;
          button_color: string;
          button_text_color: string;
        };
      };
    };
  }
}
