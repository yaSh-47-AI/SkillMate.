import { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from './Button.jsx';

export const FALLBACK_SKILLS = [
  'React',
  'TypeScript',
  'Node.js',
  'PostgreSQL',
  'Python',
  'Tailwind CSS',
  'UI/UX Design',
  'Figma',
  'Machine Learning',
  'SQL Analytics',
  'Product Strategy',
  'Technical Writing',
  'Public Speaking',
  'Video Editing',
];

export function SkillPicker({
  title,
  description,
  selected,
  onAdd,
  onRemove,
  catalog = FALLBACK_SKILLS,
  tone = 'have',
}) {
  const [draft, setDraft] = useState('');

  const selectedLower = useMemo(
    () => new Set(selected.map((item) => item.toLowerCase())),
    [selected]
  );

  const suggestions = useMemo(() => {
    const query = draft.trim().toLowerCase();
    return catalog
      .filter((name) => !selectedLower.has(name.toLowerCase()))
      .filter((name) => !query || name.toLowerCase().includes(query))
      .slice(0, 10);
  }, [catalog, draft, selectedLower]);

  const commitDraft = () => {
    const cleaned = draft.trim().replace(/\s+/g, ' ');
    if (!cleaned) return;
    if (!selectedLower.has(cleaned.toLowerCase()) && selected.length < 10) {
      onAdd(cleaned);
    }
    setDraft('');
  };

  const chipStyle =
    tone === 'have'
      ? 'bg-[#C5D9A9]/15 text-[#C5D9A9] border border-[#C5D9A9]/30'
      : 'bg-[#171D1A] text-[#F2F5F3] border border-white/[0.12]';

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#F2F5F3]">{title}</h2>
          {description && (
            <p className="text-xs text-[#9CA8A2] mt-0.5">{description}</p>
          )}
        </div>
        <span className="text-xs text-[#6B7671] tabular-nums shrink-0">
          {selected.length}/10
        </span>
      </div>

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selected.map((skill) => (
            <span
              key={skill}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${chipStyle}`}
            >
              <span>{skill}</span>
              <button
                type="button"
                onClick={() => onRemove(skill)}
                aria-label={`Remove ${skill}`}
                className="rounded-full p-0.5 hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitDraft();
            }
          }}
          placeholder="Type a skill or pick below..."
          aria-label={title}
          className="studio-input flex-1 min-w-0 min-h-[44px] rounded-xl bg-[#080B0A] border border-white/[0.09] focus:border-[#C5D9A9]/70 px-3.5 py-2 text-sm text-[#F2F5F3] placeholder:text-[#6B7671]"
        />
        <Button
          type="button"
          variant="secondary"
          onClick={commitDraft}
          disabled={!draft.trim() || selected.length >= 10}
          className="shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add</span>
        </Button>
      </div>

      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((name) => (
            <button
              key={name}
              type="button"
              disabled={selected.length >= 10}
              onClick={() => onAdd(name)}
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs text-[#9CA8A2] bg-[#080B0A] border border-white/[0.07] hover:border-white/[0.16] hover:text-[#F2F5F3] transition-colors cursor-pointer disabled:opacity-40"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              <span>{name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
