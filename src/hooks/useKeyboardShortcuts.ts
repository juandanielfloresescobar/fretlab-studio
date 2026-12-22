import { useEffect } from 'react';

export interface StudioShortcutHandlers {
  onSelectPresetIndex: (index: number) => void; // 0..9 mapped from keys '1'..'9','0'
  onTogglePlaySpace: () => void;
  onToggleMetronome: () => void;
  onToggleRecord: () => void;
  onJumpTuner: () => void;
  onToggleGuide: () => void;
  onToggleTheme: () => void;
  onToggleHelp: () => void;
}

/**
 * Global keyboard shortcuts so the player can control presets, metronome,
 * recording, theme, and transport without putting down their guitar pick.
 */
export function useKeyboardShortcuts(handlers: StudioShortcutHandlers): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        handlers.onSelectPresetIndex(Number(e.key) - 1);
        return;
      }
      if (e.key === '0') {
        e.preventDefault();
        handlers.onSelectPresetIndex(9);
        return;
      }

      switch (e.key.toLowerCase()) {
        case ' ':
          e.preventDefault();
          handlers.onTogglePlaySpace();
          break;
        case 'm':
          e.preventDefault();
          handlers.onToggleMetronome();
          break;
        case 'r':
          e.preventDefault();
          handlers.onToggleRecord();
          break;
        case 't':
          e.preventDefault();
          handlers.onJumpTuner();
          break;
        case 'g':
          e.preventDefault();
          handlers.onToggleGuide();
          break;
        case 'd':
          e.preventDefault();
          handlers.onToggleTheme();
          break;
        case '?':
        case 'h':
          e.preventDefault();
          handlers.onToggleHelp();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlers]);
}
