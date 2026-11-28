import { Button, Group, Modal, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

interface Props {
  dirty: boolean;
  /** Enregistre ; renvoie vrai si l'enregistrement a réussi (on peut alors partir). */
  onSave: () => Promise<boolean>;
}

/**
 * Prévient avant de perdre un travail non enregistré :
 * - fermeture ou rechargement de l'onglet (alerte du navigateur) ;
 * - clic sur un lien du cockpit (menu, fil d'Ariane…) ou appel à `confirmLeave` : fenêtre au milieu de l'écran.
 */
export function useUnsavedChangesGuard({ dirty, onSave }: Props) {
  const navigate = useNavigate();
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [saving, setSaving] = useState(false);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    // Liens internes : interceptés avant React Router (phase de capture).
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest('a');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname + url.search === window.location.pathname + window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      setPending(() => () => navigate(url.pathname + url.search + url.hash));
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [navigate]);

  /** Exécute `leave` tout de suite, ou après confirmation s'il y a des modifications non enregistrées. */
  const confirmLeave = useCallback((leave: () => void) => (dirtyRef.current ? setPending(() => leave) : leave()), []);

  const modal = (
    <Modal opened={pending !== null} onClose={() => setPending(null)} centered withCloseButton={false} size="md" overlayProps={{ blur: 2 }}>
      <Stack gap="md" align="center" ta="center" py="sm">
        <ThemeIcon size={52} radius="xl" color="orange" variant="light">
          <IconAlertTriangle size={30} />
        </ThemeIcon>
        <Text fw={700} size="lg">
          Modifications non enregistrées
        </Text>
        <Text size="sm" c="dimmed">
          Si vous quittez cette page maintenant, tout ce que vous avez modifié depuis le dernier enregistrement sera perdu. Enregistrez votre travail avant de partir.
        </Text>
        <Group justify="center" gap="sm" mt="xs">
          <Button variant="default" onClick={() => setPending(null)} disabled={saving}>
            Rester sur la page
          </Button>
          <Button
            color="red"
            variant="light"
            disabled={saving}
            onClick={() => {
              const leave = pending;
              dirtyRef.current = false;
              setPending(null);
              leave?.();
            }}
          >
            Quitter sans enregistrer
          </Button>
          <Button
            loading={saving}
            onClick={async () => {
              setSaving(true);
              const ok = await onSave();
              setSaving(false);
              if (!ok) return setPending(null);
              const leave = pending;
              dirtyRef.current = false;
              setPending(null);
              leave?.();
            }}
          >
            Enregistrer et quitter
          </Button>
        </Group>
      </Stack>
    </Modal>
  );

  return { confirmLeave, modal };
}
