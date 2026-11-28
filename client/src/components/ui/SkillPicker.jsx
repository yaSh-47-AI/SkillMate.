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
      ? 'bg-[#6366F1]/15 text-[#818CF8] border border-[#6366F1]/30'
      : 'bg-[#18181B] text-[#FAFAFA] border border-white/[0.1]';

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-[#FAFAFA]">{title}</h2>
          {description && (
            <p className="text-xs text-[#A1A1AA] mt-0.5">{description}</p>
          )}
        </div>
        <span className="text-xs text-[#71717A] tabular-nums shrink-0">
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
          className="studio-input flex-1 min-w-0 min-h-[44px] rounded-xl bg-[#09090B] border border-white/[0.08] focus:border-[#6366F1]/80 px-3.5 py-2 text-sm text-[#FAFAFA] placeholder:text-[#71717A] transition-colors"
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
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs text-[#A1A1AA] bg-[#09090B] border border-white/[0.08] hover:border-[#6366F1]/40 hover:text-[#FAFAFA] active:scale-[0.98] transition duration-150 cursor-pointer disabled:opacity-40"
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
