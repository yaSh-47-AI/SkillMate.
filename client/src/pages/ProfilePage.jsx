import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Bookmark,
  Check,
  Flame,
  GraduationCap,
  LogOut,
  MapPin,
  MessageSquare,
  Pencil,
  Send,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { authApi } from '../api/auth.js';
import { studioApi } from '../api/studio.js';
import { useAuth } from '../context/AuthContext.jsx';
import { usePostList } from '../hooks/usePostList.js';
import { PostCard } from '../components/feed/PostCard.jsx';
import { ImageLightbox } from '../components/feed/ImageLightbox.jsx';
import { Avatar } from '../components/ui/Avatar.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Input } from '../components/ui/Input.jsx';
import { FALLBACK_SKILLS, SkillPicker } from '../components/ui/SkillPicker.jsx';

const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

function ProfileSkeleton() {
  return (
    <div className="max-w-4xl mx-auto space-y-5 animate-pulse">
      <div className="rounded-2xl bg-[#121215] border border-white/[0.08] overflow-hidden">
        <div className="h-36 bg-[#18181B]" />
        <div className="p-6 space-y-4">
          <div className="h-20 w-20 -mt-16 rounded-full bg-[#18181B] ring-4 ring-[#121215]" />
          <div className="h-6 w-48 rounded bg-[#18181B]" />
          <div className="h-4 w-72 rounded bg-[#18181B]" />
        </div>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { username: routeUsername } = useParams();
  const navigate = useNavigate();
  const { user, logout, updateProfile } = useAuth();

  const targetUsername = routeUsername || user?.username || '';

  const [profile, setProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState('');
  const [activeTab, setActiveTab] = useState('posts'); // 'posts' | 'saved'
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [savedLoaded, setSavedLoaded] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [shareProfileCopied, setShareProfileCopied] = useState(false);

  // Edit Profile state
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [college, setCollege] = useState('');
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [skillsHave, setSkillsHave] = useState([]);
  const [skillsWant, setSkillsWant] = useState([]);
  const [catalog, setCatalog] = useState(FALLBACK_SKILLS);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const userPostList = usePostList({ onError: setProfileError });
  const savedPostList = usePostList({
    removeOnUnsave: true,
    onError: setProfileError,
  });

  const isOwnProfile = Boolean(profile?.is_me || (!routeUsername && user));

  // Load skill catalog for edit mode
  useEffect(() => {
    let active = true;
    authApi
      .listSkills()
      .then((res) => {
        if (!active || !Array.isArray(res?.skills) || res.skills.length === 0) return;
        setCatalog(res.skills.map((s) => s.name));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const loadProfile = useCallback(async () => {
    if (!targetUsername) {
      setLoadingProfile(false);
      return;
    }

    setLoadingProfile(true);
    setProfileError('');
    setActiveTab('posts');
    setSavedLoaded(false);
    setEditing(false);

    try {
      const data = await studioApi.getUserProfile(targetUsername);
      setProfile(data.profile);
      userPostList.setPosts(data.posts || []);
    } catch (err) {
      setProfile(null);
      setProfileError(err.message || 'Could not load profile.');
    } finally {
      setLoadingProfile(false);
    }
  }, [targetUsername, userPostList.setPosts]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  // Load saved posts lazily when switching to Saved tab on own profile
  useEffect(() => {
    if (!isOwnProfile || activeTab !== 'saved' || savedLoaded) return;

    let active = true;
    setLoadingSaved(true);
    studioApi
      .getFeed({ filter: 'saved', sort: 'new' })
      .then((res) => {
        if (!active) return;
        savedPostList.setPosts(res.posts || []);
        setSavedLoaded(true);
      })
      .catch((err) => {
        if (!active) return;
        setProfileError(err.message || 'Could not load saved posts.');
      })
      .finally(() => {
        if (active) setLoadingSaved(false);
      });

    return () => {
      active = false;
    };
  }, [isOwnProfile, activeTab, savedLoaded, savedPostList.setPosts]);

  // Sync saved state between Posts tab and Saved tab when unsaving from Saved
  const handleSavedTabToggleSave = async (postId) => {
    await savedPostList.handleToggleSave(postId);
    userPostList.setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, is_saved: false } : p))
    );
  };

  const handlePostsTabToggleSave = async (postId) => {
    await userPostList.handleToggleSave(postId);
    setSavedLoaded(false);
  };

  const handleProfileFollow = async () => {
    if (!profile || profile.is_me || followBusy) return;

    const prevFollowing = Boolean(profile.is_following);
    const prevCount = profile.followers_count || 0;
    const optimisticFollowing = !prevFollowing;
    const optimisticCount = optimisticFollowing
      ? prevCount + 1
      : Math.max(0, prevCount - 1);

    setFollowBusy(true);
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            is_following: optimisticFollowing,
            followers_count: optimisticCount,
          }
        : prev
    );
    userPostList.setPosts((prev) =>
      prev.map((p) =>
        p.user_id === profile.id
          ? { ...p, author_is_following: optimisticFollowing }
          : p
      )
    );

    try {
      const res = await studioApi.toggleFollow(profile.id);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              is_following: Boolean(res.following),
              followers_count: res.followers_count,
            }
          : prev
      );
      userPostList.setPosts((prev) =>
        prev.map((p) =>
          p.user_id === profile.id
            ? { ...p, author_is_following: Boolean(res.following) }
            : p
        )
      );
    } catch (err) {
      setProfile((prev) =>
        prev
          ? { ...prev, is_following: prevFollowing, followers_count: prevCount }
          : prev
      );
      userPostList.setPosts((prev) =>
        prev.map((p) =>
          p.user_id === profile.id
            ? { ...p, author_is_following: prevFollowing }
            : p
        )
      );
      setProfileError(err.message || 'Could not update follow status.');
    } finally {
      setFollowBusy(false);
    }
  };

  const handleShareProfile = async () => {
    const uname = profile?.username || user?.username;
    if (!uname) return;
    const url = `${window.location.origin}/u/${uname}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareProfileCopied(true);
      userPostList.setToastMessage('Profile link copied to clipboard');
      setTimeout(() => setShareProfileCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const beginEdit = () => {
    const source = profile || user;
    setFullName(source?.fullName || source?.name || '');
    setEditUsername(source?.username || '');
    setCollege(source?.college || '');
    setCity(source?.city || '');
    setBio(source?.bio || '');
    setSkillsHave((source?.skillsHave || source?.skills_have || []).map((s) => s.name));
    setSkillsWant((source?.skillsWant || source?.skills_want || []).map((s) => s.name));
    setEditError('');
    setSavedNotice(false);
    setEditing(true);
  };

  const usernameValid = USERNAME_REGEX.test(editUsername.trim());

  const handleSave = async (event) => {
    event.preventDefault();
    setEditError('');

    const cleanUsername = editUsername.trim().toLowerCase();
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setEditError(
        'Username must be 3–24 characters using only lowercase letters, numbers, and underscores.'
      );
      return;
    }

    if (skillsHave.length === 0 || skillsWant.length === 0) {
      setEditError(
        'Keep at least one skill in Skills I Have and one in Skills I Want.'
      );
      return;
    }

    setSaving(true);
    try {
      const updated = await updateProfile({
        fullName,
        username: cleanUsername,
        college,
        city,
        bio,
        skillsHave,
        skillsWant,
      });

      setProfile((prev) =>
        prev
          ? {
              ...prev,
              name: updated.fullName,
              fullName: updated.fullName,
              username: updated.username,
              college: updated.college,
              city: updated.city,
              bio: updated.bio,
              skillsHave: updated.skillsHave,
              skills_have: updated.skillsHave,
              skillsWant: updated.skillsWant,
              skills_want: updated.skillsWant,
            }
          : prev
      );
      setEditing(false);
      setSavedNotice(true);

      if (routeUsername && updated.username && routeUsername !== updated.username) {
        navigate(`/u/${updated.username}`, { replace: true });
      }
    } catch (err) {
      setEditError(err.message || 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  if (loadingProfile) {
    return <ProfileSkeleton />;
  }

  if (!profile) {
    return (
      <div className="max-w-2xl mx-auto py-8">
        <Card className="p-8 text-center space-y-3">
          <AlertCircle className="h-8 w-8 text-[#F87171] mx-auto" aria-hidden="true" />
          <h1 className="text-lg font-semibold text-[#FAFAFA]">Profile not found</h1>
          <p className="text-sm text-[#A1A1AA]">
            {profileError || 'We could not find a student with that handle.'}
          </p>
          <div className="pt-2">
            <Button variant="secondary" size="sm" onClick={() => navigate('/feed')}>
              Back to Feed
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const displaySkillsHave = profile.skillsHave || profile.skills_have || [];
  const displaySkillsWant = profile.skillsWant || profile.skills_want || [];
  const activeToast = userPostList.toastMessage || savedPostList.toastMessage;
  const activeLightbox = userPostList.lightboxImage || savedPostList.lightboxImage;

  return (
    <div className="max-w-4xl mx-auto space-y-6 min-w-0">
      {savedNotice && !editing && (
        <div
          role="status"
          className="rounded-xl bg-[#10B981]/10 border border-[#10B981]/25 px-4 py-2.5 text-xs text-[#10B981] flex items-center gap-2"
        >
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Profile and skill preferences updated.</span>
        </div>
      )}

      {profileError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-[#F87171]/10 border border-[#F87171]/25 px-4 py-3 text-xs text-[#F87171]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{profileError}</span>
        </div>
      )}

      {/* Full-Window Hero Header Card */}
      <Card className="overflow-hidden p-0">
        {/* Ambient Carbon-to-Indigo Cover Banner */}
        <div
          aria-hidden="true"
          className="relative h-32 sm:h-40 bg-gradient-to-br from-[#09090B] via-[#121215] to-[#6366F1]/25 border-b border-white/[0.08]"
        >
          <div className="absolute -top-16 right-8 h-56 w-56 rounded-full bg-[#6366F1]/18 blur-3xl pointer-events-none" />
          <div className="absolute bottom-0 left-10 h-32 w-48 rounded-full bg-[#818CF8]/10 blur-2xl pointer-events-none" />
        </div>

        <div className="px-5 sm:px-7 pb-6">
          {/* Avatar + Contextual Actions Row */}
          <div className="flex flex-wrap items-end justify-between gap-4 -mt-10 sm:-mt-12 mb-4 relative z-10">
            <div className="rounded-full ring-4 ring-[#121215] bg-[#121215]">
              <Avatar
                name={profile.name}
                src={profile.avatarUrl}
                online={profile.isOnline}
                size="lg"
                className="[&>img]:h-20 [&>img]:w-20 sm:[&>img]:h-24 sm:[&>img]:w-24 [&>div]:h-20 [&>div]:w-20 sm:[&>div]:h-24 sm:[&>div]:w-24 [&>div]:text-xl sm:[&>div]:text-2xl"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap pt-2">
              {isOwnProfile ? (
                <>
                  {!editing ? (
                    <Button variant="secondary" size="sm" onClick={beginEdit}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit Profile</span>
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditing(false)}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Cancel</span>
                    </Button>
                  )}

                  <div className="relative group/tip">
                    <button
                      type="button"
                      onClick={handleShareProfile}
                      aria-label={shareProfileCopied ? 'Profile link copied' : 'Share Profile'}
                      className={`h-9 w-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                        shareProfileCopied
                          ? 'bg-[#10B981]/15 border-[#10B981]/35 text-[#10B981]'
                          : 'bg-[#18181B] border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/[0.16]'
                      }`}
                    >
                      {shareProfileCopied ? (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Send className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                    <span
                      role="tooltip"
                      className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-[#18181B] border border-white/[0.12] px-2 py-0.5 text-[11px] font-medium text-[#FAFAFA] opacity-0 group-hover/tip:opacity-100 transition-opacity duration-150 shadow-lg"
                    >
                      {shareProfileCopied ? 'Copied' : 'Share Profile'}
                    </span>
                  </div>

                  <Button variant="danger" size="sm" onClick={logout}>
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant={profile.is_following ? 'secondary' : 'primary'}
                    size="sm"
                    onClick={handleProfileFollow}
                    disabled={followBusy}
                  >
                    {profile.is_following ? (
                      <>
                        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Following</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Follow</span>
                      </>
                    )}
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate(`/messages?peer=${profile.id}`)}
                  >
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Message</span>
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Identity & Bio */}
          <div className="space-y-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#FAFAFA]">
                  {profile.name}
                </h1>
                {profile.username && (
                  <span className="text-sm font-medium text-[#818CF8]">
                    @{profile.username}
                  </span>
                )}
              </div>

              {(profile.college || profile.city) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#A1A1AA] mt-1.5">
                  {profile.college && (
                    <span className="inline-flex items-center gap-1.5">
                      <GraduationCap className="h-3.5 w-3.5 text-[#71717A]" aria-hidden="true" />
                      <span>{profile.college}</span>
                    </span>
                  )}
                  {profile.city && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[#71717A]" aria-hidden="true" />
                      <span>{profile.city}</span>
                    </span>
                  )}
                </div>
              )}
            </div>

            {profile.bio ? (
              <p className="text-sm text-[#FAFAFA]/90 leading-relaxed max-w-[65ch]">
                {profile.bio}
              </p>
            ) : (
              isOwnProfile && (
                <p className="text-xs text-[#71717A]">
                  Add a short bio so peers know what kind of skill swap you are looking for.
                </p>
              )
            )}

            {/* Stats Bar */}
            <div className="flex items-center gap-6 pt-2">
              <div className="flex items-baseline gap-1.5">
                <span className="text-base font-semibold text-[#FAFAFA] tabular-nums">
                  {profile.posts_count ?? userPostList.posts.length}
                </span>
                <span className="text-xs text-[#A1A1AA]">Posts</span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-base font-semibold text-[#FAFAFA] tabular-nums">
                  {profile.followers_count ?? 0}
                </span>
                <span className="text-xs text-[#A1A1AA]">Followers</span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-base font-semibold text-[#FAFAFA] tabular-nums">
                  {profile.following_count ?? 0}
                </span>
                <span className="text-xs text-[#A1A1AA]">Following</span>
              </div>
            </div>
          </div>

          {/* Skills Showcase */}
          {!editing && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-5 mt-5 border-t border-white/[0.08]">
              <div className="space-y-2">
                <h2 className="text-xs font-semibold text-[#A1A1AA]">
                  Skills I Have
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {displaySkillsHave.map((skill) => (
                    <span
                      key={skill.id || skill.name}
                      className="rounded-full bg-[#6366F1]/14 text-[#818CF8] border border-[#6366F1]/30 px-3 py-1 text-xs font-medium"
                    >
                      {skill.name}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <h2 className="text-xs font-semibold text-[#A1A1AA]">
                  Skills I Want to Learn
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {displaySkillsWant.map((skill) => (
                    <span
                      key={skill.id || skill.name}
                      className="rounded-full bg-[#18181B] border border-white/[0.09] text-[#FAFAFA] px-3 py-1 text-xs font-medium"
                    >
                      {skill.name}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Edit Profile Form */}
      {editing && isOwnProfile && (
        <Card className="p-5 sm:p-6">
          <form onSubmit={handleSave} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                id="profile-fullName"
                label="Full name"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />

              <Input
                id="profile-username"
                label="Username"
                hint={
                  editUsername && !usernameValid
                    ? 'Use 3–24 lowercase letters, numbers, or underscores'
                    : 'Your unique @handle (e.g. yash_dev)'
                }
                required
                minLength={3}
                maxLength={24}
                spellCheck={false}
                value={editUsername}
                onChange={(e) =>
                  setEditUsername(
                    e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '')
                  )
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                id="profile-college"
                label="College or university"
                required
                minLength={2}
                value={college}
                onChange={(e) => setCollege(e.target.value)}
              />
              <Input
                id="profile-city"
                label="City"
                required
                minLength={2}
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="profile-bio"
                  className="text-xs font-semibold tracking-wide text-[#A1A1AA]"
                >
                  Bio
                </label>
                <span className="text-xs text-[#71717A] tabular-nums">
                  {bio.length}/280
                </span>
              </div>
              <textarea
                id="profile-bio"
                rows={3}
                maxLength={280}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="studio-input w-full rounded-xl bg-[#09090B] border border-white/[0.08] focus:border-[#6366F1]/80 px-3.5 py-2.5 text-[15px] text-[#FAFAFA] placeholder:text-[#71717A] resize-none transition-colors"
              />
            </div>

            <div className="border-t border-white/[0.08] pt-5">
              <SkillPicker
                title="Skills I Have"
                selected={skillsHave}
                onAdd={(name) => setSkillsHave((prev) => [...prev, name])}
                onRemove={(name) =>
                  setSkillsHave((prev) => prev.filter((item) => item !== name))
                }
                catalog={catalog}
                tone="have"
              />
            </div>

            <div className="border-t border-white/[0.08] pt-5">
              <SkillPicker
                title="Skills I Want to Learn"
                selected={skillsWant}
                onAdd={(name) => setSkillsWant((prev) => [...prev, name])}
                onRemove={(name) =>
                  setSkillsWant((prev) => prev.filter((item) => item !== name))
                }
                catalog={catalog}
                tone="want"
              />
            </div>

            {editError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-[#F87171]/10 border border-[#F87171]/25 px-3.5 py-2.5 text-xs text-[#F87171]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{editError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setEditing(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="md" loading={saving}>
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Save changes</span>
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Profile Content Tabs */}
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Profile content"
          className="inline-flex items-center rounded-full bg-[#121215] border border-white/[0.08] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'posts'}
            onClick={() => setActiveTab('posts')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'posts'
                ? 'bg-[#6366F1] text-white'
                : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
            }`}
          >
            Posts
            <span className="ml-1.5 tabular-nums opacity-80">
              {userPostList.posts.length}
            </span>
          </button>

          {isOwnProfile && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'saved'}
              onClick={() => setActiveTab('saved')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'saved'
                  ? 'bg-[#6366F1] text-white'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              Saved
            </button>
          )}
        </div>

        {activeTab === 'posts' ? (
          userPostList.posts.length === 0 ? (
            <Card className="p-8 text-center space-y-2.5">
              <div className="mx-auto h-10 w-10 rounded-2xl bg-[#18181B] border border-white/[0.08] flex items-center justify-center text-[#818CF8]">
                <Flame className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="text-sm font-semibold text-[#FAFAFA]">No posts yet</h2>
              <p className="text-xs text-[#A1A1AA] max-w-sm mx-auto">
                {isOwnProfile
                  ? 'Share your first demo, study note, or question in the Feed.'
                  : `${profile.name} hasn't shared any posts yet.`}
              </p>
              {isOwnProfile && (
                <div className="pt-1">
                  <Button variant="primary" size="sm" onClick={() => navigate('/feed')}>
                    Go to Feed
                  </Button>
                </div>
              )}
            </Card>
          ) : (
            <div className="space-y-4">
              {userPostList.posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  currentUserId={user?.id}
                  showFollowButton={false}
                  onVote={userPostList.handleVote}
                  onToggleSave={handlePostsTabToggleSave}
                  onDelete={userPostList.handleDeletePost}
                  deleting={userPostList.deletingId === post.id}
                  onImageClick={userPostList.setLightboxImage}
                  commentsOpen={Boolean(userPostList.openComments[post.id])}
                  onToggleComments={userPostList.handleToggleComments}
                  comments={userPostList.commentsByPost[post.id] || []}
                  loadingComments={Boolean(userPostList.loadingComments[post.id])}
                  commentDraft={userPostList.commentDrafts[post.id] || ''}
                  onCommentDraftChange={userPostList.handleCommentDraftChange}
                  onSubmitComment={userPostList.handleSubmitComment}
                  submittingComment={Boolean(userPostList.submittingComment[post.id])}
                  onShare={userPostList.handleShare}
                  copied={userPostList.copiedId === post.id}
                />
              ))}
            </div>
          )
        ) : loadingSaved ? (
          <Card className="p-8 text-center">
            <p className="text-xs text-[#A1A1AA]">Loading saved posts…</p>
          </Card>
        ) : savedPostList.posts.length === 0 ? (
          <Card className="p-8 text-center space-y-2.5">
            <div className="mx-auto h-10 w-10 rounded-2xl bg-[#18181B] border border-white/[0.08] flex items-center justify-center text-[#818CF8]">
              <Bookmark className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="text-sm font-semibold text-[#FAFAFA]">No saved posts</h2>
            <p className="text-xs text-[#A1A1AA] max-w-sm mx-auto">
              Bookmark posts from the Feed to revisit them here anytime.
            </p>
            <div className="pt-1">
              <Button variant="secondary" size="sm" onClick={() => navigate('/feed')}>
                Browse Feed
              </Button>
            </div>
          </Card>
        ) : (
          <div className="space-y-4">
            {savedPostList.posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                currentUserId={user?.id}
                onVote={savedPostList.handleVote}
                onToggleSave={handleSavedTabToggleSave}
                onToggleFollow={savedPostList.handleToggleFollow}
                onDelete={savedPostList.handleDeletePost}
                deleting={savedPostList.deletingId === post.id}
                onImageClick={savedPostList.setLightboxImage}
                commentsOpen={Boolean(savedPostList.openComments[post.id])}
                onToggleComments={savedPostList.handleToggleComments}
                comments={savedPostList.commentsByPost[post.id] || []}
                loadingComments={Boolean(savedPostList.loadingComments[post.id])}
                commentDraft={savedPostList.commentDrafts[post.id] || ''}
                onCommentDraftChange={savedPostList.handleCommentDraftChange}
                onSubmitComment={savedPostList.handleSubmitComment}
                submittingComment={Boolean(savedPostList.submittingComment[post.id])}
                onShare={savedPostList.handleShare}
                copied={savedPostList.copiedId === post.id}
              />
            ))}
          </div>
        )}
      </div>

      {/* Subtle Copy Toast */}
      {activeToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 z-50 flex items-center gap-2 rounded-full bg-[#18181B] border border-[#10B981]/35 px-3.5 py-2 text-xs font-medium text-[#FAFAFA] shadow-xl"
        >
          <Check className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
          <span>{activeToast}</span>
        </div>
      )}

      <ImageLightbox
        image={activeLightbox}
        onClose={() => {
          userPostList.setLightboxImage(null);
          savedPostList.setLightboxImage(null);
        }}
      />
    </div>
  );
}
