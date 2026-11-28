import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BadgeCheck,
  Check,
  MessageSquare,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { studioApi } from '../api/studio.js';
import { Card } from '../components/ui/Card.jsx';
import { Avatar } from '../components/ui/Avatar.jsx';
import { Button } from '../components/ui/Button.jsx';

const FILTERS = [
  { id: 'top', label: 'Top' },
  { id: 'swaps', label: 'Mutual swaps' },
  { id: 'online', label: 'Online' },
  { id: 'nearby', label: 'Nearby' },
];

export function DiscoverPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [queryText, setQueryText] = useState(() => searchParams.get('q') || '');
  const [debouncedQuery, setDebouncedQuery] = useState(queryText);
  const [activeFilter, setActiveFilter] = useState(
    () => searchParams.get('filter') || 'top'
  );
  const [activeSkill, setActiveSkill] = useState(
    () => searchParams.get('skill') || ''
  );
  const [filtersOpen, setFiltersOpen] = useState(true);

  const [peers, setPeers] = useState([]);
  const [complementarySkills, setComplementarySkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyPeerId, setBusyPeerId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(queryText), 220);
    return () => clearTimeout(timer);
  }, [queryText]);

  useEffect(() => {
    const next = new URLSearchParams();
    if (debouncedQuery.trim()) next.set('q', debouncedQuery.trim());
    if (activeFilter !== 'top') next.set('filter', activeFilter);
    if (activeSkill) next.set('skill', activeSkill);
    setSearchParams(next, { replace: true });
  }, [debouncedQuery, activeFilter, activeSkill, setSearchParams]);

  const fetchPeers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await studioApi.getDiscover({
        q: debouncedQuery,
        filter: activeFilter,
        skill: activeSkill,
      });
      setPeers(data.peers || []);
      setComplementarySkills(data.complementarySkills || []);
    } catch (err) {
      setError(err.message || 'Could not load matches.');
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, activeFilter, activeSkill]);

  useEffect(() => {
    fetchPeers();
  }, [fetchPeers]);

  const handleConnect = async (peerId) => {
    setBusyPeerId(peerId);
    try {
      const res = await studioApi.requestConnection(peerId);
      setPeers((prev) =>
        prev.map((peer) =>
          peer.id === peerId
            ? {
                ...peer,
                connectionId: res.connection?.id || peer.connectionId,
                connectionState: res.connectionState,
              }
            : peer
        )
      );
    } catch (err) {
      setError(err.message || 'Could not send connection request.');
    } finally {
      setBusyPeerId(null);
    }
  };

  const handleRespond = async (peer, action) => {
    if (!peer.connectionId) return;
    setBusyPeerId(peer.id);
    try {
      const res = await studioApi.respondConnection(peer.connectionId, action);
      setPeers((prev) =>
        prev.map((item) =>
          item.id === peer.id
            ? {
                ...item,
                connectionId: res.connection?.id || null,
                connectionState: res.connectionState,
              }
            : item
        )
      );
    } catch (err) {
      setError(err.message || 'Could not update request.');
    } finally {
      setBusyPeerId(null);
    }
  };

  return (
    <div className="space-y-4 min-w-0">
      <header className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
          Discover peers
        </h1>
        <p className="text-xs sm:text-sm text-[#A1A1AA]">
          Ranked by bidirectional skill-swap overlap across skills you offer and want.
        </p>
      </header>

      {/* Sleek Pill Search Bar + Inline Filter Toggle */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 rounded-full bg-[#121215] border border-white/[0.08] border-t-white/[0.12] focus-within:border-[#6366F1]/70 px-3.5 min-h-[46px] transition-colors">
          <Search className="h-4 w-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search peers, skills, college, or city…"
            aria-label="Search peers by name, skill, college, or city"
            className="flex-1 min-w-0 bg-transparent text-sm text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none"
          />
          {queryText && (
            <button
              type="button"
              onClick={() => setQueryText('')}
              aria-label="Clear search"
              className="h-7 w-7 rounded-full flex items-center justify-center text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.07] transition-colors cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setFiltersOpen((prev) => !prev)}
            aria-expanded={filtersOpen}
            aria-label="Toggle match filters"
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium active:scale-[0.98] transition duration-150 cursor-pointer shrink-0 ${
              filtersOpen || activeFilter !== 'top'
                ? 'bg-[#6366F1]/15 text-[#818CF8]'
                : 'bg-[#18181B] text-[#A1A1AA] hover:text-[#FAFAFA]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Filter</span>
          </button>
        </div>

        {filtersOpen && (
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTERS.map((f) => {
              const selected = activeFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setActiveFilter(f.id)}
                  className={`min-h-[34px] rounded-full px-3.5 py-1 text-xs font-semibold active:scale-[0.98] transition duration-150 cursor-pointer ${
                    selected
                      ? 'bg-[#6366F1] text-white'
                      : 'bg-[#121215] text-[#A1A1AA] border border-white/[0.08] hover:text-[#FAFAFA] hover:border-white/[0.16]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Horizontal Complementary Skills Rail */}
      {complementarySkills.length > 0 && (
        <div className="space-y-1.5 min-w-0">
          <p className="text-xs font-semibold text-[#A1A1AA]">
            Complementary skills
          </p>
          <div className="flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar pb-1 min-w-0">
            <button
              type="button"
              onClick={() => setActiveSkill('')}
              className={`shrink-0 min-h-[34px] rounded-full px-3 py-1 text-xs font-semibold active:scale-[0.98] transition duration-150 cursor-pointer ${
                activeSkill === ''
                  ? 'bg-[#6366F1] text-white'
                  : 'bg-[#121215] text-[#A1A1AA] border border-white/[0.08] hover:text-[#FAFAFA]'
              }`}
            >
              All skills
            </button>
            {complementarySkills.map((item) => {
              const selected = activeSkill === item.slug;
              return (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() =>
                    setActiveSkill((prev) => (prev === item.slug ? '' : item.slug))
                  }
                  className={`shrink-0 inline-flex items-center gap-1.5 min-h-[34px] rounded-full px-3 py-1 text-xs font-medium active:scale-[0.98] transition duration-150 cursor-pointer ${
                    selected
                      ? 'bg-[#6366F1] text-white font-semibold'
                      : 'bg-[#121215] text-[#FAFAFA] border border-white/[0.08] hover:border-white/[0.16]'
                  }`}
                >
                  {item.matchesMyWant && !selected && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#10B981] shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>{item.name}</span>
                  <span
                    className={`tabular-nums text-[11px] ${
                      selected ? 'text-white/80' : 'text-[#71717A]'
                    }`}
                  >
                    {item.peerCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-[#F87171]/10 border border-[#F87171]/25 px-4 py-3 text-xs text-[#F87171] flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchPeers}
            className="underline font-medium cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Match Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {[1, 2, 3].map((idx) => (
            <Card key={idx} className="p-4 space-y-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-white/[0.06] animate-pulse shrink-0" />
                <div className="flex-1 space-y-2 min-w-0">
                  <div className="h-3.5 w-1/2 rounded bg-white/[0.06] animate-pulse" />
                  <div className="h-3 w-2/3 rounded bg-white/[0.04] animate-pulse" />
                </div>
              </div>
              <div className="h-8 rounded bg-white/[0.04] animate-pulse" />
            </Card>
          ))}
        </div>
      ) : peers.length === 0 ? (
        <Card className="p-6 text-center space-y-2">
          <p className="text-sm font-medium text-[#FAFAFA]">
            No matching peers found
          </p>
          <p className="text-xs text-[#A1A1AA] max-w-[44ch] mx-auto">
            {queryText || activeSkill || activeFilter !== 'top'
              ? 'Try clearing your search or switching back to Top matches.'
              : 'Other students will appear here as soon as they finish onboarding.'}
          </p>
          {(queryText || activeSkill || activeFilter !== 'top') && (
            <div className="pt-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setQueryText('');
                  setActiveSkill('');
                  setActiveFilter('top');
                }}
              >
                Reset filters
              </Button>
            </div>
          )}
        </Card>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {peers.map((peer) => {
            const teachOverlap = new Set(peer.theyTeachMe.map((s) => s.slug));
            const wantOverlap = new Set(peer.iTeachThem.map((s) => s.slug));
            const isBusy = busyPeerId === peer.id;

            return (
              <li key={peer.id} className="min-w-0">
                <Card className="p-4 h-full flex flex-col justify-between gap-4">
                  <div className="space-y-3 min-w-0">
                    {/* Top Row: Avatar + Name/City + Top-Right % Match Badge */}
                    <div className="flex items-start justify-between gap-2.5 min-w-0">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <Avatar
                          name={peer.fullName}
                          src={peer.avatarUrl}
                          online={peer.isOnline}
                          size="md"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 min-w-0">
                            <h2 className="text-sm font-semibold tracking-tight text-[#FAFAFA] truncate">
                              {peer.fullName}
                            </h2>
                            {peer.isVerified && (
                              <BadgeCheck
                                className="h-3.5 w-3.5 text-[#10B981] shrink-0"
                                aria-label="Verified student"
                              />
                            )}
                          </div>
                          <p className="text-xs text-[#A1A1AA] truncate">
                            {[peer.college, peer.city].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                      </div>

                      <span className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[#18181B] border border-white/[0.08] px-2.5 py-1 text-xs font-semibold text-[#FAFAFA] tabular-nums whitespace-nowrap">
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-[#10B981] shrink-0"
                          aria-hidden="true"
                        />
                        <span>{peer.matchPercent}% match</span>
                      </span>
                    </div>

                    {peer.bio && (
                      <p className="text-xs text-[#A1A1AA] leading-relaxed line-clamp-2">
                        {peer.bio}
                      </p>
                    )}

                    {/* Matte Skill Chips */}
                    <div className="space-y-2">
                      {peer.skillsHave.length > 0 && (
                        <div className="space-y-1">
                          <p className="text-[11px] font-medium text-[#71717A]">
                            Teaches
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {peer.skillsHave.slice(0, 4).map((s) => (
                              <span
                                key={s.id}
                                className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                                  teachOverlap.has(s.slug)
                                    ? 'bg-[#6366F1]/15 text-[#818CF8] border border-[#6366F1]/30'
                                    : 'bg-[#18181B] text-[#A1A1AA] border border-white/[0.07]'
                                }`}
                              >
                                {s.name}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {peer.skillsWant.length > 0 && (
                        <div className="space-y-1">
                          <p className="text-[11px] font-medium text-[#71717A]">
                            Learning
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {peer.skillsWant.slice(0, 4).map((s) => (
                              <span
                                key={s.id}
                                className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                                  wantOverlap.has(s.slug)
                                    ? 'bg-[#6366F1]/15 text-[#818CF8] border border-[#6366F1]/30'
                                    : 'bg-[#09090B] text-[#A1A1AA] border border-white/[0.08]'
                                }`}
                              >
                                {s.name}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Tactile Connect / Sent / Accept / Message Controls */}
                  <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#71717A] truncate">
                      {peer.isMutualSwap
                        ? 'Mutual swap'
                        : peer.isNearby
                        ? 'Nearby'
                        : 'Skill overlap'}
                    </span>

                    {peer.connectionState === 'connected' ? (
                      <Link
                        to={`/messages?peer=${peer.id}`}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full bg-[#18181B] border border-white/[0.09] hover:border-white/[0.18] active:scale-[0.98] text-xs font-semibold text-[#FAFAFA] transition duration-150 shrink-0"
                      >
                        <MessageSquare className="h-3.5 w-3.5 text-[#818CF8]" aria-hidden="true" />
                        <span>Message</span>
                      </Link>
                    ) : peer.connectionState === 'sent' ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isBusy}
                        onClick={() => handleRespond(peer, 'cancel')}
                        className="shrink-0 text-[#818CF8]"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Sent</span>
                      </Button>
                    ) : peer.connectionState === 'incoming' ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={isBusy}
                          onClick={() => handleRespond(peer, 'accept')}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Accept</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isBusy}
                          onClick={() => handleRespond(peer, 'decline')}
                          aria-label={`Decline ${peer.fullName}`}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="primary"
                        loading={isBusy}
                        onClick={() => handleConnect(peer.id)}
                        className="shrink-0"
                      >
                        {!isBusy && <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                        <span>Connect</span>
                      </Button>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
