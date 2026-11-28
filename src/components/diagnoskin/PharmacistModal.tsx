import { Button, Group, Modal, PasswordInput, Stack, Text, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { useEffect, useState } from 'react';
import { diagnoskinApi } from '@/api/diagnoskin';
import { notifySuccess } from '@/lib/notify';

interface Props {
  pharmacyId: string;
  opened: boolean;
  onClose: () => void;
  onSaved: () => void;
}

/** Compte pharmacien d'une officine : il se connecte au dashboard Diagnoskin avec ces identifiants. */
export function PharmacistModal({ pharmacyId, opened, onClose, onSaved }: Props) {
  const [saving, setSaving] = useState(false);
  const form = useForm({
    initialValues: { fullName: '', email: '', password: '' },
    validate: {
      fullName: (v) => (v.trim() ? null : 'Nom requis'),
      email: (v) => (/^\S+@\S+\.\S+$/.test(v.trim()) ? null : 'E-mail invalide'),
      password: (v) => (v.length >= 8 ? null : '8 caractères minimum'),
    },
  });

  useEffect(() => {
    if (opened) form.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  const submit = form.onSubmit(async (v) => {
    setSaving(true);
    try {
      await diagnoskinApi.createPharmacist(pharmacyId, { fullName: v.fullName.trim(), email: v.email.trim(), password: v.password });
      notifySuccess('Compte créé', `Transmettez ses identifiants à ${v.fullName.trim()}.`);
      onSaved();
      onClose();
    } catch {
      // Erreur déjà signalée par une notification.
    } finally {
      setSaving(false);
    }
  });

  return (
    <Modal opened={opened} onClose={onClose} title="Nouveau compte pharmacien" centered>
      <form onSubmit={submit}>
        <Stack gap="sm">
          <TextInput label="Nom complet" placeholder="Dr. Martin" required data-autofocus {...form.getInputProps('fullName')} />
          <TextInput label="E-mail" type="email" placeholder="dr.martin@pharmacie-centrale.fr" required {...form.getInputProps('email')} />
          <PasswordInput label="Mot de passe" required {...form.getInputProps('password')} />
          <Text size="xs" c="dimmed">
            Le pharmacien pourra le changer depuis les paramètres de son dashboard.
          </Text>
          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={onClose} disabled={saving}>
              Annuler
            </Button>
            <Button type="submit" loading={saving}>
              Créer le compte
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
