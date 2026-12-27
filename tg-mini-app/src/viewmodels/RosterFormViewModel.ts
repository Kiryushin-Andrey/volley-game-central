import { AxiosError } from 'axios';
import { PricingMode } from '../types';
import type { UserPublicInfo } from '../types';
import { centsToEuroString, eurosToCents } from '../utils/currencyUtils';
import { rostersApi, type Roster, type RosterInput } from '../services/api';

export interface SelectedAdministrator {
  userId: number;
  displayName: string;
  avatarUrl: string | null;
}

export interface RosterFormState {
  isInitialLoading: boolean;
  isSaving: boolean;
  error: string;
  dayOfWeek: number;
  timeOfDay: string;
  startDate: string;
  endDate: string;
  exceptionDates: string[];
  newExceptionDate: string;
  gameFormat: 'recreational' | 'positions';
  maxPlayers: number;
  unregisterDeadlineHours: number;
  pricingMode: PricingMode;
  paymentAmountDisplay: string;
  locationName: string;
  locationLink: string;
  title: string;
  administrators: SelectedAdministrator[];
}

export type RosterFormStateUpdater = (updates: Partial<RosterFormState>) => void;

function todayIso(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export class RosterFormViewModel {
  constructor(
    private updateState: RosterFormStateUpdater,
    private getState: () => RosterFormState,
  ) {}

  static getInitialState(): RosterFormState {
    const start = todayIso();
    const endDate = new Date();
    endDate.setMonth(endDate.getMonth() + 3);
    const end = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;
    return {
      isInitialLoading: false,
      isSaving: false,
      error: '',
      dayOfWeek: 0,
      timeOfDay: '20:00',
      startDate: start,
      endDate: end,
      exceptionDates: [],
      newExceptionDate: '',
      gameFormat: 'recreational',
      maxPlayers: 10,
      unregisterDeadlineHours: 5,
      pricingMode: PricingMode.PER_PARTICIPANT,
      paymentAmountDisplay: centsToEuroString(500),
      locationName: '',
      locationLink: '',
      title: '',
      administrators: [],
    };
  }

  static fromRoster(roster: Roster): RosterFormState {
    return {
      ...RosterFormViewModel.getInitialState(),
      isInitialLoading: false,
      dayOfWeek: roster.dayOfWeek,
      timeOfDay: roster.timeOfDay,
      startDate: roster.startDate,
      endDate: roster.endDate,
      exceptionDates: [...roster.exceptionDates],
      gameFormat: roster.gameFormat,
      maxPlayers: roster.maxPlayers,
      unregisterDeadlineHours: roster.unregisterDeadlineHours,
      pricingMode: roster.pricingMode,
      paymentAmountDisplay: centsToEuroString(roster.paymentAmount),
      locationName: roster.locationName ?? '',
      locationLink: roster.locationLink ?? '',
      title: roster.title ?? '',
      administrators: roster.administrators.map((a) => ({
        userId: a.userId,
        displayName: a.user.displayName,
        avatarUrl: a.user.avatarUrl ?? null,
      })),
    };
  }

  async loadRoster(id: number): Promise<void> {
    try {
      this.updateState({ isInitialLoading: true, error: '' });
      const roster = await rostersApi.get(id);
      this.updateState(RosterFormViewModel.fromRoster(roster));
    } catch (err) {
      this.updateState({ error: err instanceof Error ? err.message : 'Failed to load roster' });
    } finally {
      this.updateState({ isInitialLoading: false });
    }
  }

  setField<K extends keyof RosterFormState>(field: K, value: RosterFormState[K]): void {
    this.updateState({ [field]: value } as Partial<RosterFormState>);
  }

  handlePaymentAmountChange(value: string): void {
    this.updateState({ paymentAmountDisplay: value });
  }

  addExceptionDate(): void {
    const prev = this.getState();
    if (!prev.newExceptionDate) {
      this.updateState({ error: 'Pick an exception date first.' });
      return;
    }
    if (prev.exceptionDates.includes(prev.newExceptionDate)) {
      this.updateState({ error: 'That exception date is already added.' });
      return;
    }
    this.updateState({
      exceptionDates: [...prev.exceptionDates, prev.newExceptionDate].sort(),
      newExceptionDate: '',
      error: '',
    });
  }

  removeExceptionDate(date: string): void {
    this.updateState({
      exceptionDates: this.getState().exceptionDates.filter((d) => d !== date),
    });
  }

  addAdministrator(user: UserPublicInfo): void {
    if (this.getState().administrators.some((a) => a.userId === user.id)) {
      this.updateState({ error: `${user.displayName} is already an administrator for this roster.` });
      return;
    }
    this.updateState({
      administrators: [
        ...this.getState().administrators,
        { userId: user.id, displayName: user.displayName, avatarUrl: user.avatarUrl ?? null },
      ],
      error: '',
    });
  }

  removeAdministrator(userId: number): void {
    this.updateState({
      administrators: this.getState().administrators.filter((a) => a.userId !== userId),
    });
  }

  buildInput(state: RosterFormState): RosterInput {
    return {
      dayOfWeek: state.dayOfWeek,
      timeOfDay: state.timeOfDay,
      startDate: state.startDate,
      endDate: state.endDate,
      gameFormat: state.gameFormat,
      maxPlayers: state.maxPlayers,
      unregisterDeadlineHours: state.unregisterDeadlineHours,
      paymentAmount: eurosToCents(state.paymentAmountDisplay || '0'),
      pricingMode: state.pricingMode,
      locationName: state.locationName || null,
      locationLink: state.locationLink || null,
      title: state.title || null,
      exceptionDates: [...state.exceptionDates].sort(),
      administratorUserIds: state.administrators.map((a) => a.userId),
    };
  }

  async deleteRoster(rosterId: number, onSuccess: () => void): Promise<void> {
    try {
      this.updateState({ isSaving: true, error: '' });
      await rostersApi.delete(rosterId);
      onSuccess();
    } catch (err) {
      const errorMessage =
        err instanceof AxiosError && err.response?.data?.error
          ? err.response.data.error
          : err instanceof Error
            ? err.message
            : 'Failed to delete roster';
      this.updateState({ error: errorMessage });
    } finally {
      this.updateState({ isSaving: false });
    }
  }

  async submit(state: RosterFormState, rosterId: number | null, onSuccess: () => void): Promise<void> {
    try {
      this.updateState({ isSaving: true, error: '' });
      if (rosterId == null) {
        await rostersApi.create(this.buildInput(state));
      } else {
        await rostersApi.update(rosterId, this.buildInput(state));
      }
      onSuccess();
    } catch (err) {
      const errorMessage =
        err instanceof AxiosError && err.response?.data?.error
          ? err.response.data.error
          : err instanceof Error
            ? err.message
            : 'Failed to save roster';
      this.updateState({ error: errorMessage });
    } finally {
      this.updateState({ isSaving: false });
    }
  }
}
