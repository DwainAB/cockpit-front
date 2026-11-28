import { ActionIcon, Alert, Badge, Button, Group, List, Modal, Paper, Select, Stack, Switch, TagsInput, Text, Textarea, TextInput, Tooltip } from '@mantine/core';
import { IconAlertTriangle, IconArrowBackUp, IconArrowForwardUp, IconDeviceFloppy, IconLanguage, IconPencil, IconPlayerPlay, IconTrash } from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api';
import { diagnoskinApi, type QuestionnaireDetail, type QuestionnaireSection } from '@/api/diagnoskin';
import { autoLayout, QuestionnaireGraph } from '@/components/diagnoskin/graph/QuestionnaireGraph';
import { downstreamEmphasis, type Emphasis } from '@/components/diagnoskin/graph/simulate';
import { TestPanel } from '@/components/diagnoskin/graph/TestPanel';
import { EndEditor, QuestionEditor } from '@/components/diagnoskin/QuestionEditor';
import {
  ancestorsOf,
  draftErrors,
  emptyDraft,
  fromDetail,
  fromSpec,
  newKey,
  orderedQuestions,
  questionIssues,
  removeEnd,
  removeQuestion,
  replaceQuestion,
  toInput,
  type Draft,
} from '@/components/diagnoskin/questionnaireDraft';
import { DiagnoskinState, sectionLabel } from '@/components/diagnoskin/shared';
import { useUnsavedChangesGuard } from '@/components/diagnoskin/UnsavedChangesGuard';
import { useDraftHistory } from '@/components/diagnoskin/useDraftHistory';
import { ConfirmModal, PageHeader } from '@/components/ui';
import { fmtDateTime, paths } from '@/core';
import { useRemote } from '@/hooks/useRemote';
import { notifySuccess } from '@/lib/notify';
import { useStore } from '@/store';

/** Saisie en cours dans un champ : Ctrl+Z y reste celui du navigateur. */
const typingInField = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
};

/** Création ou modification d'un questionnaire : informations, puis parcours en graphe (cartes et flèches). */
export default function QuestionnaireEditorPage() {
  const { questionnaireId } = useParams();
  const navigate = useNavigate();
  // Proposition d'une discussion avec un agent, à retoucher avant de la créer.
  const [params] = useSearchParams();
  const discussionId = questionnaireId ? null : params.get('discussion');
  const proposed = useStore((s) => s.conversations.find((c) => c.id === discussionId)?.questionnaire?.spec ?? null);
  const existing = useRemote(() => (questionnaireId ? diagnoskinApi.questionnaire(questionnaireId) : Promise.resolve(null)), [questionnaireId]);
  /** Questionnaire d'une pharmacie : consultable et testable, pas modifiable. */
  const locked = Boolean(questionnaireId && existing.data && !existing.data.canEdit);

  const history = useDraftHistory<Draft>(questionnaireId ? null : autoLayout(proposed ? fromSpec(proposed) : emptyDraft(), true));
  const draft = history.value;
  const setDraft = history.set;
  /** État au dernier enregistrement (ou au chargement) : sert à savoir s'il reste des modifications. */
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(() => (questionnaireId || proposed ? null : JSON.stringify(history.value)));

  const [selected, setSelected] = useState<string | null>(null);
  const [focusOption, setFocusOption] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [testing, setTesting] = useState(false);
  const [testEmphasis, setTestEmphasis] = useState<Emphasis | null>(null);
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [showInfo, setShowInfo] = useState(!questionnaireId);
  const [translating, setTranslating] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(
    (detail: QuestionnaireDetail) => {
      const d = autoLayout(fromDetail(detail), true);
      history.reset(d);
      setSavedSnapshot(JSON.stringify(d));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [history.reset],
  );
  useEffect(() => {
    if (existing.data) load(existing.data);
  }, [existing.data, load]);

  const errors = useMemo(() => (draft ? draftErrors(draft) : []), [draft]);
  const issues = useMemo(() => (draft ? questionIssues(draft) : new Map<string, string[]>()), [draft]);
  const dirty = draft !== null && JSON.stringify(draft) !== savedSnapshot;

  /** Enregistre sans quitter la page ; renvoie le questionnaire enregistré, ou null en cas d'erreur. */
  const persist = useCallback(async (): Promise<QuestionnaireDetail | null> => {
    if (!draft) return null;
    if (errors.length) {
      setShowErrors(true);
      return null;
    }
    setSaving(true);
    try {
      const input = toInput(draft);
      const saved = questionnaireId ? await diagnoskinApi.updateQuestionnaire(questionnaireId, input) : await diagnoskinApi.createQuestionnaire(input);
      notifySuccess(questionnaireId ? 'Questionnaire enregistré' : 'Questionnaire créé', 'Les traductions (anglais, espagnol, arabe) sont générées par Diagnoskin.');
      if (discussionId && proposed) await api.conversations.linkQuestionnaire(discussionId, { id: saved.id, name: saved.name }).catch(() => undefined);
      setSavedSnapshot(JSON.stringify(draft));
      return saved;
    } catch {
      // Erreur déjà signalée par une notification.
      return null;
    } finally {
      setSaving(false);
    }
  }, [draft, errors.length, questionnaireId, discussionId, proposed]);

  const guard = useUnsavedChangesGuard({ dirty, onSave: async () => (await persist()) !== null });

  // Annuler / rétablir au clavier (hors saisie dans un champ, et pas pendant un test).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (testing || locked || typingInField(e) || !(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        history.undo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        history.redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [testing, locked, history.undo, history.redo]); // eslint-disable-line react-hooks/exhaustive-deps

  const onGraphChange = useCallback((d: Draft) => setDraft(d), [setDraft]);
  const select = useCallback((id: string | null) => {
    setSelected(id);
    setFocusOption(null);
  }, []);
  const onFocusOption = useCallback((questionKey: string, optionKey: string) => {
    setSelected(questionKey);
    setFocusOption((cur) => (cur === optionKey ? null : optionKey));
  }, []);
  const onToggleCollapse = useCallback((key: string) => {
    setCollapsed((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const onTestEmphasis = useCallback((e: Emphasis | null) => setTestEmphasis(e), []);

  if (!draft) return <DiagnoskinState loading={existing.loading} error={existing.error} onRetry={existing.reload} />;

  const readOnly = testing || locked;
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const question = readOnly ? null : (draft.questions.find((q) => q.key === selected) ?? null);
  const end = readOnly ? null : (draft.ends.find((e) => e.key === selected) ?? null);

  // Mise en valeur : le parcours testé (vert), sinon les chemins issus de la carte ou de la réponse sélectionnée (bleu).
  const emphasis = testing ? testEmphasis : question ? downstreamEmphasis(draft, question.key, focusOption) : null;

  const duplicateQuestion = (key: string) => {
    const q = draft.questions.find((x) => x.key === key);
    if (!q) return;
    const copy = { ...q, key: newKey('q'), title: `${q.title} (copie)`, options: q.options.map((o) => ({ ...o, key: newKey('o') })) };
    const p = draft.positions[key] ?? { x: 0, y: 0 };
    setDraft({ ...draft, questions: [...draft.questions, copy], positions: { ...draft.positions, [copy.key]: { x: p.x + 40, y: p.y + 40 } } });
    select(copy.key);
  };

  const save = async (close: boolean) => {
    const saved = await persist();
    if (!saved) return;
    if (close) navigate(paths.questionnaires());
    else if (!questionnaireId) navigate(paths.questionnaire(saved.id), { replace: true });
    else {
      load(saved);
      select(null);
    }
  };

  const startTest = () => {
    select(null);
    setCollapsed(new Set());
    setTesting(true);
  };

  const panelWidth = 380;
  const earlier = question ? orderedQuestions(draft).filter((q) => ancestorsOf(draft, question.key).has(q.key)) : [];

  return (
    <>
      <PageHeader
        eyebrow={
          <Text size="xs" c="dimmed" fw={600} tt="uppercase">
            {questionnaireId ? 'Modification du questionnaire' : proposed ? 'Nouveau questionnaire · proposé en discussion' : 'Nouveau questionnaire'}
            {dirty && ' · modifications non enregistrées'}
          </Text>
        }
        title={draft.name.trim() || 'Questionnaire sans nom'}
        actions={
          <>
            <Button variant="default" onClick={() => guard.confirmLeave(() => navigate(paths.questionnaires()))} disabled={saving}>
              {locked ? 'Retour' : 'Annuler'}
            </Button>
            {!locked && (
              <>
                <Button variant="default" leftSection={<IconDeviceFloppy size={16} />} onClick={() => save(false)} loading={saving}>
                  Enregistrer
                </Button>
                <Button onClick={() => save(true)} loading={saving}>
                  Enregistrer et fermer
                </Button>
              </>
            )}
          </>
        }
      />

      {guard.modal}

      {locked && (
        <Alert color="orange" variant="light" icon={<IconAlertTriangle size={18} />} mb="md" p="xs">
          Ce questionnaire appartient à une pharmacie : vous pouvez le consulter et le tester, seule cette pharmacie peut le modifier.
        </Alert>
      )}

      {showErrors && errors.length > 0 && (
        <Alert color="red" variant="light" icon={<IconAlertTriangle size={18} />} title="À corriger avant d’enregistrer" mb="md" withCloseButton onClose={() => setShowErrors(false)}>
          <List size="sm">
            {errors.map((e) => (
              <List.Item key={e}>{e}</List.Item>
            ))}
          </List>
        </Alert>
      )}

      <Modal opened={showInfo} onClose={() => setShowInfo(false)} title="Informations du questionnaire" size="lg" centered>
        <Stack gap="sm">
          <TextInput label="Nom" placeholder="Routine peau sensible" required value={draft.name} onChange={(e) => set({ name: e.currentTarget.value })} data-autofocus />
          <Textarea label="Description" autosize minRows={2} value={draft.description} onChange={(e) => set({ description: e.currentTarget.value })} />
          <Select
            label="Section"
            allowDeselect={false}
            value={draft.section}
            onChange={(v) => set({ section: v as QuestionnaireSection })}
            data={(Object.keys(sectionLabel) as QuestionnaireSection[]).map((s) => ({ value: s, label: sectionLabel[s] }))}
            comboboxProps={{ withinPortal: true }}
          />
          <TagsInput label="Tags" description="Affichés en badges sur la borne." placeholder="Barrière cutanée, Microbiome…" value={draft.tags} onChange={(tags) => set({ tags })} />
          <Switch label="Actif sur les bornes" checked={draft.isActive} onChange={(e) => set({ isActive: e.currentTarget.checked })} />
          {existing.data && (
            <Text size="xs" c="dimmed">
              {existing.data.isGlobal ? 'Questionnaire global' : 'Propre à une pharmacie'} · {existing.data.completionsCount} réalisé{existing.data.completionsCount > 1 ? 's' : ''} · modifié le{' '}
              {fmtDateTime(existing.data.updatedAt)}
            </Text>
          )}
          <Group justify="space-between" mt="xs">
            <Group gap="xs">
              {existing.data && !locked && (
                <>
                  <Button
                    variant="default"
                    size="xs"
                    leftSection={<IconLanguage size={14} />}
                    loading={translating}
                    onClick={async () => {
                      setTranslating(true);
                      try {
                        await diagnoskinApi.regenerateTranslations(existing.data!.id);
                        notifySuccess('Traductions régénérées');
                      } catch {
                        // Erreur déjà signalée par une notification.
                      } finally {
                        setTranslating(false);
                      }
                    }}
                  >
                    Régénérer les traductions
                  </Button>
                  <Button variant="default" color="red" size="xs" leftSection={<IconTrash size={14} />} onClick={() => setDeleting(true)}>
                    Supprimer
                  </Button>
                </>
              )}
            </Group>
            <Button onClick={() => setShowInfo(false)}>Terminé</Button>
          </Group>
        </Stack>
      </Modal>

      {existing.data && (
        <ConfirmModal
          opened={deleting}
          title="Supprimer le questionnaire"
          message={`« ${existing.data.name} » disparaîtra de toutes les bornes, avec l’historique de ses réponses.`}
          confirmLabel="Supprimer"
          onConfirm={async () => {
            await diagnoskinApi.deleteQuestionnaire(existing.data!.id);
            notifySuccess('Questionnaire supprimé');
            setSavedSnapshot(JSON.stringify(draft));
            navigate(paths.questionnaires());
          }}
          onClose={() => setDeleting(false)}
        />
      )}

      <div style={{ display: 'flex', gap: 12, alignItems: 'stretch' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <QuestionnaireGraph
            draft={draft}
            onChange={onGraphChange}
            selected={selected}
            onSelect={select}
            emphasis={emphasis}
            readOnly={readOnly}
            collapsed={collapsed}
            onToggleCollapse={onToggleCollapse}
            onFocusOption={onFocusOption}
            issues={issues}
            toolbar={
              <>
                <Tooltip label="Annuler (Ctrl+Z)">
                  <ActionIcon variant="default" disabled={readOnly || !history.canUndo} onClick={history.undo} aria-label="Annuler">
                    <IconArrowBackUp size={16} />
                  </ActionIcon>
                </Tooltip>
                <Tooltip label="Rétablir (Ctrl+Maj+Z)">
                  <ActionIcon variant="default" disabled={readOnly || !history.canRedo} onClick={history.redo} aria-label="Rétablir">
                    <IconArrowForwardUp size={16} />
                  </ActionIcon>
                </Tooltip>
                <Tooltip label={errors.some((e) => e.includes('boucle')) ? 'Corrigez la boucle avant de tester' : 'Tester le parcours (sans IA)'}>
                  <Button
                    size="xs"
                    color="green"
                    variant={testing ? 'filled' : 'light'}
                    leftSection={<IconPlayerPlay size={14} />}
                    disabled={!draft.first || errors.some((e) => e.includes('boucle'))}
                    onClick={() => (testing ? setTesting(false) : startTest())}
                  >
                    {testing ? 'Arrêter le test' : 'Tester'}
                  </Button>
                </Tooltip>
              </>
            }
            overlay={
              <Paper withBorder shadow="xs" radius="md" p="xs" pr={6} maw={360} style={{ cursor: 'pointer' }} onClick={() => setShowInfo(true)}>
                <Group gap="xs" wrap="nowrap" align="flex-start">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <Text size="sm" fw={700} truncate c={draft.name.trim() ? undefined : 'dimmed'}>
                      {draft.name.trim() || 'Questionnaire sans nom'}
                    </Text>
                    {draft.description.trim() && (
                      <Text size="xs" c="dimmed" lineClamp={1}>
                        {draft.description}
                      </Text>
                    )}
                    <Group gap={4} mt={4}>
                      <Badge size="xs" variant="light" color="gray" tt="none">
                        {sectionLabel[draft.section]}
                      </Badge>
                      <Badge size="xs" variant="light" color={draft.isActive ? 'teal' : 'gray'} tt="none">
                        {draft.isActive ? 'Actif' : 'Inactif'}
                      </Badge>
                      <Badge size="xs" variant="light" color="night" tt="none">
                        {draft.questions.length} question{draft.questions.length > 1 ? 's' : ''}
                      </Badge>
                      {errors.length > 0 && (
                        <Badge size="xs" variant="light" color="orange" tt="none">
                          {errors.length} à corriger
                        </Badge>
                      )}
                    </Group>
                  </div>
                  <ActionIcon variant="subtle" color="gray" aria-label="Modifier les informations">
                    <IconPencil size={16} />
                  </ActionIcon>
                </Group>
              </Paper>
            }
          />
        </div>
        {(testing || question || end) && (
          <div style={{ width: panelWidth, flexShrink: 0, height: 'calc(100vh - 190px)', minHeight: 560 }}>
            {testing && (
              <TestPanel
                draft={draft}
                onEmphasis={onTestEmphasis}
                onClose={() => {
                  setTesting(false);
                  setTestEmphasis(null);
                }}
              />
            )}
            {question && (
              <QuestionEditor
                key={question.key}
                draft={draft}
                question={question}
                earlier={earlier}
                onChange={(q) => setDraft(replaceQuestion(draft, q))}
                onDuplicate={() => duplicateQuestion(question.key)}
                onDelete={() => {
                  setDraft(removeQuestion(draft, question.key));
                  select(null);
                }}
                onClose={() => select(null)}
              />
            )}
            {end && (
              <EndEditor
                key={end.key}
                end={end}
                uses={draft.questions.reduce((n, q) => n + q.options.filter((o) => o.action === 'end' && o.endKey === end.key).length, 0)}
                onChange={(e) => setDraft({ ...draft, ends: draft.ends.map((x) => (x.key === e.key ? e : x)) })}
                onDelete={() => {
                  setDraft(removeEnd(draft, end.key));
                  select(null);
                }}
                onClose={() => select(null)}
              />
            )}
          </div>
        )}
      </div>
    </>
  );
}
