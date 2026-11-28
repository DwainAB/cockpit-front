/**
 * Administration de Diagnoskin (pharmacies, catalogues, questionnaires, activité), via le backend du cockpit
 * qui appelle l'API Diagnoskin avec son compte ADMIN. Données lues à la demande : elles ne sont pas dans le store.
 */
import { notifyError } from '@/lib/notify';
import { ApiError, request } from './http';
import { HandledApiError } from './index';

export type ActivityPeriod = 'today' | '7d' | '30d';

export interface ActivityDelta {
  value: number;
  percent: number | null;
  direction: 'up' | 'down' | 'flat';
}

export interface GlobalActivityStats {
  period: ActivityPeriod;
  analysesCount: number;
  analysesDelta: ActivityDelta;
  productsRecommendedCount: number;
  productsRecommendedDelta: ActivityDelta;
  /** Pharmacie ayant réalisé le plus d'analyses sur la période, null si aucune. */
  topPharmacy: { id: string; name: string; analysesCount: number } | null;
}

export interface PharmacyActivityStats {
  period: ActivityPeriod;
  analysesCount: number;
  analysesDelta: ActivityDelta;
  productsRecommendedCount: number;
  productsRecommendedDelta: ActivityDelta;
  satisfactionPercent: number | null;
  satisfactionAverage: number | null;
  satisfactionDelta: ActivityDelta;
  ratingsCount: number;
  topQuestionnaire: { id: string; name: string; submissionsCount: number } | null;
}

export interface ActivityChart {
  points: { label: string; timestamp: string; count: number }[];
  peakIndex: number | null;
}

export interface PharmacyRankingEntry {
  id: string;
  name: string;
  city: string | null;
  analysesCount: number;
  productsRecommendedCount: number;
}

export interface PharmacySummary {
  id: string;
  name: string;
  slug: string;
  address: string | null;
  city?: string | null;
  usersCount: number;
  createdAt: string;
}

export interface PharmacyAccount {
  id: string;
  email: string;
  fullName: string;
  createdAt: string;
}

export interface PharmacyDetail extends Omit<PharmacySummary, 'usersCount'> {
  pharmacists: PharmacyAccount[];
}

export interface PharmacyInput {
  name: string;
  slug?: string;
  address?: string;
  city?: string;
}

export interface PharmacistInput {
  email: string;
  fullName: string;
  password: string;
}

export type ProductStatus = 'ACTIVE' | 'OUT_OF_STOCK' | 'DISABLED';

export interface Brand {
  id: string;
  slug: string;
  name: string;
}

export interface ProductRange {
  id: string;
  brandId: string;
  slug: string;
  name: string;
}

export interface PharmacyProduct {
  id: string;
  pharmacyId: string;
  name: string | null;
  brand: Brand | null;
  range: ProductRange | null;
  /** Décimal en texte (« 12.50 »). */
  price: string | null;
  imageUrl: string | null;
  stock: number | null;
  cip: string | null;
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
}

/** brandName / rangeName : texte saisi ; Diagnoskin retrouve ou crée la marque et la gamme partagées. */
export interface ProductInput {
  name?: string;
  brandName?: string;
  rangeName?: string;
  price?: number;
  imageUrl?: string;
  stock?: number;
  cip?: string;
  status?: ProductStatus;
}

export type QuestionnaireSection = 'ESSENTIELS' | 'SPECIALISES';
export type AnswerFormat = 'SINGLE' | 'MULTIPLE' | 'SCALE';

export interface QuestionOption {
  id: string;
  questionId: string;
  label: string;
  position: number;
  tagLabel: string | null;
  tagIcon: string | null;
  jumpToQuestionId: string | null;
  endsQuestionnaire: boolean;
  endsQuestionnaireMessage: string | null;
  endsQuestionnaireIcon: string | null;
}

export interface Question {
  id: string;
  questionnaireId: string;
  title: string;
  format: AnswerFormat;
  position: number;
  options: QuestionOption[];
  /** Toutes les options déclencheuses, à plat. */
  requiredOptionIds: string[];
  /** Conditions d'affichage : dans chaque groupe, l'une des options doit avoir été choisie ; tous les groupes doivent l'être. Vide = toujours posée. */
  requiredOptionGroups?: string[][];
  /** Suite quelle que soit la réponse (éditeur en graphe). */
  nextQuestionId?: string | null;
  /** Fin normale du parcours après cette question (récap + analyse IA). */
  endsAfter?: boolean;
}

export interface LayoutPoint {
  x: number;
  y: number;
}

/** Disposition de l'éditeur en graphe : positions des cartes, sans effet sur le parcours. */
export interface QuestionnaireLayout {
  start?: LayoutPoint;
  complete?: LayoutPoint;
  /** Par position de question. */
  questions: (LayoutPoint | null)[];
  /** Cartes « orientation pharmacien », reconnues par leur message et leur icône. */
  ends: (LayoutPoint & { message: string; icon: string })[];
}

export interface QuestionnaireSummary {
  id: string;
  name: string;
  description: string | null;
  section: QuestionnaireSection;
  tags: string[];
  isGlobal: boolean;
  isActive: boolean;
  questionsCount: number;
  completionsCount: number;
  estimatedDurationSeconds: number;
  isPopular: boolean;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
}

export interface QuestionnaireDetail extends Omit<QuestionnaireSummary, 'isPopular'> {
  pharmacyId: string | null;
  questions: Question[];
  layout?: QuestionnaireLayout | null;
}

/** Questionnaire envoyé à l'API : sauts et conditions désignent les questions et options par leur position. */
export interface QuestionnaireInput {
  name: string;
  description?: string;
  section: QuestionnaireSection;
  isActive?: boolean;
  tags?: string[];
  questions: {
    title: string;
    format: AnswerFormat;
    options: {
      label: string;
      tagLabel?: string;
      tagIcon?: string;
      jumpToQuestionIndex: number | null;
      endsQuestionnaire: boolean;
      endsQuestionnaireMessage: string | null;
      endsQuestionnaireIcon: string | null;
    }[];
    requiredOptions: { questionIndex: number; optionIndex: number; group: number }[];
    nextQuestionIndex?: number | null;
    endsAfter?: boolean;
  }[];
  layout?: QuestionnaireLayout | null;
}

/** Erreur signalée par une notification, comme les autres actions du cockpit. */
async function run<T>(title: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const e = err instanceof ApiError ? err : new ApiError((err as Error).message, 0);
    notifyError(title, e.message);
    throw new HandledApiError(e.message, e.status, e.details);
  }
}

const search = (q: string) => (q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '');
const pharmacy = (id: string) => `/diagnoskin/pharmacies/${id}`;
const questionnaire = (id: string) => `/diagnoskin/questionnaires/${id}`;

export const diagnoskinApi = {
  globalStats: (period: ActivityPeriod) => request<GlobalActivityStats>('GET', `/diagnoskin/activity/stats?period=${period}`),
  ranking: (period: ActivityPeriod) => request<PharmacyRankingEntry[]>('GET', `/diagnoskin/activity/pharmacies?period=${period}`),

  pharmacies: () => request<PharmacySummary[]>('GET', '/diagnoskin/pharmacies'),
  pharmacy: (id: string) => request<PharmacyDetail>('GET', pharmacy(id)),
  createPharmacy: (p: PharmacyInput) => run('Création de la pharmacie impossible', () => request<PharmacySummary>('POST', '/diagnoskin/pharmacies', p)),
  updatePharmacy: (id: string, p: PharmacyInput) => run('Modification de la pharmacie impossible', () => request<PharmacyDetail>('PUT', pharmacy(id), p)),
  createPharmacist: (id: string, a: PharmacistInput) =>
    run('Création du compte impossible', () => request<PharmacyAccount>('POST', `${pharmacy(id)}/pharmacists`, a)),
  pharmacyStats: (id: string, period: ActivityPeriod) => request<PharmacyActivityStats>('GET', `${pharmacy(id)}/activity/stats?period=${period}`),
  pharmacyChart: (id: string, period: ActivityPeriod) => request<ActivityChart>('GET', `${pharmacy(id)}/activity/chart?period=${period}`),

  products: (id: string) => request<PharmacyProduct[]>('GET', `${pharmacy(id)}/products`),
  createProduct: (id: string, p: ProductInput) => run('Ajout du produit impossible', () => request<PharmacyProduct>('POST', `${pharmacy(id)}/products`, p)),
  updateProduct: (id: string, productId: string, p: ProductInput) =>
    run('Modification du produit impossible', () => request<PharmacyProduct>('PUT', `${pharmacy(id)}/products/${productId}`, p)),
  deleteProduct: (id: string, productId: string) => run('Suppression du produit impossible', () => request<null>('DELETE', `${pharmacy(id)}/products/${productId}`)),
  brands: (q: string) => request<Brand[]>('GET', `/diagnoskin/brands${search(q)}`),
  ranges: (brandId: string, q: string) => request<ProductRange[]>('GET', `/diagnoskin/brands/${brandId}/ranges${search(q)}`),

  questionnaires: () => request<QuestionnaireSummary[]>('GET', '/diagnoskin/questionnaires'),
  questionnaire: (id: string) => request<QuestionnaireDetail>('GET', questionnaire(id)),
  createQuestionnaire: (q: QuestionnaireInput) =>
    run('Création du questionnaire impossible', () => request<QuestionnaireDetail>('POST', '/diagnoskin/questionnaires', q)),
  updateQuestionnaire: (id: string, q: QuestionnaireInput) =>
    run('Enregistrement du questionnaire impossible', () => request<QuestionnaireDetail>('PUT', questionnaire(id), q)),
  setQuestionnaireActive: (id: string, isActive: boolean) =>
    run('Changement de statut impossible', () => request<QuestionnaireDetail>('PATCH', `${questionnaire(id)}/status`, { isActive })),
  deleteQuestionnaire: (id: string) => run('Suppression du questionnaire impossible', () => request<null>('DELETE', questionnaire(id))),
  regenerateTranslations: (id: string) =>
    run('Traduction impossible', () => request<QuestionnaireDetail>('POST', `${questionnaire(id)}/translations/regenerate`)),
};
