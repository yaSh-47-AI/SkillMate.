import { useEffect, useRef, useState } from 'react';
import {
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  ChevronsUpDown,
  Compass,
  Home,
  LogOut,
  MessageSquare,
  Plus,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { studioApi } from '../../api/studio.js';
import { Avatar } from '../ui/Avatar.jsx';
import { BottomSheet } from '../ui/BottomSheet.jsx';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { NewChatPicker } from '../ui/NewChatPicker.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/discover', label: 'Discover', icon: Compass },
  { to: '/circles', label: 'Circles', icon: Users },
  { to: '/messages', label: 'Messages', icon: MessageSquare },
];

export function AppShell() {
  const { user, logout } = useAuth();
  const { unreadTotal } = useSocket();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetView, setSheetView] = useState('menu'); // 'menu' | 'new-dm' | 'create-circle'
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuContainerRef = useRef(null);

  // Close profile popover on route change
  useEffect(() => {
    setProfileMenuOpen(false);
  }, [location.pathname, location.search]);

  // Outside click + Escape dismiss for profile popover
  useEffect(() => {
    if (!profileMenuOpen) return;

    const handlePointerDown = (event) => {
      if (
        profileMenuContainerRef.current &&
        !profileMenuContainerRef.current.contains(event.target)
      ) {
        setProfileMenuOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setProfileMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  // Quick Create Circle state
  const [circleName, setCircleName] = useState('');
  const [circleTopic, setCircleTopic] = useState('Engineering');
  const [circleDescription, setCircleDescription] = useState('');
  const [creatingCircle, setCreatingCircle] = useState(false);
  const [circleError, setCircleError] = useState('');

  const inMobileChatThread =
    location.pathname === '/messages' &&
    Boolean(
      searchParams.get('conversation') ||
        searchParams.get('peer') ||
        searchParams.get('circle')
    );

  const openQuickSheet = () => {
    setSheetView('menu');
    setCircleError('');
    setSheetOpen(true);
  };

  const handleCreateCircle = async (event) => {
    event.preventDefault();
    setCircleError('');
    setCreatingCircle(true);
    try {
      const res = await studioApi.createCircle({
        name: circleName,
        topic: circleTopic,
        description: circleDescription,
      });
      setSheetOpen(false);
      setCircleName('');
      setCircleDescription('');
      navigate(`/messages?circle=${res.circle.id}`);
    } catch (err) {
      setCircleError(err.message || 'Could not create circle.');
    } finally {
      setCreatingCircle(false);
    }
  };

  const quickActions = [
    {
      title: 'New 1-on-1 Chat',
      description: 'Start a direct conversation with a peer.',
      icon: MessageSquare,
      action: () => setSheetView('new-dm'),
    },
    {
      title: 'Create Circle',
      description: 'Launch a new topic room and channel.',
      icon: Users,
      action: () => setSheetView('create-circle'),
    },
    {
      title: 'Find a Skill-Swap Match',
      description: 'Browse peers who want what you teach.',
      icon: Compass,
      action: () => {
        setSheetOpen(false);
        navigate('/discover');
      },
    },
    {
      title: 'Update My Skills & Bio',
      description: 'Refine Skills I Have and Skills I Want.',
      icon: Sparkles,
      action: () => {
        setSheetOpen(false);
        navigate('/onboarding');
      },
    },
  ];

  const sheetTitle =
    sheetView === 'new-dm'
      ? 'New 1-on-1 Chat'
      : sheetView === 'create-circle'
      ? 'Create a Topic Circle'
      : 'Quick Actions';

  const sheetSubtitle =
    sheetView === 'new-dm'
      ? 'Pick a peer to open a direct thread'
      : sheetView === 'create-circle'
      ? 'Start a community room with real-time chat'
      : 'Jump directly into a swap, circle, or thread';

  return (
    <div className="min-h-dvh text-[#FAFAFA] flex flex-col md:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 md:left-0 bg-[#121215] border-r border-white/[0.08] z-20">
        <div className="flex items-center gap-2.5 px-5 h-16 border-b border-white/[0.08]">
          <div className="h-8 w-8 rounded-lg bg-[#6366F1] text-white flex items-center justify-center font-bold text-sm select-none">
            SM
          </div>
          <span className="font-semibold tracking-tight text-[#FAFAFA] text-base">
            SkillMate
          </span>
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={openQuickSheet}
            className="w-full min-h-[44px] rounded-full bg-[#6366F1] text-white hover:bg-[#4F46E5] active:scale-[0.98] transition duration-150 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Quick Action</span>
          </button>
        </div>

        <nav aria-label="Primary" className="flex-1 px-3 py-2 space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors duration-150 ${
                  isActive
                    ? 'bg-[#6366F1]/14 text-[#818CF8]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.05]'
                }`
              }
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </span>
              {to === '/messages' && unreadTotal > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#10B981] text-[#09090B] text-[11px] font-bold tabular-nums">
                  {unreadTotal > 99 ? '99+' : unreadTotal}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div ref={profileMenuContainerRef} className="relative p-3 border-t border-white/[0.08] overflow-visible">
          {/* Profile Popover Menu */}
          {profileMenuOpen && (
            <div
              role="menu"
              className="absolute bottom-full mb-2 left-3 right-3 z-50 rounded-xl bg-[#18181B] border border-white/10 shadow-2xl p-1.5"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setProfileMenuOpen(false);
                  navigate('/profile');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-[#FAFAFA] hover:bg-white/[0.06] focus-visible:bg-white/[0.06] transition-colors cursor-pointer text-left"
              >
                <User className="h-4 w-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                <span>Profile</span>
              </button>
              <div className="border-t border-white/10 my-1" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setProfileMenuOpen(false);
                  logout();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-[#F87171] hover:bg-rose-500/10 focus-visible:bg-rose-500/10 transition-colors cursor-pointer text-left"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Log out</span>
              </button>
            </div>
          )}

          {/* Profile Trigger Card */}
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={profileMenuOpen}
            onClick={() => setProfileMenuOpen((prev) => !prev)}
            className={`w-full flex items-center gap-3 p-2.5 rounded-xl border transition duration-150 text-left cursor-pointer active:scale-[0.99] ${
              profileMenuOpen
                ? 'bg-[#1C1C22] border-white/20'
                : 'bg-[#141418] border-white/10 hover:border-white/20 hover:bg-[#1C1C22]'
            }`}
          >
            <div className="relative shrink-0">
              <div className="ring-2 ring-[#6366F1]/30 rounded-full">
                <Avatar name={user?.fullName} src={user?.avatarUrl} online size="sm" />
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#FAFAFA] truncate">
                {user?.fullName}
              </p>
              <p className="text-[11px] text-[#A1A1AA] truncate">
                {user?.college || user?.city || 'Student'}
              </p>
            </div>
            <ChevronsUpDown
              className="h-4 w-4 text-[#71717A] shrink-0"
              aria-hidden="true"
            />
          </button>
        </div>
      </aside>

      {/* Mobile Compact Header (hidden inside active mobile chat thread) */}
      {!inMobileChatThread && (
        <header className="md:hidden sticky top-0 z-20 h-14 px-4 bg-[#09090B]/80 backdrop-blur-xl border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-7 w-7 rounded-lg bg-[#6366F1] text-white flex items-center justify-center font-bold text-xs shrink-0 select-none">
              SM
            </div>
            <span className="font-semibold tracking-tight text-[#FAFAFA] text-sm truncate">
              SkillMate
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate('/profile')}
            aria-label="Open profile"
            className="flex items-center gap-2 rounded-full p-1 hover:bg-white/[0.06] active:scale-95 transition duration-150 cursor-pointer"
          >
            <Avatar name={user?.fullName} src={user?.avatarUrl} online size="sm" />
          </button>
        </header>
      )}

      {/* Main Content Area */}
      <main
        className={`flex-1 min-w-0 md:pl-64 ${
          inMobileChatThread
            ? 'pb-0 md:pb-7'
            : 'pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-8'
        }`}
      >
        <div
          className={`mx-auto w-full max-w-6xl min-w-0 ${
            inMobileChatThread ? 'p-0 md:px-8 md:py-7' : 'px-4 py-5 md:px-8 md:py-7'
          }`}
        >
          <Outlet />
        </div>
      </main>

      {/* Mobile Sleek Frosted Bottom Navigation (hidden inside active chat thread for clean keyboard UX) */}
      {!inMobileChatThread && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#09090B]/80 backdrop-blur-xl border-t border-white/10 pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5 items-center h-16 px-1">
            {NAV_ITEMS.slice(0, 2).map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex flex-col items-center justify-center gap-1 min-w-0 py-1.5 rounded-xl transition-colors duration-150 ${
                    isActive
                      ? 'text-[#818CF8]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`
                }
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="text-[11px] font-medium truncate">{label}</span>
              </NavLink>
            ))}

            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={openQuickSheet}
                aria-label="Open quick actions"
                className="h-11 w-11 rounded-full bg-[#6366F1] text-white hover:bg-[#4F46E5] active:scale-95 transition duration-150 flex items-center justify-center cursor-pointer border border-white/15"
              >
                <Plus className="h-5 w-5 stroke-[2.4]" aria-hidden="true" />
              </button>
            </div>

            {NAV_ITEMS.slice(2).map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center gap-1 min-w-0 py-1.5 rounded-xl transition-colors duration-150 ${
                    isActive
                      ? 'text-[#818CF8]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`
                }
              >
                <div className="relative">
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  {to === '/messages' && unreadTotal > 0 && (
                    <span className="absolute -top-1 -right-1.5 h-2.5 w-2.5 rounded-full bg-[#10B981] ring-2 ring-[#09090B]" />
                  )}
                </div>
                <span className="text-[11px] font-medium truncate">{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      )}

      {/* Quick Actions Frosted Bottom Sheet */}
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={sheetTitle}
        subtitle={sheetSubtitle}
      >
        {sheetView === 'menu' && (
          <div className="space-y-2">
            {quickActions.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={item.action}
                  className="w-full flex items-center gap-3.5 p-3.5 rounded-xl bg-[#18181B] border border-white/[0.08] border-t-white/[0.12] hover:border-white/[0.16] hover:bg-[#1F1F24] active:scale-[0.99] transition duration-150 text-left cursor-pointer"
                >
                  <div className="h-10 w-10 rounded-xl bg-[#6366F1]/15 text-[#818CF8] flex items-center justify-center shrink-0">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#FAFAFA] truncate">
                      {item.title}
                    </p>
                    <p className="text-xs text-[#A1A1AA] truncate">{item.description}</p>
                  </div>
                  <ChevronRight
                    className="h-4 w-4 text-[#71717A] shrink-0"
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        )}

        {sheetView === 'new-dm' && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setSheetView('menu')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back</span>
            </button>
            <NewChatPicker
              onSelectConversation={(conv) => {
                setSheetOpen(false);
                navigate(`/messages?conversation=${conv.id}`);
              }}
            />
          </div>
        )}

        {sheetView === 'create-circle' && (
          <form onSubmit={handleCreateCircle} className="space-y-3.5">
            <button
              type="button"
              onClick={() => setSheetView('menu')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back</span>
            </button>

            <Input
              id="quick-circle-name"
              label="Circle name"
              placeholder="Frontend Architecture Swap"
              required
              minLength={3}
              maxLength={100}
              value={circleName}
              onChange={(e) => setCircleName(e.target.value)}
            />
            <Input
              id="quick-circle-topic"
              label="Topic"
              placeholder="Engineering, Design, Data & AI…"
              required
              minLength={2}
              maxLength={80}
              value={circleTopic}
              onChange={(e) => setCircleTopic(e.target.value)}
            />
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="quick-circle-desc"
                className="text-xs font-semibold tracking-wide text-[#A1A1AA]"
              >
                Description
              </label>
              <textarea
                id="quick-circle-desc"
                rows={3}
                required
                minLength={10}
                maxLength={360}
                value={circleDescription}
                onChange={(e) => setCircleDescription(e.target.value)}
                placeholder="What members trade, review, or study together."
                className="studio-input w-full rounded-xl bg-[#09090B] border border-white/[0.08] focus:border-[#6366F1]/80 px-3.5 py-2.5 text-sm text-[#FAFAFA] placeholder:text-[#71717A] resize-none transition-colors"
              />
            </div>

            {circleError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-[#F87171]/10 border border-[#F87171]/25 px-3.5 py-2.5 text-xs text-[#F87171]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{circleError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={creatingCircle}
              >
                Create &amp; open chat
              </Button>
            </div>
          </form>
        )}
      </BottomSheet>
    </div>
  );
}
