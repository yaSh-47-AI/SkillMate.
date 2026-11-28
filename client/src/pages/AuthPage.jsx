import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Input } from '../components/ui/Input.jsx';
import { Button } from '../components/ui/Button.jsx';

export function AuthPage() {
  const { login, signup } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const isSignup = mode === 'signup';

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setErrorMessage('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    setSubmitting(true);

    try {
      const user = isSignup
        ? await signup({ fullName, email, password })
        : await login({ email, password });

      navigate(user.onboardingCompleted ? '/' : '/onboarding', { replace: true });
    } catch (err) {
      setErrorMessage(err.message || 'Unable to sign in right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#080B0A] text-[#F2F5F3] flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-[#C5D9A9] text-[#080B0A] flex items-center justify-center font-bold text-sm select-none">
            SM
          </div>
          <span className="text-base font-semibold tracking-tight text-[#F2F5F3]">
            SkillMate
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="font-editorial text-3xl sm:text-4xl font-medium tracking-tight text-[#F2F5F3]">
            {isSignup ? 'Join the peer studio.' : 'Welcome back.'}
          </h1>
          <p className="text-sm text-[#9CA8A2] leading-relaxed max-w-[42ch]">
            {isSignup
              ? 'Trade what you know for what you want to learn, join topic circles, and message peers in real time.'
              : 'Sign in to check your skill-swap matches, active circles, and direct messages.'}
          </p>
        </div>

        <Card className="p-5 sm:p-6">
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#080B0A] border border-white/[0.07] mb-6"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isSignup}
              onClick={() => switchMode('login')}
              className={`min-h-[40px] rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                !isSignup
                  ? 'bg-[#C5D9A9] text-[#080B0A]'
                  : 'text-[#9CA8A2] hover:text-[#F2F5F3]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isSignup}
              onClick={() => switchMode('signup')}
              className={`min-h-[40px] rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                isSignup
                  ? 'bg-[#C5D9A9] text-[#080B0A]'
                  : 'text-[#9CA8A2] hover:text-[#F2F5F3]'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignup && (
              <Input
                id="fullName"
                name="fullName"
                type="text"
                label="Full name"
                placeholder="Maya Lin"
                autoComplete="name"
                enterKeyHint="next"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            )}

            <Input
              id="email"
              name="email"
              type="email"
              label="Email address"
              placeholder="maya@university.edu"
              autoComplete="username"
              spellCheck={false}
              enterKeyHint="next"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <Input
              id={isSignup ? 'new-password' : 'current-password'}
              name="password"
              type="password"
              label="Password"
              hint={isSignup ? 'Minimum 8 characters' : undefined}
              placeholder="••••••••"
              autoComplete={isSignup ? 'new-password' : 'current-password'}
              enterKeyHint="done"
              required
              minLength={isSignup ? 8 : 1}
              showPasswordToggle
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-[#F87171]/10 border border-[#F87171]/25 px-3.5 py-2.5 text-xs text-[#F87171]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              className="w-full mt-2"
            >
              <span>{isSignup ? 'Create account' : 'Sign in'}</span>
              {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
