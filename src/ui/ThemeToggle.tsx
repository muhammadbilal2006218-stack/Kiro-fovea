import type { Theme } from '../theme/theme';

interface Props {
  theme: Theme;
  onChange: (theme: Theme) => void;
}

export function ThemeToggle({ theme, onChange }: Props) {
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <div className="flex items-center gap-2 text-xs" role="group" aria-label="Appearance">
      <span className="text-ink/80">APPEARANCE</span>
      <button
        type="button"
        className="btn"
        aria-label={`Switch to ${next} mode`}
        aria-pressed={theme === 'light'}
        onClick={() => onChange(next)}
      >
        {theme === 'dark' ? 'Dark mode' : 'Light mode'}
      </button>
    </div>
  );
}
