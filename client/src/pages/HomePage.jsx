import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  MessageSquare,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { studioApi } from '../api/studio.js';
import { useAuth } from '../context/AuthContext.jsx';
import { formatRelativeTime, getGreetingByHour } from '../utils/formatters.js';
import { Card } from '../components/ui/Card.jsx';
import { Avatar } from '../components/ui/Avatar.jsx';
import { Button } from '../components/ui/Button.jsx';

export function HomePage() {
  const { user } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyConnId, setBusyConnId] = useState(null);

  const firstName = user?.fullName?.split(' ')[0] || 'Student';
  const greeting = getGreetingByHour();

  const loadDashboard = useCallback(async () => {
    try {
      setError('');
      const data = await studioApi.getDashboard();
      setDashboard(data);
    } catch (err) {
      setError(err.message || 'Could not load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleRequestAction = async (connectionId, action) => {
    setBusyConnId(connectionId);
    try {
      await studioApi.respondConnection(connectionId, action);
      await loadDashboard();
    } catch (err) {
      setError(err.message || 'Unable to update connection request.');
    } finally {
      setBusyConnId(null);
    }
  };

  const metrics = dashboard?.metrics || {
    connectionsCount: 0,
    circlesCount: 0,
    unreadDmsCount: 0,
  };
  const pulse = dashboard?.matchPulse || {
    score: 0,
    headline: 'Calculating your live skill-swap readiness…',
    focusSkills: [],
    topMatch: null,
  };
  const recentActivity = dashboard?.recentActivity || [];
  const incomingRequests = dashboard?.incomingRequests || [];

  return (
    <div className="space-y-5 min-w-0">
      <header className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA] truncate">
            {greeting}, {firstName}.
          </h1>
          <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5 truncate">
            {[user?.college, user?.city].filter(Boolean).join(' · ') || 'Peer Skill Studio'}
          </p>
        </div>
        <Link
          to="/discover"
          className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#18181B] border border-white/[0.08] border-t-white/[0.12] hover:border-white/[0.16] active:scale-[0.98] px-3.5 py-2 text-xs font-medium text-[#FAFAFA] transition duration-150 shrink-0"
        >
          <span>Find swaps</span>
          <ArrowRight className="h-3.5 w-3.5 text-[#818CF8]" aria-hidden="true" />
        </Link>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-[#F87171]/10 border border-[#F87171]/25 px-4 py-3 text-xs text-[#F87171] flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadDashboard}
            className="underline font-medium cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Unified 3-Metric Strip */}
      <Card className="grid grid-cols-3 divide-x divide-white/[0.08] overflow-hidden">
        <Link
          to="/discover"
          className="p-3.5 sm:p-4 hover:bg-white/[0.04] transition-colors duration-150 min-w-0"
        >
          <p className="text-xl sm:text-2xl font-semibold tracking-tight text-[#FAFAFA] tabular-nums">
            {loading ? '—' : metrics.connectionsCount}
          </p>
          <p className="text-xs text-[#A1A1AA] mt-0.5 truncate">Connections</p>
        </Link>
        <Link
          to="/circles"
          className="p-3.5 sm:p-4 hover:bg-white/[0.04] transition-colors duration-150 min-w-0"
        >
          <p className="text-xl sm:text-2xl font-semibold tracking-tight text-[#FAFAFA] tabular-nums">
            {loading ? '—' : metrics.circlesCount}
          </p>
          <p className="text-xs text-[#A1A1AA] mt-0.5 truncate">My Circles</p>
        </Link>
        <Link
          to="/messages"
          className="p-3.5 sm:p-4 hover:bg-white/[0.04] transition-colors duration-150 min-w-0"
        >
          <div className="flex items-center gap-1.5">
            <p className="text-xl sm:text-2xl font-semibold tracking-tight text-[#FAFAFA] tabular-nums">
              {loading ? '—' : metrics.unreadDmsCount}
            </p>
            {metrics.unreadDmsCount > 0 && (
              <span
                className="h-2 w-2 rounded-full bg-[#10B981] shrink-0"
                aria-hidden="true"
              />
            )}
          </div>
          <p className="text-xs text-[#A1A1AA] mt-0.5 truncate">Unread DMs</p>
        </Link>
      </Card>

      {/* Flagship Match Pulse Card */}
      <Card className="p-4 sm:p-5 space-y-4 min-w-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="h-2 w-2 rounded-full bg-[#10B981] shrink-0"
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold tracking-tight text-[#FAFAFA]">
                Match Pulse
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-[#A1A1AA] mt-1">
              {loading ? 'Computing skill-swap compatibility…' : pulse.headline}
            </p>
          </div>
          <span className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#818CF8] tabular-nums shrink-0 leading-none">
            {loading ? '—' : `${pulse.score}%`}
          </span>
        </div>

        {/* Vibrant Indigo-to-Violet Gradient Progress Bar */}
        <div
          role="progressbar"
          aria-label="Match Pulse readiness"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={loading ? 0 : pulse.score}
          className="h-2.5 w-full rounded-full bg-[#09090B] border border-white/[0.08] overflow-hidden"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#6366F1] via-[#7C3AED] to-[#8B5CF6] transition-all duration-300"
            style={{ width: `${loading ? 0 : pulse.score}%` }}
          />
        </div>

        {/* Single-row horizontally scrollable skill chips */}
        {pulse.focusSkills?.length > 0 && (
          <div className="flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 min-w-0">
            {pulse.focusSkills.map((skill) => (
              <Link
                key={skill.slug}
                to={`/discover?skill=${encodeURIComponent(skill.slug)}`}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium active:scale-[0.98] transition duration-150 ${
                  skill.kind === 'have'
                    ? 'bg-[#6366F1]/15 text-[#818CF8] border border-[#6366F1]/30 hover:bg-[#6366F1]/22'
                    : 'bg-[#18181B] text-[#FAFAFA] border border-white/[0.08] hover:border-white/[0.16]'
                }`}
              >
                <span>{skill.name}</span>
              </Link>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/[0.08] text-xs">
          {pulse.topMatch ? (
            <p className="text-[#A1A1AA] truncate min-w-0">
              Top match:{' '}
              <span className="text-[#FAFAFA] font-medium">
                {pulse.topMatch.fullName}
              </span>{' '}
              <span className="text-[#10B981] font-medium tabular-nums">
                ({pulse.topMatch.matchPercent}%)
              </span>
            </p>
          ) : (
            <p className="text-[#A1A1AA] truncate">
              Browse peers to start your first swap
            </p>
          )}
          <Link
            to="/discover"
            className="inline-flex items-center gap-1 font-semibold text-[#818CF8] hover:text-[#FAFAFA] transition-colors shrink-0"
          >
            <span>Explore</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </Card>

      {/* Incoming Connection Requests (shown only when pending requests exist) */}
      {incomingRequests.length > 0 && (
        <section aria-label="Pending swap requests" className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-tight text-[#FAFAFA]">
              Incoming requests
            </h2>
            <span className="text-xs text-[#A1A1AA] tabular-nums">
              {incomingRequests.length}
            </span>
          </div>
          <Card className="divide-y divide-white/[0.08] overflow-hidden">
            <ul className="divide-y divide-white/[0.08]">
              {incomingRequests.map((reqItem) => (
                <li
                  key={reqItem.connectionId}
                  className="flex items-center gap-3 px-4 py-3"
                >
                  <Avatar
                    name={reqItem.user.fullName}
                    src={reqItem.user.avatarUrl}
                    online={reqItem.user.isOnline}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-[#FAFAFA] truncate">
                      {reqItem.user.fullName}
                    </p>
                    <p className="text-xs text-[#A1A1AA] truncate">
                      {[reqItem.user.college, reqItem.user.city]
                        .filter(Boolean)
                        .join(' · ') || 'Wants to swap skills'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={busyConnId === reqItem.connectionId}
                      onClick={() =>
                        handleRequestAction(reqItem.connectionId, 'accept')
                      }
                      aria-label={`Accept ${reqItem.user.fullName}`}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">Accept</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyConnId === reqItem.connectionId}
                      onClick={() =>
                        handleRequestAction(reqItem.connectionId, 'decline')
                      }
                      aria-label={`Decline ${reqItem.user.fullName}`}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      {/* Tight Native-Style Rows: Active Chats & Circles */}
      <section aria-label="Active chats and circles" className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-[#FAFAFA]">
            Active chats &amp; circles
          </h2>
          <Link
            to="/messages"
            className="text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors"
          >
            All messages
          </Link>
        </div>

        <Card className="overflow-hidden">
          {loading ? (
            <div className="divide-y divide-white/[0.08]">
              {[1, 2, 3].map((row) => (
                <div key={row} className="flex items-center gap-3 px-4 py-3.5">
                  <div className="h-9 w-9 rounded-full bg-white/[0.06] animate-pulse shrink-0" />
                  <div className="flex-1 space-y-2 min-w-0">
                    <div className="h-3.5 w-1/3 rounded bg-white/[0.06] animate-pulse" />
                    <div className="h-3 w-2/3 rounded bg-white/[0.04] animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : recentActivity.length === 0 ? (
            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-xl bg-[#6366F1]/15 text-[#818CF8] flex items-center justify-center shrink-0">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#FAFAFA]">
                    No active threads yet
                  </p>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">
                    Join a Topic Circle or connect with a peer in Discover to start chatting.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  to="/circles"
                  className="inline-flex items-center justify-center min-h-[38px] px-3.5 rounded-full bg-[#18181B] border border-white/[0.08] border-t-white/[0.12] text-xs font-medium text-[#FAFAFA] hover:border-white/[0.16] active:scale-[0.98] transition duration-150"
                >
                  Browse circles
                </Link>
                <Link
                  to="/discover"
                  className="inline-flex items-center justify-center min-h-[38px] px-3.5 rounded-full bg-[#6366F1] text-xs font-semibold text-white hover:bg-[#4F46E5] active:scale-[0.98] transition duration-150"
                >
                  Discover
                </Link>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-white/[0.08]">
              {recentActivity.map((item) => {
                const targetUrl =
                  item.type === 'circle'
                    ? `/messages?circle=${item.circleId}`
                    : `/messages?conversation=${item.conversationId}`;
                return (
                  <li key={item.conversationId}>
                    <Link
                      to={targetUrl}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-white/[0.04] active:bg-white/[0.06] transition-colors duration-150"
                    >
                      {item.type === 'circle' ? (
                        <div className="h-9 w-9 rounded-xl bg-[#18181B] border border-white/[0.08] text-[#818CF8] flex items-center justify-center shrink-0">
                          <Users className="h-4 w-4" aria-hidden="true" />
                        </div>
                      ) : (
                        <Avatar
                          name={item.title}
                          src={item.avatarUrl}
                          online={item.isOnline}
                          size="sm"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium text-[#FAFAFA] truncate">
                            {item.title}
                          </p>
                          <span className="text-[11px] text-[#71717A] tabular-nums shrink-0">
                            {formatRelativeTime(item.activityAt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p className="text-xs text-[#A1A1AA] truncate">
                            {item.subtitle}
                          </p>
                          {item.unreadCount > 0 ? (
                            <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#10B981] text-[#09090B] text-[10px] font-bold tabular-nums shrink-0">
                              {item.unreadCount}
                            </span>
                          ) : (
                            <MessageSquare
                              className="h-3.5 w-3.5 text-[#71717A] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </section>
    </div>
  );
}
