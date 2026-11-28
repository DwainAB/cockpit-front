import { Button, Group, Modal, Select, Stack, Text } from '@mantine/core';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/api';
import { paths, PROJECT_IDS, specialtyLabel } from '@/core';
import { useStore } from '@/store';

/** Choix de l'agent avec qui concevoir un questionnaire, puis ouverture de la discussion. */
export function DesignWithAiModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const project = useStore((s) => s.projects.find((p) => p.id === PROJECT_IDS.diagnoskin));
  const allAgents = useStore((s) => s.agents);
  // Le pharmacien en premier : c'est son rôle de concevoir les questionnaires.
  const agents = allAgents.filter((a) => project?.agentIds.includes(a.id)).sort((a, b) => Number(b.kind === 'pharmacist') - Number(a.kind === 'pharmacist'));
  const [agentId, setAgentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (opened && !agentId) setAgentId(agents[0]?.id ?? null);
  }, [opened, agentId, agents]);

  const start = async () => {
    if (!agentId) return;
    setBusy(true);
    try {
      const conv = await api.conversations.startQuestionnaire(agentId);
      onClose();
      navigate(paths.discussions(conv.id, PROJECT_IDS.diagnoskin));
    } catch {
      // Erreur déjà signalée par une notification.
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title="Concevoir un questionnaire avec l’IA" centered>
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          Vous discutez du sujet avec l’agent : il vous pose ses questions, propose une version complète (questions, réponses, conditions, sauts, fins de parcours) et
          l’ajuste avec vous. Rien n’est créé dans Diagnoskin avant votre validation.
        </Text>
        <Select
          label="Agent"
          allowDeselect={false}
          value={agentId}
          onChange={setAgentId}
          data={agents.map((a) => ({ value: a.id, label: `${a.name} · ${specialtyLabel(a.kind)}` }))}
          description="Son modèle de conversation se règle dans la page Agents."
        />
        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button onClick={start} loading={busy} disabled={!agentId}>
            Commencer la discussion
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
