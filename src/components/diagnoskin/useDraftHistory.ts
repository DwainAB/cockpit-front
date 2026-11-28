import { useCallback, useRef, useState } from 'react';

const COALESCE_MS = 600;
const LIMIT = 200;

/**
 * Valeur avec historique (annuler / rétablir). Les changements rapprochés (frappe au clavier) sont regroupés
 * en une seule étape, pour qu'annuler ne retire pas une lettre à la fois.
 */
export function useDraftHistory<T>(initial: T | null) {
  const [state, setState] = useState<{ past: T[]; present: T | null; future: T[] }>({ past: [], present: initial, future: [] });
  const last = useRef(0);

  const set = useCallback((next: T) => {
    setState((s) => {
      if (s.present === null) return { past: [], present: next, future: [] };
      const now = Date.now();
      const coalesce = now - last.current < COALESCE_MS && s.past.length > 0;
      last.current = now;
      return { past: coalesce ? s.past : [...s.past, s.present].slice(-LIMIT), present: next, future: [] };
    });
  }, []);

  /** Remplace sans historique (chargement, après enregistrement). */
  const reset = useCallback((value: T) => {
    last.current = 0;
    setState({ past: [], present: value, future: [] });
  }, []);

  const undo = useCallback(() => {
    last.current = 0;
    setState((s) => (s.past.length && s.present !== null ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] } : s));
  }, []);

  const redo = useCallback(() => {
    last.current = 0;
    setState((s) => (s.future.length && s.present !== null ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s));
  }, []);

  return { value: state.present, set, reset, undo, redo, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}
