import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Check } from 'lucide-react';
import { authApi } from '../api/auth.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Input } from '../components/ui/Input.jsx';
import { Button } from '../components/ui/Button.jsx';
import { FALLBACK_SKILLS, SkillPicker } from '../components/ui/SkillPicker.jsx';

export function OnboardingPage() {
  const { user, completeOnboarding } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState(user?.username || '');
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
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let active = true;
    authApi
      .listSkills()
      .then((res) => {
        if (!active || !Array.isArray(res?.skills) || res.skills.length === 0) return;
        setCatalog(res.skills.map((s) => s.name));
      })
      .catch(() => {
        // Keep curated fallback skill chips if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage('');

    if (skillsHave.length === 0 || skillsWant.length === 0) {
      setErrorMessage(
        'Add at least one skill you have and one skill you want to learn.'
      );
      return;
    }

    const cleanUsername = username.trim().toLowerCase();
    if (cleanUsername && !/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
      setErrorMessage(
        'Username must be 3–24 characters using only lowercase letters, numbers, and underscores.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await completeOnboarding({
        ...(cleanUsername ? { username: cleanUsername } : {}),
        college,
        city,
        bio,
        skillsHave,
        skillsWant,
      });
      navigate('/', { replace: true });
    } catch (err) {
      setErrorMessage(err.message || 'Could not save your profile.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh text-[#FAFAFA] px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-[#6366F1] text-white flex items-center justify-center font-bold text-xs select-none">
              SM
            </div>
            <span className="text-sm font-semibold tracking-tight text-[#FAFAFA]">
              SkillMate
            </span>
          </div>

          {user?.onboardingCompleted && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/profile')}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to profile</span>
            </Button>
          )}
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight text-[#FAFAFA]">
            Set up your skill exchange.
          </h1>
          <p className="text-sm text-[#A1A1AA] max-w-[54ch]">
            Tell peers what you can teach, what you want to pick up next, and where you study.
          </p>
        </div>

        <Card className="p-5 sm:p-6">
          <form onSubmit={handleSubmit} className="space-y-6">
            <Input
              id="onboarding-username"
              name="username"
              label="Username"
              hint="3–24 chars: lowercase letters, numbers, underscores"
              placeholder="maya_lin"
              spellCheck={false}
              minLength={3}
              maxLength={24}
              value={username}
              onChange={(e) =>
                setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
              }
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                id="college"
                name="college"
                label="College or university"
                placeholder="NYU Tandon / IIT Delhi"
                required
                minLength={2}
                value={college}
                onChange={(e) => setCollege(e.target.value)}
              />
              <Input
                id="city"
                name="city"
                label="City"
                placeholder="New York"
                required
                minLength={2}
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="bio"
                  className="text-xs font-semibold tracking-wide text-[#A1A1AA]"
                >
                  Short bio
                </label>
                <span className="text-xs text-[#71717A] tabular-nums">
                  {bio.length}/280
                </span>
              </div>
              <textarea
                id="bio"
                name="bio"
                rows={3}
                maxLength={280}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="CS junior building React interfaces, looking to swap frontend reviews for product design or SQL practice."
                className="studio-input w-full rounded-xl bg-[#09090B] border border-white/[0.08] focus:border-[#6366F1]/80 px-3.5 py-2.5 text-[15px] text-[#FAFAFA] placeholder:text-[#71717A] resize-none transition-colors"
              />
            </div>

            <div className="border-t border-white/[0.08] pt-5">
              <SkillPicker
                title="Skills I Have"
                description="Topics you can mentor, review, or practice with another student."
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
                description="Topics you are actively learning and want to swap for."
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

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={submitting}
                className="w-full sm:w-auto"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Save &amp; enter studio</span>
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
