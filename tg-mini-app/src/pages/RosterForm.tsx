import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { BackButton } from '@twa-dev/sdk/react';
import WebApp from '@twa-dev/sdk';
import { useAuthenticatedUser } from '../hooks/useAuthenticatedUser';
import { isGlobalAdmin, isTcOnly } from '../utils/userRoles';
import { isTelegramApp } from '../utils/telegram';
import { DAYS_OF_WEEK } from '../utils/constants';
import { PricingMode } from '../types';
import { UserSearchInput } from '../components/UserSearchInput';
import LoadingSpinner from '../components/LoadingSpinner';
import { FaCog } from 'react-icons/fa';
import { RosterFormViewModel, type RosterFormState } from '../viewmodels/RosterFormViewModel';
import DatePicker from 'react-datepicker';
import { registerLocale } from 'react-datepicker';
import { enGB } from 'date-fns/locale/en-GB';
import 'react-datepicker/dist/react-datepicker.css';
import '../styles/datepicker-fixes.scss';
import '../styles/gameForm.scss';
import './RosterForm.scss';

// Register the locale with Monday as first day of week
registerLocale('en-GB', enGB);

// Date pickers display dd/MM/yyyy (European) but state/API use ISO
// yyyy-mm-dd, converted here without timezone shifts.
const isoToDate = (iso: string): Date | undefined => {
  if (!iso) return undefined;
  const [year, month, day] = iso.split('-').map(Number);
  return year && month && day ? new Date(year, month - 1, day) : undefined;
};
const dateToIso = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const RosterForm: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const rosterId = id ? parseInt(id, 10) : null;
  const navigate = useNavigate();
  const { user } = useAuthenticatedUser();
  const inTelegram = isTelegramApp();
  const [state, setState] = useState<RosterFormState>(RosterFormViewModel.getInitialState());
  const stateRef = useRef(state);
  stateRef.current = state;

  const updateState = useCallback((updates: Partial<RosterFormState>) => {
    setState((prev) => ({ ...prev, ...updates }));
  }, []);
  const viewModel = useMemo(
    () => new RosterFormViewModel(updateState, () => stateRef.current),
    [updateState],
  );

  useEffect(() => {
    if (user && !isGlobalAdmin(user)) {
      navigate(isTcOnly(user) ? '/player-levels' : '/');
    }
  }, [user, navigate]);

  useEffect(() => {
    if (rosterId != null && !Number.isNaN(rosterId)) {
      viewModel.loadRoster(rosterId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rosterId]);

  // Must stay above the early returns below: hooks must run on every render.
  const handleBack = useCallback(() => {
    // Pop back to the previous entry instead of pushing '/rosters':
    // pushing would leave /rosters/new on the stack, so Rosters' own
    // BackButton (navigate(-1)) would return to the form, looping forever.
    // Fall back to the list when there is no previous in-app entry.
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/rosters', { replace: true });
    }
  }, [navigate]);

  const handleDelete = useCallback(async () => {
    if (rosterId == null) {
      return;
    }
    const confirmed = inTelegram
      ? await new Promise<boolean>((resolve) =>
          WebApp.showConfirm('Are you sure you want to delete this roster? Future generated games will be removed.', resolve),
        )
      : window.confirm('Are you sure you want to delete this roster? Future generated games will be removed.');
    if (!confirmed) {
      return;
    }
    await viewModel.deleteRoster(rosterId, () => navigate('/rosters', { replace: true }));
  }, [inTelegram, navigate, rosterId, viewModel]);

  if (user && !isGlobalAdmin(user)) {
    return null;
  }
  if (rosterId != null && state.isInitialLoading) {
    return <LoadingSpinner />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Replace the form entry so Back does not return to the stale form.
    await viewModel.submit(state, rosterId, () => navigate('/rosters', { replace: true }));
  };

  return (
    <div className="roster-form-container game-form-container">
      {inTelegram && <BackButton onClick={handleBack} />}
      <h1>{rosterId != null ? 'Edit Roster' : 'New Roster'}</h1>

      {state.error && <div className="error-message">{state.error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label htmlFor="dayOfWeek">Day of week</label>
          <select
            id="dayOfWeek"
            value={state.dayOfWeek}
            onChange={(e) => viewModel.setField('dayOfWeek', parseInt(e.target.value, 10))}
            disabled={state.isSaving}
          >
            {DAYS_OF_WEEK.map((day, index) => (
              <option key={index} value={index}>{day}</option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label htmlFor="timeOfDay">Time of day</label>
          <input
            type="time"
            id="timeOfDay"
            value={state.timeOfDay}
            onChange={(e) => viewModel.setField('timeOfDay', e.target.value)}
            disabled={state.isSaving}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="startDate">Start date</label>
          <DatePicker
            id="startDate"
            selected={isoToDate(state.startDate)}
            onChange={(date) => date && viewModel.setField('startDate', dateToIso(date))}
            dateFormat="dd/MM/yyyy"
            placeholderText="dd/mm/yyyy"
            className="datepicker-input"
            calendarClassName="datepicker-calendar"
            locale="en-GB"
            disabled={state.isSaving}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="endDate">End date</label>
          <DatePicker
            id="endDate"
            selected={isoToDate(state.endDate)}
            onChange={(date) => date && viewModel.setField('endDate', dateToIso(date))}
            dateFormat="dd/MM/yyyy"
            placeholderText="dd/mm/yyyy"
            className="datepicker-input"
            calendarClassName="datepicker-calendar"
            locale="en-GB"
            disabled={state.isSaving}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="newExceptionDate">Exception dates</label>
          <div className="exception-row">
            <DatePicker
              id="newExceptionDate"
              selected={isoToDate(state.newExceptionDate)}
              onChange={(date) => viewModel.setField('newExceptionDate', date ? dateToIso(date) : '')}
              dateFormat="dd/MM/yyyy"
              placeholderText="dd/mm/yyyy"
              className="datepicker-input"
              calendarClassName="datepicker-calendar"
              locale="en-GB"
              disabled={state.isSaving}
            />
            <button type="button" className="btn btn-small btn-secondary" onClick={() => viewModel.addExceptionDate()} disabled={state.isSaving}>
              Add
            </button>
          </div>
          {state.exceptionDates.length > 0 && (
            <ul className="exception-list">
              {state.exceptionDates.map((date) => (
                <li key={date} className="exception-item">
                  <span>{date}</span>
                  <button type="button" aria-label={`Remove exception ${date}`} onClick={() => viewModel.removeExceptionDate(date)} disabled={state.isSaving}>×</button>
                </li>
              ))}
            </ul>
          )}
          <div className="field-description">Dates on which no game is generated for this roster.</div>
        </div>

        <div className="form-group">
          <label htmlFor="gameFormat">Game format</label>
          <select
            id="gameFormat"
            value={state.gameFormat}
            onChange={(e) => viewModel.setField('gameFormat', e.target.value as 'recreational' | 'positions')}
            disabled={state.isSaving}
          >
            <option value="recreational">Recreational</option>
            <option value="positions">Positions</option>
          </select>
        </div>

        <div className="form-group">
          <label htmlFor="maxPlayers">Maximum players</label>
          <input
            type="number"
            id="maxPlayers"
            value={state.maxPlayers}
            onChange={(e) => viewModel.setField('maxPlayers', parseInt(e.target.value, 10) || 0)}
            min={2}
            max={100}
            disabled={state.isSaving}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="unregisterDeadlineHours">Unregister deadline (hours before game)</label>
          <input
            type="number"
            id="unregisterDeadlineHours"
            value={state.unregisterDeadlineHours}
            onChange={(e) => viewModel.setField('unregisterDeadlineHours', parseInt(e.target.value, 10) || 0)}
            min={0}
            disabled={state.isSaving}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="pricingMode">Pricing mode</label>
          <select
            id="pricingMode"
            value={state.pricingMode}
            onChange={(e) => viewModel.setField('pricingMode', e.target.value as PricingMode)}
            disabled={state.isSaving}
          >
            <option value={PricingMode.PER_PARTICIPANT}>Per participant</option>
            <option value={PricingMode.TOTAL_COST}>Total cost</option>
          </select>
        </div>

        <div className="form-group">
          <label htmlFor="paymentAmount">
            {state.pricingMode === PricingMode.PER_PARTICIPANT ? 'Cost per participant (€):' : 'Total game cost (€):'}
          </label>
          <input
            type="number"
            id="paymentAmount"
            value={state.paymentAmountDisplay}
            onChange={(e) => viewModel.handlePaymentAmountChange(e.target.value)}
            step="0.01"
            min="0"
            disabled={state.isSaving}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="locationName">Location name</label>
          <input
            type="text"
            id="locationName"
            value={state.locationName}
            onChange={(e) => viewModel.setField('locationName', e.target.value)}
            placeholder="e.g. Victoria Park, Amsterdam"
            disabled={state.isSaving}
          />
        </div>

        <div className="form-group">
          <label htmlFor="locationLink">Location link (Maps URL)</label>
          <input
            type="url"
            id="locationLink"
            value={state.locationLink}
            onChange={(e) => viewModel.setField('locationLink', e.target.value)}
            placeholder="Paste a Google/Apple Maps link (optional)"
            disabled={state.isSaving}
          />
        </div>

        <div className="form-group">
          <label htmlFor="title">Game title (optional)</label>
          <input
            type="text"
            id="title"
            value={state.title}
            onChange={(e) => viewModel.setField('title', e.target.value)}
            placeholder="e.g. Tournament Final, Friendly Match"
            maxLength={255}
            disabled={state.isSaving}
          />
        </div>

        <div className="form-group">
          <label>Game administrators</label>
          <UserSearchInput
            onSelectUser={() => undefined}
            onSelectUserInfo={(selected) => viewModel.addAdministrator(selected)}
            onCancel={() => undefined}
            disabled={state.isSaving}
            placeholder="Search users to add as administrators..."
          />
          {state.administrators.length > 0 && (
            <ul className="administrator-list">
              {state.administrators.map((admin) => (
                <li key={admin.userId} className="administrator-item">
                  <span className="administrator-name">{admin.displayName}</span>
                  <Link
                    to={`/bunq-settings/user/${admin.userId}`}
                    className="btn btn-small btn-secondary bunq-settings-button"
                    title="Configure Bunq settings"
                    aria-label={`Bunq settings for ${admin.displayName}`}
                  >
                    <FaCog />
                  </Link>
                  <button type="button" aria-label={`Remove ${admin.displayName}`} onClick={() => viewModel.removeAdministrator(admin.userId)} disabled={state.isSaving}>×</button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="button-group">
          {rosterId != null && (
            <button type="button" className="delete-button" onClick={handleDelete} disabled={state.isSaving}>
              Delete
            </button>
          )}
          <button type="button" className="cancel-button" onClick={handleBack} disabled={state.isSaving}>
            Cancel
          </button>
          <button type="submit" className="submit-button" disabled={state.isSaving}>
            {state.isSaving ? 'Saving...' : rosterId != null ? 'Save Roster' : 'Create Roster'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default RosterForm;
