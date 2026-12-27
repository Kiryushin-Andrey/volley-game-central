import { AxiosError } from 'axios';
import { rostersApi, type Roster } from '../services/api';

export interface RostersState {
  rosters: Roster[];
  isLoading: boolean;
  error: string;
}

export type RostersStateUpdater = (updates: Partial<RostersState>) => void;

export class RostersViewModel {
  constructor(private updateState: RostersStateUpdater) {}

  static getInitialState(): RostersState {
    return { rosters: [], isLoading: true, error: '' };
  }

  async loadRosters(): Promise<void> {
    try {
      this.updateState({ isLoading: true, error: '' });
      const data = await rostersApi.list();
      this.updateState({ rosters: data });
    } catch (err) {
      const errorMessage =
        err instanceof AxiosError && err.response?.data?.error
          ? err.response.data.error
          : err instanceof Error
            ? err.message
            : 'Failed to load rosters';
      this.updateState({ error: errorMessage });
    } finally {
      this.updateState({ isLoading: false });
    }
  }
}
