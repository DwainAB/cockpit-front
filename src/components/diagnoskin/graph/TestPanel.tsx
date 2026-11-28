import { ActionIcon, Alert, Badge, Button, Card, Checkbox, CloseButton, Group, ScrollArea, SegmentedControl, Stack, Text, Tooltip, UnstyledButton } from '@mantine/core';
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconCircleCheck,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerSkipBack,
  IconPlayerSkipForward,
  IconPlayerTrackNext,
  IconPlayerTrackPrev,
  IconRefresh,
  IconStethoscope,
} from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type Draft, questionName } from '../questionnaireDraft';
import { type AutoReport, type Emphasis, MAX_SCENARIOS, type Outcome, type Run, runAutomatic, runEmphasis, Simulator } from './simulate';

interface Props {
  draft: Draft;
  /** Parcours à mettre en valeur sur le graphe (null : rien). */
  onEmphasis: (e: Emphasis | null) => void;
  onClose: () => void;
}

const outcomeLabel = (d: Draft, o: Outcome | null) => {
  if (!o) return { label: 'En cours', color: 'gray' };
  if (o.kind === 'pharmacist') {
    const end = d.ends.find((e) => e.key === o.endKey);
    return { label: `Orientation pharmacien${end ? ` · « ${end.message.slice(0, 40)}${end.message.length > 40 ? '…' : ''} »` : ''}`, color: 'red' };
  }
  if (o.kind === 'loop') return { label: 'Boucle', color: 'orange' };
  return { label: 'Fin du parcours · récap + analyse IA', color: 'teal' };
};

/** Libellés des réponses choisies à une étape. */
const choiceText = (d: Draft, questionKey: string, optionKeys: string[]) => {
  const q = d.questions.find((x) => x.key === questionKey);
  return q ? q.options.filter((o) => optionKeys.includes(o.key)).map((o) => o.label.trim() || 'Réponse sans libellé').join(' + ') : '';
};

/** Tester le parcours sans IA : à la main (on répond comme sur la borne) ou automatiquement (tous les choix possibles). */
export function TestPanel({ draft, onEmphasis, onClose }: Props) {
  const [mode, setMode] = useState<'manual' | 'auto'>('auto');

  return (
    <Card padding="md" withBorder h="100%" style={{ display: 'flex', flexDirection: 'column' }}>
      <Group justify="space-between" mb="sm" wrap="nowrap">
        <Text fw={700}>Tester le parcours</Text>
        <CloseButton onClick={onClose} aria-label="Fermer le test" />
      </Group>
      <SegmentedControl
        fullWidth
        size="xs"
        mb="sm"
        value={mode}
        onChange={(v) => setMode(v as 'manual' | 'auto')}
        data={[
          { value: 'auto', label: 'Automatique' },
          { value: 'manual', label: 'Manuel' },
        ]}
      />
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {mode === 'manual' ? <ManualTest draft={draft} onEmphasis={onEmphasis} /> : <AutoTest draft={draft} onEmphasis={onEmphasis} />}
      </div>
    </Card>
  );
}

function ManualTest({ draft, onEmphasis }: { draft: Draft; onEmphasis: Props['onEmphasis'] }) {
  const sim = useMemo(() => new Simulator(draft), [draft]);
  const [run, setRun] = useState<Run>(() => sim.start());
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    setRun(sim.start());
    setPicked([]);
  }, [sim]);
  useEffect(() => {
    onEmphasis(runEmphasis(run, run.steps.length));
  }, [run, onEmphasis]);

  const q = run.pending ? sim.question(run.pending) : null;
  const answer = (keys: string[]) => {
    setRun(sim.answer(run, keys));
    setPicked([]);
  };
  const back = () => {
    const replay = run.steps.slice(0, -1).reduce((r, s) => sim.answer(r, s.optionKeys), sim.start());
    setRun(replay);
    setPicked([]);
  };
  const outcome = outcomeLabel(draft, run.outcome);

  return (
    <Stack gap="sm" style={{ flex: 1, minHeight: 0 }}>
      <Text size="xs" c="dimmed">
        Répondez comme le patient sur la borne : le parcours s’allume en vert sur le graphe.
      </Text>
      {q ? (
        <Card withBorder padding="sm" bg="var(--mantine-color-green-0)">
          <Text size="xs" c="dimmed" mb={4}>
            Question {run.steps.length + 1}
          </Text>
          <Text fw={600} size="sm" mb="sm">
            {questionName(q)}
          </Text>
          {q.format === 'MULTIPLE' ? (
            <Stack gap={6}>
              {q.options.map((o) => (
                <Checkbox
                  key={o.key}
                  size="xs"
                  label={o.label.trim() || 'Réponse sans libellé'}
                  checked={picked.includes(o.key)}
                  onChange={(e) => setPicked(e.currentTarget.checked ? [...picked, o.key] : picked.filter((k) => k !== o.key))}
                />
              ))}
              <Button size="xs" mt={4} disabled={!picked.length} onClick={() => answer(picked)}>
                Valider
              </Button>
            </Stack>
          ) : (
            <Stack gap={6}>
              {q.options.map((o) => (
                <Button key={o.key} size="xs" variant="default" justify="flex-start" onClick={() => answer([o.key])}>
                  {o.label.trim() || 'Réponse sans libellé'}
                </Button>
              ))}
            </Stack>
          )}
        </Card>
      ) : (
        <Alert color={outcome.color} variant="light" icon={run.outcome?.kind === 'pharmacist' ? <IconStethoscope size={18} /> : <IconCircleCheck size={18} />} title="Parcours terminé">
          {outcome.label}
        </Alert>
      )}
      <Group gap="xs">
        <Button size="xs" variant="default" leftSection={<IconArrowBackUp size={14} />} disabled={!run.steps.length} onClick={back}>
          Réponse précédente
        </Button>
        <Button size="xs" variant="default" leftSection={<IconRefresh size={14} />} onClick={() => setRun(sim.start())}>
          Recommencer
        </Button>
      </Group>
      {run.steps.length > 0 && (
        <ScrollArea style={{ flex: 1 }} type="auto">
          <Stack gap={4}>
            {run.steps.map((s, i) => (
              <Text key={i} size="xs">
                <b>{i + 1}.</b> {questionName(sim.question(s.questionKey)!)} → <Text span c="green.8" fw={600} size="xs">{choiceText(draft, s.questionKey, s.optionKeys)}</Text>
              </Text>
            ))}
          </Stack>
        </ScrollArea>
      )}
    </Stack>
  );
}

function AutoTest({ draft, onEmphasis }: { draft: Draft; onEmphasis: Props['onEmphasis'] }) {
  const report: AutoReport = useMemo(() => runAutomatic(draft), [draft]);
  const [active, setActive] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  /** Lecture enchaînée de tous les parcours, l'un après l'autre. */
  const [playAll, setPlayAll] = useState(false);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const scenario = report.scenarios[active] ?? null;
  const last = scenario ? scenario.steps.length : 0;

  useEffect(() => {
    setActive(0);
    setStep(0);
    setPlaying(false);
    setPlayAll(false);
  }, [report]);
  // Le parcours en cours reste visible dans la liste.
  // Accolades obligatoires : dans les Chrome récents, scrollIntoView renvoie une promesse, que React prendrait pour un nettoyage.
  useEffect(() => {
    void itemRefs.current[active]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [active]);
  useEffect(() => {
    onEmphasis(scenario ? runEmphasis(scenario, step) : null);
  }, [scenario, step, onEmphasis]);
  // Lecture : une étape toutes les 0,9 s. En fin de parcours : arrêt, ou parcours suivant si on lance tout.
  useEffect(() => {
    if (!playing) return;
    if (step >= last) {
      if (playAll && active < report.scenarios.length - 1) {
        const t = setTimeout(() => {
          setActive((a) => a + 1);
          setStep(0);
        }, 1400);
        return () => clearTimeout(t);
      }
      setPlaying(false);
      setPlayAll(false);
      return;
    }
    const t = setTimeout(() => setStep((s) => s + 1), 900);
    return () => clearTimeout(t);
  }, [playing, playAll, step, last, active, report.scenarios.length]);

  const pick = (i: number) => {
    setPlayAll(false);
    setActive(i);
    setStep(0);
    setPlaying(true);
  };
  const launchAll = () => {
    setActive(0);
    setStep(0);
    setPlayAll(true);
    setPlaying(true);
  };
  const stopAll = () => {
    setPlayAll(false);
    setPlaying(false);
  };

  const counts = {
    complete: report.scenarios.filter((s) => s.outcome?.kind === 'complete').length,
    pharmacist: report.scenarios.filter((s) => s.outcome?.kind === 'pharmacist').length,
  };
  const problems = [
    ...report.unreachedQuestions.map((k) => `Jamais posée : « ${questionName(draft.questions.find((q) => q.key === k)!)} »`),
    ...report.unreachedEnds.map(() => 'Une carte « orientation pharmacien » n’est atteinte par aucun parcours'),
    ...(report.loops ? [`${report.loops} parcours tournent en boucle`] : []),
  ];
  const asked = draft.questions.length - report.unreachedQuestions.length;

  return (
    <Stack gap="sm" style={{ flex: 1, minHeight: 0 }}>
      <Group gap={6}>
        <Badge variant="light" color="night" tt="none">
          {report.scenarios.length} parcours testés
        </Badge>
        <Tooltip label="Nombre total de combinaisons de réponses possibles. Les parcours testés couvrent chaque question et chaque réponse au moins une fois.">
          <Badge variant="outline" color="gray" tt="none">
            {report.possible.toLocaleString('fr-FR')} possibles
          </Badge>
        </Tooltip>
        <Badge variant="light" color="teal" tt="none">
          {counts.complete} analyse IA
        </Badge>
        <Badge variant="light" color="red" tt="none">
          {counts.pharmacist} pharmacien
        </Badge>
        <Badge variant="light" color={asked === draft.questions.length ? 'green' : 'orange'} tt="none">
          {asked}/{draft.questions.length} questions posées
        </Badge>
        <Tooltip label="Réponses essayées au moins une fois par les parcours testés, sur toutes les réponses des questions qui peuvent être posées.">
          <Badge variant="light" color={report.covered === report.coverable ? 'green' : 'orange'} tt="none">
            {report.covered}/{report.coverable} réponses essayées
          </Badge>
        </Tooltip>
      </Group>
      {problems.length > 0 ? (
        <Alert color="orange" variant="light" icon={<IconAlertTriangle size={16} />} p="xs" title="Points à vérifier">
          <Stack gap={2}>
            {problems.map((p, i) => (
              <Text key={i} size="xs">
                {p}
              </Text>
            ))}
          </Stack>
        </Alert>
      ) : (
        <Alert color="green" variant="light" icon={<IconCircleCheck size={16} />} p="xs">
          <Text size="xs">Chaque question est posée dans au moins un parcours, et chaque parcours se termine.</Text>
        </Alert>
      )}
      {report.covered < report.coverable && (
        <Text size="xs" c="dimmed">
          Certaines réponses n’ont pas pu être essayées dans la limite de {MAX_SCENARIOS} parcours.
        </Text>
      )}

      <Group gap="xs" grow>
        {playAll ? (
          <Button size="xs" color="green" variant="light" leftSection={<IconPlayerPause size={14} />} onClick={stopAll}>
            Arrêter ({active + 1}/{report.scenarios.length})
          </Button>
        ) : (
          <Button size="xs" color="green" leftSection={<IconPlayerPlay size={14} />} disabled={!report.scenarios.length} onClick={launchAll}>
            Lancer tous les parcours
          </Button>
        )}
      </Group>

      {scenario && (
        <Card withBorder padding="xs">
          <Group justify="space-between" wrap="nowrap">
            <Text size="xs" fw={600}>
              Parcours {active + 1} · étape {Math.min(step + 1, last + 1)}/{last + 1}
            </Text>
            <Group gap={2} wrap="nowrap">
              <Tooltip label="Début">
                <ActionIcon size="sm" variant="subtle" onClick={() => setStep(0)} aria-label="Début du parcours">
                  <IconPlayerSkipBack size={14} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label="Étape précédente">
                <ActionIcon size="sm" variant="subtle" disabled={step === 0} onClick={() => setStep((s) => s - 1)} aria-label="Étape précédente">
                  <IconPlayerTrackPrev size={14} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={playing ? 'Pause' : 'Lecture'}>
                <ActionIcon size="sm" variant="filled" color="green" onClick={() => {
                    setPlayAll(false);
                    if (step >= last) {
                      setStep(0);
                      setPlaying(true);
                    } else setPlaying(!playing || playAll);
                  }} aria-label="Lecture">
                  {playing && !playAll ? <IconPlayerPause size={14} /> : <IconPlayerPlay size={14} />}
                </ActionIcon>
              </Tooltip>
              <Tooltip label="Étape suivante">
                <ActionIcon size="sm" variant="subtle" disabled={step >= last} onClick={() => setStep((s) => s + 1)} aria-label="Étape suivante">
                  <IconPlayerTrackNext size={14} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label="Fin">
                <ActionIcon size="sm" variant="subtle" onClick={() => setStep(last)} aria-label="Fin du parcours">
                  <IconPlayerSkipForward size={14} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>
          <Text size="xs" c="dimmed" mt={4}>
            {step < last
              ? `${questionName(draft.questions.find((q) => q.key === scenario.steps[step].questionKey)!)} → ${choiceText(draft, scenario.steps[step].questionKey, scenario.steps[step].optionKeys)}`
              : outcomeLabel(draft, scenario.outcome).label}
          </Text>
        </Card>
      )}

      <ScrollArea style={{ flex: 1 }} type="auto">
        <Stack gap={4}>
          {report.scenarios.map((s, i) => {
            const o = outcomeLabel(draft, s.outcome);
            return (
              <UnstyledButton
                key={i}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                onClick={() => pick(i)}
                p={6}
                style={{ borderRadius: 6, border: `1px solid ${i === active ? 'var(--mantine-color-green-5)' : 'var(--app-border)'}`, background: i === active ? 'var(--mantine-color-green-0)' : undefined }}
              >
                <Group gap={6} wrap="nowrap" mb={2}>
                  <Text size="xs" fw={700}>
                    #{i + 1}
                  </Text>
                  <Badge size="xs" variant="light" color={o.color} tt="none">
                    {s.outcome?.kind === 'pharmacist' ? 'Pharmacien' : s.outcome?.kind === 'loop' ? 'Boucle' : 'Analyse IA'}
                  </Badge>
                  <Text size="xs" c="dimmed">
                    {s.steps.length} question{s.steps.length > 1 ? 's' : ''}
                  </Text>
                </Group>
                <Text size="xs" lineClamp={2}>
                  {s.steps.map((st) => choiceText(draft, st.questionKey, st.optionKeys)).join(' → ')}
                </Text>
              </UnstyledButton>
            );
          })}
        </Stack>
      </ScrollArea>
    </Stack>
  );
}
