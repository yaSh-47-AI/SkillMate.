import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  MessageSquare,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import { studioApi } from '../api/studio.js';
import { Card } from '../components/ui/Card.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Input } from '../components/ui/Input.jsx';
import { BottomSheet } from '../components/ui/BottomSheet.jsx';

export function CirclesPage() {
  const navigate = useNavigate();

  const [tab, setTab] = useState('my'); // 'my' | 'explore'
  const [queryText, setQueryText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeTopic, setActiveTopic] = useState('All');

  const [myCircles, setMyCircles] = useState([]);
  const [exploreCircles, setExploreCircles] = useState([]);
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyCircleId, setBusyCircleId] = useState(null);

  const [detailCircle, setDetailCircle] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTopic, setNewTopic] = useState('Engineering');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(queryText), 200);
    return () => clearTimeout(timer);
  }, [queryText]);

  const loadCircles = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await studioApi.getCircles({
        q: debouncedQuery,
        topic: activeTopic,
      });
      setMyCircles(data.myCircles || []);
      setExploreCircles(data.exploreCircles || []);
      setTopics(data.topics || []);
    } catch (err) {
      setError(err.message || 'Could not load circles.');
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, activeTopic]);

  useEffect(() => {
    loadCircles();
  }, [loadCircles]);

  const handleJoin = async (circle) => {
    setBusyCircleId(circle.id);
    try {
      const res = await studioApi.joinCircle(circle.id);
      const joined = res.circle;
      setExploreCircles((prev) => prev.filter((c) => c.id !== circle.id));
      setMyCircles((prev) => [joined, ...prev]);
      if (detailCircle?.id === circle.id) {
        setDetailCircle(joined);
      }
    } catch (err) {
      setError(err.message || 'Could not join circle.');
    } finally {
      setBusyCircleId(null);
    }
  };

  const handleLeave = async (circle) => {
    setBusyCircleId(circle.id);
    try {
      await studioApi.leaveCircle(circle.id);
      const updated = {
        ...circle,
        isMember: false,
        memberRole: null,
        memberCount: Math.max(0, circle.memberCount - 1),
      };
      setMyCircles((prev) => prev.filter((c) => c.id !== circle.id));
      setExploreCircles((prev) => [updated, ...prev]);
      if (detailCircle?.id === circle.id) {
        setDetailCircle(null);
      }
    } catch (err) {
      setError(err.message || 'Could not leave circle.');
    } finally {
      setBusyCircleId(null);
    }
  };

  const handleCreateCircle = async (event) => {
    event.preventDefault();
    setCreateError('');
    setCreating(true);
    try {
      const res = await studioApi.createCircle({
        name: newName,
        topic: newTopic,
        description: newDescription,
      });
      setMyCircles((prev) => [res.circle, ...prev]);
      setCreateOpen(false);
      setNewName('');
      setNewDescription('');
      setTab('my');
    } catch (err) {
      setCreateError(err.message || 'Could not create circle.');
    } finally {
      setCreating(false);
    }
  };

  const handleTabKeyDown = (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      setTab((prev) => (prev === 'my' ? 'explore' : 'my'));
    }
  };

  const displayedCircles = tab === 'my' ? myCircles : exploreCircles;

  return (
    <div className="space-y-4 min-w-0">
      {/* Compact Header (zero marketing-hero bloat) */}
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
          Circles
        </h1>
        <Button
          size="sm"
          variant="primary"
          onClick={() => setCreateOpen(true)}
          className="shrink-0"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>New circle</span>
        </Button>
      </header>

      {/* iOS-Style Segmented Control (My Circles | Explore) */}
      <div
        role="tablist"
        aria-label="Circle views"
        onKeyDown={handleTabKeyDown}
        className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#121215] border border-white/[0.08] max-w-md"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'my'}
          onClick={() => setTab('my')}
          className={`min-h-[38px] rounded-full text-xs font-semibold transition duration-150 active:scale-[0.98] flex items-center justify-center gap-1.5 cursor-pointer ${
            tab === 'my'
              ? 'bg-[#6366F1] text-white'
              : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
          }`}
        >
          <span>My Circles</span>
          <span
            className={`tabular-nums text-[11px] ${
              tab === 'my' ? 'text-white/80' : 'text-[#71717A]'
            }`}
          >
            {myCircles.length}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'explore'}
          onClick={() => setTab('explore')}
          className={`min-h-[38px] rounded-full text-xs font-semibold transition duration-150 active:scale-[0.98] flex items-center justify-center gap-1.5 cursor-pointer ${
            tab === 'explore'
              ? 'bg-[#6366F1] text-white'
              : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
          }`}
        >
          <span>Explore</span>
          <span
            className={`tabular-nums text-[11px] ${
              tab === 'explore' ? 'text-white/80' : 'text-[#71717A]'
            }`}
          >
            {exploreCircles.length}
          </span>
        </button>
      </div>

      {/* Search Input with inline × clear + Topic Pills */}
      <div className="space-y-2.5 min-w-0">
        <div className="flex items-center gap-2 rounded-full bg-[#121215] border border-white/[0.08] border-t-white/[0.12] focus-within:border-[#6366F1]/70 px-3.5 min-h-[44px] transition-colors">
          <Search className="h-4 w-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search circles by name or topic…"
            aria-label="Search circles"
            className="flex-1 min-w-0 bg-transparent text-sm text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none"
          />
          {queryText && (
            <button
              type="button"
              onClick={() => setQueryText('')}
              aria-label="Clear circle search"
              className="h-7 w-7 rounded-full flex items-center justify-center text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.07] transition-colors cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {topics.length > 0 && (
          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 min-w-0">
            {['All', ...topics].map((topicName) => {
              const selected = activeTopic === topicName;
              return (
                <button
                  key={topicName}
                  type="button"
                  onClick={() => setActiveTopic(topicName)}
                  className={`shrink-0 min-h-[32px] rounded-full px-3 py-1 text-xs font-medium active:scale-[0.98] transition duration-150 cursor-pointer ${
                    selected
                      ? 'bg-[#6366F1]/15 text-[#818CF8] border border-[#6366F1]/35'
                      : 'bg-[#121215] text-[#A1A1AA] border border-white/[0.08] hover:text-[#FAFAFA]'
                  }`}
                >
                  {topicName}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-[#F87171]/10 border border-[#F87171]/25 px-4 py-3 text-xs text-[#F87171] flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadCircles}
            className="underline font-medium cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Community Cards */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {[1, 2, 3, 4].map((idx) => (
            <Card key={idx} className="p-4 space-y-3">
              <div className="h-4 w-24 rounded bg-white/[0.06] animate-pulse" />
              <div className="h-5 w-1/2 rounded bg-white/[0.06] animate-pulse" />
              <div className="h-8 rounded bg-white/[0.04] animate-pulse" />
            </Card>
          ))}
        </div>
      ) : displayedCircles.length === 0 ? (
        <Card className="p-6 text-center space-y-2.5">
          <p className="text-sm font-medium text-[#FAFAFA]">
            {tab === 'my'
              ? 'You have not joined any circles yet'
              : 'No additional circles match your filter'}
          </p>
          <p className="text-xs text-[#A1A1AA] max-w-[44ch] mx-auto">
            {tab === 'my'
              ? 'Switch to Explore to join a peer study group, or create your own circle.'
              : 'Try clearing your search or launching a new topic circle.'}
          </p>
          <div className="pt-1 flex items-center justify-center gap-2">
            {tab === 'my' ? (
              <Button size="sm" variant="primary" onClick={() => setTab('explore')}>
                Explore circles
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setQueryText('');
                  setActiveTopic('All');
                }}
              >
                Reset filters
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {displayedCircles.map((circle) => {
            const isBusy = busyCircleId === circle.id;
            return (
              <li key={circle.id} className="min-w-0">
                <Card className="p-4 h-full flex flex-col justify-between gap-4">
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-full bg-[#18181B] border border-white/[0.08] px-2.5 py-0.5 text-[11px] font-medium text-[#818CF8] truncate">
                        {circle.topic}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-[#A1A1AA] tabular-nums shrink-0">
                        <Users className="h-3.5 w-3.5 text-[#71717A]" aria-hidden="true" />
                        <span>{circle.memberCount}</span>
                      </span>
                    </div>

                    <h2 className="text-base font-semibold tracking-tight text-[#FAFAFA] truncate">
                      {circle.name}
                    </h2>

                    <p className="text-xs text-[#A1A1AA] leading-relaxed line-clamp-2">
                      {circle.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setDetailCircle(circle)}
                      >
                        Open
                      </Button>
                      {circle.isMember && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => navigate(`/messages?circle=${circle.id}`)}
                        >
                          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Chat</span>
                        </Button>
                      )}
                    </div>

                    {circle.isMember ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleLeave(circle)}
                        className="text-xs font-medium text-[#A1A1AA] hover:text-[#F87171] px-2 py-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isBusy ? 'Leaving…' : 'Leave'}
                      </button>
                    ) : (
                      <Button
                        size="sm"
                        variant="primary"
                        loading={isBusy}
                        onClick={() => handleJoin(circle)}
                      >
                        Join
                      </Button>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {/* Circle Detail Bottom Sheet */}
      <BottomSheet
        open={Boolean(detailCircle)}
        onClose={() => setDetailCircle(null)}
        title={detailCircle?.name || 'Circle details'}
        subtitle={
          detailCircle
            ? `${detailCircle.topic} · ${detailCircle.memberCount} ${
                detailCircle.memberCount === 1 ? 'member' : 'members'
              }`
            : ''
        }
      >
        {detailCircle && (
          <div className="space-y-4">
            <p className="text-sm text-[#FAFAFA]/90 leading-relaxed">
              {detailCircle.description}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
              {detailCircle.isMember ? (
                <>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busyCircleId === detailCircle.id}
                    onClick={() => handleLeave(detailCircle)}
                  >
                    Leave circle
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      const targetId = detailCircle.id;
                      setDetailCircle(null);
                      navigate(`/messages?circle=${targetId}`);
                    }}
                  >
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Open channel</span>
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  loading={busyCircleId === detailCircle.id}
                  onClick={() => handleJoin(detailCircle)}
                >
                  Join circle
                </Button>
              )}
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Create New Circle Bottom Sheet */}
      <BottomSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a Topic Circle"
        subtitle="Start a focused room for peer critiques or study sessions"
      >
        <form onSubmit={handleCreateCircle} className="space-y-4">
          <Input
            id="circle-name"
            label="Circle name"
            placeholder="System Design Weekly"
            required
            minLength={3}
            maxLength={100}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <Input
            id="circle-topic"
            label="Topic"
            placeholder="Engineering, Design, Data & AI…"
            required
            minLength={2}
            maxLength={80}
            value={newTopic}
            onChange={(e) => setNewTopic(e.target.value)}
          />
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="circle-description"
                className="text-xs font-semibold tracking-wide text-[#A1A1AA]"
              >
                Description
              </label>
              <span className="text-xs text-[#71717A] tabular-nums">
                {newDescription.length}/360
              </span>
            </div>
            <textarea
              id="circle-description"
              rows={3}
              required
              minLength={10}
              maxLength={360}
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="What members trade, review, or practice together."
              className="studio-input w-full rounded-xl bg-[#09090B] border border-white/[0.08] focus:border-[#6366F1]/80 px-3.5 py-2.5 text-sm text-[#FAFAFA] placeholder:text-[#71717A] resize-none transition-colors"
            />
          </div>

          {createError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-[#F87171]/10 border border-[#F87171]/25 px-3.5 py-2.5 text-xs text-[#F87171]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{createError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" loading={creating}>
              Create circle
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
