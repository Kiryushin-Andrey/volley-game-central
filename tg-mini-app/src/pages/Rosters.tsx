import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BackButton } from '@twa-dev/sdk/react';
import { useAuthenticatedUser } from '../hooks/useAuthenticatedUser';
import { isGlobalAdmin, isTcOnly } from '../utils/userRoles';
import { isTelegramApp } from '../utils/telegram';
import { DAYS_OF_WEEK } from '../utils/constants';
import { isPositionsGame } from '../utils/gameFormat';
import { resolveLocationLink } from '../utils/locationUtils';
import { RostersViewModel, type RostersState } from '../viewmodels/RostersViewModel';
import './Rosters.scss';

const Rosters: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuthenticatedUser();
  const inTelegram = isTelegramApp();
  const [state, setState] = useState<RostersState>(RostersViewModel.getInitialState());

  const updateState = useCallback((updates: Partial<RostersState>) => {
    setState((prev) => ({ ...prev, ...updates }));
  }, []);
  const viewModelRef = useRef<RostersViewModel | null>(null);
  if (!viewModelRef.current) {
    viewModelRef.current = new RostersViewModel(updateState);
  }
  const viewModel = viewModelRef.current;

  useEffect(() => {
    if (user && !isGlobalAdmin(user)) {
      navigate(isTcOnly(user) ? '/player-levels' : '/');
    }
  }, [user, navigate]);

  useEffect(() => {
    viewModel.loadRosters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (user && !isGlobalAdmin(user)) {
    return null;
  }

  return (
    <div className="rosters">
      <div className="rosters-header">
        {inTelegram && <BackButton onClick={() => navigate(-1)} />}
        <h1>Rosters</h1>
      </div>

      {state.error && <div className="error-message">{state.error}</div>}

      {state.isLoading ? (
        <div className="loading">Loading...</div>
      ) : state.rosters.length === 0 ? (
        <div className="empty-state">
          <p>No rosters yet.</p>
          <p>Create one to generate recurring games automatically.</p>
        </div>
      ) : (
        <div className="rosters-list">
          {state.rosters.map((roster) => (
            <div
              key={roster.id}
              className={`roster-card ${isPositionsGame(roster.gameFormat) ? 'with-positions' : 'without-positions'}`}
              role="button"
              tabIndex={0}
              aria-label={`Edit ${DAYS_OF_WEEK[roster.dayOfWeek]} roster`}
              onClick={() => navigate(`/rosters/${roster.id}/edit`)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  navigate(`/rosters/${roster.id}/edit`);
                }
              }}
            >
              <div className="roster-card-info">
                <span className="roster-weekday-time">
                  {DAYS_OF_WEEK[roster.dayOfWeek]} {roster.timeOfDay}
                </span>
                {(roster.locationName || roster.locationLink) && (
                  <span className="roster-location">
                    <a
                      href={resolveLocationLink(roster.locationName, roster.locationLink)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      📍 {roster.locationName || 'Location'}
                    </a>
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={() => navigate('/rosters/new')}>
          New Roster
        </button>
      </div>
    </div>
  );
};

export default Rosters;
