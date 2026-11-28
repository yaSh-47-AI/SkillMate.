import { useEffect, useState } from 'react';
import { AlertCircle, Check, LogOut, Pencil, X } from 'lucide-react';
import { authApi } from '../api/auth.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Avatar } from '../components/ui/Avatar.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Input } from '../components/ui/Input.jsx';
import { FALLBACK_SKILLS, SkillPicker } from '../components/ui/SkillPicker.jsx';

export function ProfilePage() {
  const { user, logout, updateProfile } = useAuth();

  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [college, setCollege] = useState(user?.college || '');
  const [city, setCity] = useState(user?.city || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [skillsHave, setSkillsHave] = useState(() =>
    (user?.skillsHave || []).map((s) => s.name)
  );
  const [skillsWant, setSkillsWant] = useState(() =>
    (user?.skillsWant || []).map((s) => s.name)
  );
  const [catalog, setCatalog] = useState(FALLBACK_SKILLS);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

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

  const beginEdit = () => {
    setFullName(user?.fullName || '');
    setCollege(user?.college || '');
    setCity(user?.city || '');
    setBio(user?.bio || '');
    setSkillsHave((user?.skillsHave || []).map((s) => s.name));
    setSkillsWant((user?.skillsWant || []).map((s) => s.name));
    setErrorMessage('');
    setSavedNotice(false);
    setEditing(true);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    setErrorMessage('');

    if (skillsHave.length === 0 || skillsWant.length === 0) {
      setErrorMessage(
        'Keep at least one skill in Skills I Have and one in Skills I Want.'
      );
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        fullName,
        college,
        city,
        bio,
        skillsHave,
        skillsWant,
      });
      setEditing(false);
      setSavedNotice(true);
    } catch (err) {
      setErrorMessage(err.message || 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 min-w-0 max-w-3xl">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
          Profile
        </h1>
        {!editing ? (
          <Button variant="secondary" size="sm" onClick={beginEdit}>
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit profile</span>
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cancel</span>
          </Button>
        )}
      </header>

      {savedNotice && !editing && (
        <div
          role="status"
          className="rounded-xl bg-[#10B981]/10 border border-[#10B981]/25 px-4 py-2.5 text-xs text-[#10B981] flex items-center gap-2"
        >
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Profile and skill preferences updated.</span>
        </div>
      )}

      {!editing ? (
        <Card className="p-5 space-y-5">
          <div className="flex items-center gap-4 min-w-0">
            <Avatar name={user?.fullName} src={user?.avatarUrl} online size="lg" />
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold tracking-tight text-[#FAFAFA] truncate">
                {user?.fullName}
              </h2>
              <p className="text-sm text-[#A1A1AA] truncate">
                {[user?.college, user?.city].filter(Boolean).join(' · ')}
              </p>
              <p className="text-xs text-[#71717A] truncate mt-0.5">{user?.email}</p>
            </div>
          </div>

          {user?.bio ? (
            <p className="text-sm text-[#FAFAFA]/90 leading-relaxed max-w-[65ch]">
              {user.bio}
            </p>
          ) : (
            <p className="text-xs text-[#71717A]">
              Add a short bio so peers know what kind of skill swap you are looking for.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-white/[0.08]">
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-[#A1A1AA]">Skills I Have</h3>
              <div className="flex flex-wrap gap-1.5">
                {(user?.skillsHave || []).map((skill) => (
                  <span
                    key={skill.id || skill.name}
                    className="rounded-full bg-[#6366F1]/15 text-[#818CF8] border border-[#6366F1]/30 px-3 py-1 text-xs font-medium"
                  >
                    {skill.name}
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-[#A1A1AA]">Skills I Want</h3>
              <div className="flex flex-wrap gap-1.5">
                {(user?.skillsWant || []).map((skill) => (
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

          <div className="pt-3 border-t border-white/[0.08] flex justify-end">
            <Button variant="danger" size="sm" onClick={logout}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign out</span>
            </Button>
          </div>
        </Card>
      ) : (
        <Card className="p-5 sm:p-6">
          <form onSubmit={handleSave} className="space-y-5">
            <Input
              id="profile-fullName"
              label="Full name"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />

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

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-[#F87171]/10 border border-[#F87171]/25 px-3.5 py-2.5 text-xs text-[#F87171]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorMessage}</span>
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
    </div>
  );
}
