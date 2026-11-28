import { Button, Group, Modal, SimpleGrid, Stack, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { useEffect, useState } from 'react';
import { diagnoskinApi, type PharmacyDetail } from '@/api/diagnoskin';
import { notifySuccess } from '@/lib/notify';

interface Props {
  /** Pharmacie à modifier ; `null` : nouvelle pharmacie. */
  pharmacy: PharmacyDetail | null;
  opened: boolean;
  onClose: () => void;
  onSaved: (id: string) => void;
}

/** Création ou modification d'une pharmacie Diagnoskin. L'identifiant (slug) est déduit du nom s'il est vide. */
export function PharmacyModal({ pharmacy, opened, onClose, onSaved }: Props) {
  const [saving, setSaving] = useState(false);
  const form = useForm({
    initialValues: { name: '', slug: '', address: '', city: '' },
    validate: { name: (v) => (v.trim() ? null : 'Nom requis') },
  });

  useEffect(() => {
    if (!opened) return;
    form.setValues({ name: pharmacy?.name ?? '', slug: pharmacy?.slug ?? '', address: pharmacy?.address ?? '', city: pharmacy?.city ?? '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, pharmacy]);

  const submit = form.onSubmit(async (v) => {
    const input = { name: v.name.trim(), slug: v.slug.trim() || undefined, address: v.address.trim() || undefined, city: v.city.trim() || undefined };
    setSaving(true);
    try {
      const saved = pharmacy ? await diagnoskinApi.updatePharmacy(pharmacy.id, input) : await diagnoskinApi.createPharmacy(input);
      notifySuccess(pharmacy ? 'Pharmacie modifiée' : 'Pharmacie créée');
      onSaved(saved.id);
      onClose();
    } catch {
      // Erreur déjà signalée par une notification.
    } finally {
      setSaving(false);
    }
  });

  return (
    <Modal opened={opened} onClose={onClose} title={pharmacy ? `Modifier ${pharmacy.name}` : 'Nouvelle pharmacie'} centered>
      <form onSubmit={submit}>
        <Stack gap="sm">
          <TextInput label="Nom" placeholder="Pharmacie Centrale" required data-autofocus {...form.getInputProps('name')} />
          <TextInput label="Identifiant" description="Utilisé dans les liens ; déduit du nom si vide." placeholder="pharmacie-centrale" {...form.getInputProps('slug')} />
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput label="Adresse" placeholder="12 rue de la République" {...form.getInputProps('address')} />
            <TextInput label="Ville" placeholder="Paris" {...form.getInputProps('city')} />
          </SimpleGrid>
          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={onClose} disabled={saving}>
              Annuler
            </Button>
            <Button type="submit" loading={saving}>
              {pharmacy ? 'Enregistrer' : 'Créer la pharmacie'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
