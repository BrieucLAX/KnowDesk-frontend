import { apiClient } from '../../../shared/lib/apiClient';
import type { QuestionAnswer, QuestionsState } from '../lib/questions';
import type { UpdatesState } from '../lib/updates';
import type { AiLog } from '../lib/aiLog';
import type { InvitationsResult, PublicationState, ReviewerInvitation } from '../lib/publication';
import type { NextStep } from '../lib/ending';
import type { ContextSectionKey, ContextSheet, DocumentRule, OfferInput } from '../lib/context';
import type {
  AnalysisQuota, DocumentPatch, DocumentTypeDef, ImportSummary, Journey,
  OnboardingAnalysis, OnboardingDocument, OnboardingNotice, OnboardingProject, OnboardingProjectSummary,
} from '../types';
import type { AuditResponse } from '../lib/audit';
import type { CardAction } from '../lib/reading';
import type { CancelResult, CardComment, Decision, DecisionAction, DecisionsState } from '../lib/decisions';
import type {
  BaseVersion, ChainCancelResult, CorrectionQuota, OnboardingCorrection, Review, ReviewsState, SectionComment, SectionFix, Validation,
  ValidationSummary, Verdict,
} from '../lib/correction';
import type { OnboardingPlan, PlanComment, PlanContent, PlanQuota } from '../lib/plan';
import type { BuildComment, BuildContent, BuildsMeta, OnboardingBuild } from '../lib/build';
import type { PlanEditOp, PlanEditsState } from '../lib/planEdits';
import type { PlanBoard } from '../lib/planBoard';
import type { BaseImportState, ZendeskCredentialsInput, ZendeskPreview } from '../lib/baseImport';
import type { ZohoCallbackResult, ZohoPreview } from '../lib/zoho';
import type { ReviewArticle, ReviewState } from '../lib/review';
import type { KnowledgeBaseCreation, KnowledgeBasePreview, LatestKnowledgeBaseCreation,
  BuildKnowledgeBaseCreation, BuildKnowledgeBasePreview, BuildKnowledgeBaseState } from '../lib/knowledgeBase';

const BASE = '/onboarding';

/** Module Onboarding (back, étapes F1 à F3). Toutes les routes : admin ou manager, module onboarding. */
export const onboardingApi = {
  getNotice:    () => apiClient.get<OnboardingNotice>(`${BASE}/notice`),
  acceptNotice: (version: string) =>
    apiClient.post<{ version: string; acceptedAt: string }>(`${BASE}/notice/accept`, { version }),

  listProjects:  () => apiClient.get<OnboardingProjectSummary[]>(`${BASE}/projects`),
  getProject:    (id: string) => apiClient.get<OnboardingProject>(`${BASE}/projects/${id}`),
  createProject: (name: string) => apiClient.post<OnboardingProjectSummary>(`${BASE}/projects`, { name }),
  renameProject: (id: string, name: string) =>
    apiClient.patch<OnboardingProjectSummary>(`${BASE}/projects/${id}`, { name }),

  listDocuments:   (projectId: string) =>
    apiClient.get<OnboardingDocument[]>(`${BASE}/projects/${projectId}/documents`),
  /**
   * 201 : les documents créés (illisibles compris) et la synthèse de l'import (`meta.summary`) :
   * doublons écartés, illisibles, membres d'archive ignorés. Un fichier de premier niveau d'un
   * format non accepté fait refuser l'envoi (415 UNSUPPORTED_FORMAT), comme un plafond dépassé.
   */
  // ── KD-20, parcours 1 « Intégrer ma base existante » ──
  /** Choisir le parcours ; 409 JOURNEY_RESET_REQUIRED sans `reset` quand une base est déjà importée. */
  setJourney: (projectId: string, journey: Journey, reset = false) =>
    apiClient.patch<{ journey: Journey }>(`${BASE}/projects/${projectId}/journey`, reset ? { journey, reset: true } : { journey }),
  /** La base importée (null : rien encore) et son plan. 503 BASE_IMPORT_UNAVAILABLE avant la migration 74. */
  getBaseImport: (projectId: string) =>
    apiClient.get<BaseImportState>(`${BASE}/projects/${projectId}/base`),
  /** Un .md ou un .zip de .md ; 415 BASE_FORMAT, 403 NOTICE_NOT_ACCEPTED, 409 IMPORT_IN_PROGRESS / PLAN_VALIDATED. */
  uploadBase: (projectId: string, file: File) => {
    const form = new FormData();
    form.append('file', file, file.name);
    return apiClient.postForm<BaseImportState>(`${BASE}/projects/${projectId}/base`, form);
  },

  /** KD-27 : l'aperçu d'un centre d'aide Zendesk (rien n'est gardé) ; 422 ZENDESK_AUTH, ZENDESK_NOT_FOUND… */
  previewZendesk: (projectId: string, body: ZendeskCredentialsInput) =>
    apiClient.post<ZendeskPreview>(`${BASE}/projects/${projectId}/base/zendesk/preview`, body),
  /** KD-27 : l'import depuis Zendesk part (202) ; les identifiants ne reviennent jamais. */
  startZendesk: (projectId: string, body: ZendeskCredentialsInput & { locale: string }) =>
    apiClient.post<BaseImportState>(`${BASE}/projects/${projectId}/base/zendesk`, body),

  /** KD-82 : « Se connecter avec Zoho » : l'adresse d'autorisation de Zoho et le `state` à retenir. 503 ZOHO_UNAVAILABLE. */
  connectZoho: (projectId: string) =>
    apiClient.post<{ authorizeUrl: string; state: string; expiresInSeconds: number }>(`${BASE}/projects/${projectId}/base/zoho/connect`, {}),
  /** KD-82 : le retour de Zoho, relayé par la page de retour ; 400 ZOHO_STATE_INVALID, 410 ZOHO_LINK_EXPIRED. */
  zohoCallback: (projectId: string, body: { state: string; code?: string; error?: string; location?: string; accountsServer?: string }) =>
    apiClient.post<ZohoCallbackResult>(`${BASE}/projects/${projectId}/base/zoho/callback`, body),
  /** KD-82 : l'aperçu (organisations, catégories et leurs nombres, langues, quota). */
  previewZoho: (projectId: string, body: { zohoId: string; orgId?: string }) =>
    apiClient.post<ZohoPreview>(`${BASE}/projects/${projectId}/base/zoho/preview`, body),
  /** KD-82 : l'import part (202). `locale` null : la langue d'origine de chaque article. */
  startZoho: (projectId: string, body: { zohoId: string; orgId: string; rootCategoryIds: string[]; locale: string | null }) =>
    apiClient.post<BaseImportState>(`${BASE}/projects/${projectId}/base/zoho`, body),
  /** KD-82 : la connexion (ou l'import en cours) s'arrête ; l'accès est retiré chez Zoho. */
  cancelZoho: (projectId: string, zohoId: string) =>
    apiClient.post<BaseImportState>(`${BASE}/projects/${projectId}/base/zoho/cancel`, { zohoId }),

  uploadDocuments: (projectId: string, files: File[]) => {
    const form = new FormData();
    for (const f of files) form.append('files', f, f.name);
    return apiClient.postFormWithMeta<OnboardingDocument[], { summary?: ImportSummary }>(
      `${BASE}/projects/${projectId}/documents`, form);
  },
  /** Type (même valeur = confirmation), usage ou date posés par l'utilisateur. 409 DOCUMENT_UNREADABLE. */
  updateDocument:  (projectId: string, documentId: string, patch: DocumentPatch) =>
    apiClient.patch<OnboardingDocument>(`${BASE}/projects/${projectId}/documents/${documentId}`, patch),
  /** Les 7 types du projet, triés par rang. */
  /** Relance le classement d'un document (lot 2b) : rendu `en_attente`. */
  reclassifyDocument: (projectId: string, documentId: string) =>
    apiClient.post<OnboardingDocument>(`${BASE}/projects/${projectId}/documents/${documentId}/classification`, {}),
  listDocumentTypes: (projectId: string) =>
    apiClient.get<DocumentTypeDef[]>(`${BASE}/projects/${projectId}/document-types`),
  /** 204. */
  deleteDocument:  (projectId: string, documentId: string) =>
    apiClient.delete<void>(`${BASE}/projects/${projectId}/documents/${documentId}`),

  // ── Fiche de cadrage du parcours cible (lot 2b) : chaque écriture rend la fiche entière.
  getContext: (projectId: string) => apiClient.get<ContextSheet>(`${BASE}/projects/${projectId}/context`),
  updateContextSection: (projectId: string, key: 'entreprise' | 'changements', content: string) =>
    apiClient.put<ContextSheet>(`${BASE}/projects/${projectId}/context/sections/${key}`, { content }),
  validateContextSection: (projectId: string, key: ContextSectionKey) =>
    apiClient.post<ContextSheet>(`${BASE}/projects/${projectId}/context/sections/${key}/validation`, {}),
  addOffer: (projectId: string, offer: OfferInput) =>
    apiClient.post<ContextSheet>(`${BASE}/projects/${projectId}/context/offers`, offer),
  updateOffer: (projectId: string, offerId: string, offer: Partial<OfferInput>) =>
    apiClient.patch<ContextSheet>(`${BASE}/projects/${projectId}/context/offers/${offerId}`, offer),
  removeOffer: (projectId: string, offerId: string) =>
    apiClient.delete<ContextSheet>(`${BASE}/projects/${projectId}/context/offers/${offerId}`),
  addAudience: (projectId: string, name: string) =>
    apiClient.post<ContextSheet>(`${BASE}/projects/${projectId}/context/audiences`, { name }),
  updateAudience: (projectId: string, audienceId: string, name: string) =>
    apiClient.patch<ContextSheet>(`${BASE}/projects/${projectId}/context/audiences/${audienceId}`, { name }),
  removeAudience: (projectId: string, audienceId: string) =>
    apiClient.delete<ContextSheet>(`${BASE}/projects/${projectId}/context/audiences/${audienceId}`),
  moveDocumentType: (projectId: string, key: string, direction: 'up' | 'down') =>
    apiClient.post<ContextSheet>(`${BASE}/projects/${projectId}/context/document-types/${key}/move`, { direction }),
  setDocumentTypeRule: (projectId: string, key: string, rule: DocumentRule) =>
    apiClient.patch<ContextSheet>(`${BASE}/projects/${projectId}/context/document-types/${key}`, { rule }),

  /** Lot 3 (US 3.4) : `resetAnswers` confirme l'effacement des réponses de l'étape 3 (409 ANSWERS_WOULD_BE_ERASED sinon). */
  launchAnalysis: (projectId: string, options: { resetAnswers?: boolean } = {}) =>
    apiClient.post<OnboardingAnalysis>(`${BASE}/projects/${projectId}/analyses`, options.resetAnswers ? { resetAnswers: true } : {}),

  // ── Étape 3 « Questions » (lot 3, audit 0.17.0) ──
  getQuestions: (projectId: string, analysisId: string) =>
    apiClient.get<QuestionsState>(`${BASE}/projects/${projectId}/analyses/${analysisId}/questions`),
  /** Répondre, ou changer une réponse réglée par KnowDesk ; rend toutes les questions à jour. */
  answerQuestion: (projectId: string, analysisId: string, questionId: string, body: { answer: QuestionAnswer; applyToSameRule?: boolean }) =>
    apiClient.post<QuestionsState>(`${BASE}/projects/${projectId}/analyses/${analysisId}/questions/${questionId}/answer`, body),
  cancelQuestionAnswer: (projectId: string, analysisId: string, questionId: string) =>
    apiClient.post<QuestionsState>(`${BASE}/projects/${projectId}/analyses/${analysisId}/questions/${questionId}/answer/cancel`, {}),
  /** US 3.4 : les réponses déjà données sur la dernière analyse, que la relance effacerait. */
  answersCount: (projectId: string) =>
    apiClient.get<{ analysisId: string | null; answers: number }>(`${BASE}/projects/${projectId}/questions/answers-count`),
  /** La plus récente d'abord ; le quota de l'organisation en meta. */
  /** KD-68 : le journal des appels à l'IA d'une tâche (analyse, plan, rédaction, correction, mises à jour). */
  getAiLog: (projectId: string, taskId: string) =>
    apiClient.get<AiLog>(`${BASE}/projects/${projectId}/ai-log/${taskId}`),
  /** KD-68, suite : le dernier journal du pré-remplissage de la fiche (Contexte métier). */
  getPrefillAiLog: (projectId: string) =>
    apiClient.get<AiLog>(`${BASE}/projects/${projectId}/ai-log/latest/prefill`),
  listAnalyses:   (projectId: string) =>
    apiClient.getWithMeta<OnboardingAnalysis[], { quota: AnalysisQuota }>(`${BASE}/projects/${projectId}/analyses`),
  getAnalysis:    (projectId: string, analysisId: string) =>
    apiClient.get<OnboardingAnalysis>(`${BASE}/projects/${projectId}/analyses/${analysisId}`),

  /** Audit d'une analyse réussie, tel que livré ; 404 sinon. */
  getAudit: (projectId: string, analysisId: string) =>
    apiClient.get<AuditResponse>(`${BASE}/projects/${projectId}/analyses/${analysisId}/audit`),
  /** Image citée par l'audit (octets relayés par le back depuis le bucket privé). */
  getAuditImage: (projectId: string, analysisId: string, imageId: string) =>
    apiClient.getBlob(`${BASE}/projects/${projectId}/analyses/${analysisId}/images/${encodeURIComponent(imageId)}`),

  /** Décision courante de chaque question décidée, compteurs, et si l'audit s'arbitre encore. */
  listDecisions: (projectId: string, analysisId: string) =>
    apiClient.get<DecisionsState>(`${BASE}/projects/${projectId}/analyses/${analysisId}/decisions`),
  /** Historique d'une question, du plus ancien au plus récent, annulations comprises. */
  questionHistory: (projectId: string, analysisId: string, questionId: string) =>
    apiClient.get<Decision[]>(`${BASE}/projects/${projectId}/analyses/${analysisId}/decisions?questionId=${encodeURIComponent(questionId)}`),
  /**
   * 201. `expectedCurrentId` : la décision courante affichée (null si aucune) ;
   * 409 DECISION_CONFLICT si elle a changé entre-temps.
   */
  decide: (projectId: string, analysisId: string, body: { questionId: string; expectedCurrentId: string | null; action: DecisionAction }) =>
    apiClient.post<Decision>(`${BASE}/projects/${projectId}/analyses/${analysisId}/decisions`, body),
  /** Historique d'une carte (audit 0.8.0), du plus ancien au plus récent, annulations comprises. */
  cardHistory: (projectId: string, analysisId: string, cardId: string) =>
    apiClient.get<Decision[]>(`${BASE}/projects/${projectId}/analyses/${analysisId}/decisions?cardId=${encodeURIComponent(cardId)}`),
  /** Réponse à une carte (audit 0.8.0) : 201 ; 409 DECISION_CONFLICT si la réponse courante a changé entre-temps. */
  answerCard: (projectId: string, analysisId: string, body: { cardId: string; expectedCurrentId: string | null; action: CardAction }) =>
    apiClient.post<Decision>(`${BASE}/projects/${projectId}/analyses/${analysisId}/decisions`, body),
  /** Annule la décision courante d'une question ou d'une carte (Q1). */
  cancelDecision: (projectId: string, analysisId: string, decisionId: string) =>
    apiClient.post<CancelResult>(`${BASE}/projects/${projectId}/analyses/${analysisId}/decisions/${decisionId}/cancel`, {}),
  /** Commentaires d'une carte, du plus ancien au plus récent, annulations comprises (lot Elyra v2, B1). */
  cardCommentHistory: (projectId: string, analysisId: string, cardId: string) =>
    apiClient.get<CardComment[]>(`${BASE}/projects/${projectId}/analyses/${analysisId}/card-comments?cardId=${encodeURIComponent(cardId)}`),
  /** 201 ; 409 COMMENT_CONFLICT si le commentaire courant a changé entre-temps. Jamais envoyé au pipeline. */
  commentCard: (projectId: string, analysisId: string, body: { cardId: string; expectedCurrentId: string | null; comment: string }) =>
    apiClient.post<CardComment>(`${BASE}/projects/${projectId}/analyses/${analysisId}/card-comments`, body),
  cancelCardComment: (projectId: string, analysisId: string, commentId: string) =>
    apiClient.post<ChainCancelResult<CardComment>>(`${BASE}/projects/${projectId}/analyses/${analysisId}/card-comments/${commentId}/cancel`, {}),
  /** Toutes les images conservées de l'analyse (citées par l'audit ou non), sans leurs octets. */
  listAuditImages: (projectId: string, analysisId: string) =>
    apiClient.get<Array<{ imageId: string }>>(`${BASE}/projects/${projectId}/analyses/${analysisId}/images`),

  // ── Plan d'une base à construire (plan-construire-v1, lot B) ──
  /**
   * 202 : le plan part en file. Refus : CARDS_PENDING (message qui nomme la carte de version),
   * PLAN_IN_PROGRESS, BASE_EXISTS, ANALYSIS_NOT_LATEST, PLAN_QUOTA_EXCEEDED, 422 AUDIT_NOT_PLANNABLE,
   * 503 PLAN_UNAVAILABLE (avant la migration du back).
   */
  launchPlan: (projectId: string, analysisId: string) =>
    apiClient.post<OnboardingPlan>(`${BASE}/projects/${projectId}/analyses/${analysisId}/plans`, {}),
  /** Les plans de l'analyse, le plus récent d'abord ; le quota de l'organisation en meta. */
  listPlans: (projectId: string, analysisId: string) =>
    apiClient.getWithMeta<OnboardingPlan[], { quota: PlanQuota }>(`${BASE}/projects/${projectId}/analyses/${analysisId}/plans`),
  /** Le plan tel que livré (plan 0.1.0) ; 404 avant la réussite. */
  getPlanContent: (projectId: string, planId: string) =>
    apiClient.get<PlanContent>(`${BASE}/projects/${projectId}/plans/${planId}/content`),
  // ── Plan de la base (lot 4, US 4.1 à 4.5) : chaque écriture rend la planche entière ──
  getPlanBoard: (projectId: string, planId: string) =>
    apiClient.get<PlanBoard>(`${BASE}/projects/${projectId}/plans/${planId}/board`),
  /** Renommer (sur place) ou changer le public (null : tous les publics). */
  updateBoardArticle: (projectId: string, planId: string, articleId: string, body: { title?: string; audience?: string | null }) =>
    apiClient.patch<PlanBoard>(`${BASE}/projects/${projectId}/plans/${planId}/board/articles/${articleId}`, body),
  /** Déplacer vers une catégorie (menu, ou glisser-déposer à une position). */
  moveBoardArticle: (projectId: string, planId: string, articleId: string, body: { categoryId: string; position?: number }) =>
    apiClient.post<PlanBoard>(`${BASE}/projects/${projectId}/plans/${planId}/board/articles/${articleId}/move`, body),
  /** Fusionner avec un article : `intoArticleId` reste. */
  mergeBoardArticle: (projectId: string, planId: string, articleId: string, intoArticleId: string) =>
    apiClient.post<PlanBoard>(`${BASE}/projects/${projectId}/plans/${planId}/board/articles/${articleId}/merge`, { intoArticleId }),
  /** KD-20 : un article importé se sépare à un intertitre (`heading`, son rang dans `headings`). */
  splitBoardArticle: (projectId: string, planId: string, articleId: string, heading?: number) =>
    apiClient.post<PlanBoard>(`${BASE}/projects/${projectId}/plans/${planId}/board/articles/${articleId}/split`, heading === undefined ? {} : { heading }),
  /** 409 ARTICLE_HAS_ANSWERS sans `confirm` quand l'article porte une réponse de l'étape 3. */
  deleteBoardArticle: (projectId: string, planId: string, articleId: string, confirm = false) =>
    apiClient.delete<PlanBoard>(`${BASE}/projects/${projectId}/plans/${planId}/board/articles/${articleId}${confirm ? '?confirm=1' : ''}`),
  addBoardArticle: (projectId: string, planId: string, body: { categoryId: string; title: string; covers?: string | null; audience?: string | null }) =>
    apiClient.post<PlanBoard>(`${BASE}/projects/${projectId}/plans/${planId}/board/articles`, body),
  addBoardCategory: (projectId: string, planId: string, name: string) =>
    apiClient.post<PlanBoard>(`${BASE}/projects/${projectId}/plans/${planId}/board/categories`, { name }),
  renameBoardCategory: (projectId: string, planId: string, categoryId: string, name: string) =>
    apiClient.patch<PlanBoard>(`${BASE}/projects/${projectId}/plans/${planId}/board/categories/${categoryId}`, { name }),
  suggestBoardArticles: (projectId: string, planId: string, categoryId: string) =>
    apiClient.post<PlanBoard>(`${BASE}/projects/${projectId}/plans/${planId}/board/categories/${categoryId}/suggestions`, {}),
  acceptBoardSuggestion: (projectId: string, planId: string, categoryId: string, suggestionId: string) =>
    apiClient.post<PlanBoard>(`${BASE}/projects/${projectId}/plans/${planId}/board/categories/${categoryId}/suggestions/${suggestionId}/accept`, {}),
  /** « Valider le plan et rédiger les articles » (US 4.5) : 202, la rédaction lancée. */
  /** KD-20 : un plan importé se valide sans rédaction (`build` null, la relecture est prête). */
  validatePlan: (projectId: string, planId: string) =>
    apiClient.post<{ build: OnboardingBuild | null }>(`${BASE}/projects/${projectId}/plans/${planId}/validate`, {}),

  // ── Relecture (lot 5a, US 5.1 à 5.5) : chaque écriture rend la relecture entière ──
  /** 404 REVIEW_NOT_FOUND sans relecture (rédaction 0.3.0 ou avant, plan rouvert) ; 503 REVIEW_UNAVAILABLE avant la migration 70. */
  getReview: (projectId: string, planId: string) =>
    apiClient.get<ReviewState>(`${BASE}/projects/${projectId}/plans/${planId}/review`),
  /** « C'est juste ». */
  validatePhrase: (projectId: string, planId: string, phraseId: string) =>
    apiClient.post<ReviewState>(`${BASE}/projects/${projectId}/plans/${planId}/review/phrases/${phraseId}/validate`, {}),
  /** « Modifier » une phrase : la phrase corrigée remplace l'ancienne. */
  correctPhrase: (projectId: string, planId: string, phraseId: string, text: string) =>
    apiClient.post<ReviewState>(`${BASE}/projects/${projectId}/plans/${planId}/review/phrases/${phraseId}/correct`, { text }),
  /** « Marquer comme vérifié ». */
  markReviewed: (projectId: string, planId: string, articleId: string) =>
    apiClient.post<ReviewState>(`${BASE}/projects/${projectId}/plans/${planId}/review/articles/${articleId}/reviewed`, {}),
  /** « Modifier l'article » et « Enregistrer l'article » : le HTML, nettoyé par le back. */
  saveReviewText: (projectId: string, planId: string, articleId: string, html: string) =>
    apiClient.put<ReviewState>(`${BASE}/projects/${projectId}/plans/${planId}/review/articles/${articleId}/text`, { html }),
  /** Panneau Public / Usage. */
  updateReviewArticle: (projectId: string, planId: string, articleId: string, body: { audience?: string | null; usage?: ReviewArticle['usage'] }) =>
    apiClient.patch<ReviewState>(`${BASE}/projects/${projectId}/plans/${planId}/review/articles/${articleId}`, body),
  moveReviewArticle: (projectId: string, planId: string, articleId: string, body: { categoryId: string; position?: number }) =>
    apiClient.post<ReviewState>(`${BASE}/projects/${projectId}/plans/${planId}/review/articles/${articleId}/move`, body),
  /** 409 ARTICLE_HAS_ANSWERS si l'article porte seul une réponse, puis `confirm`. */
  deleteReviewArticle: (projectId: string, planId: string, articleId: string, confirm = false) =>
    apiClient.delete<ReviewState>(`${BASE}/projects/${projectId}/plans/${planId}/review/articles/${articleId}${confirm ? '?confirm=1' : ''}`),
  /** « Ajouter et rédiger » (US 5.5) : 201, l'article « En rédaction ». */
  addReviewArticle: (projectId: string, planId: string, body: { title: string; categoryId: string; covers?: string | null; audience?: string | null }) =>
    apiClient.post<ReviewState>(`${BASE}/projects/${projectId}/plans/${planId}/review/articles`, body),
  /** « Revenir au plan » : la planche rouverte ; 409 REVIEW_WOULD_BE_ERASED sans `resetReview` s'il y a du travail. */
  reopenPlan: (projectId: string, planId: string, resetReview = false) =>
    apiClient.post<PlanBoard>(`${BASE}/projects/${projectId}/plans/${planId}/reopen`, resetReview ? { resetReview: true } : {}),

  // ── Mises à jour du parcours 3 (KD-20 lot 3b, KD-30) : chaque écriture rend l'état entier ──
  /** La préparation, les mises à jour article par article, la progression ; 503 UPDATES_UNAVAILABLE avant la migration 77. */
  getUpdates: (projectId: string) => apiClient.get<UpdatesState>(`${BASE}/projects/${projectId}/updates`),
  /** « Préparer les mises à jour » (202) ; 409 UPDATES_WOULD_BE_ERASED sans `reset` si des mises à jour sont traitées. */
  prepareUpdates: (projectId: string, reset = false) =>
    apiClient.post<UpdatesState>(`${BASE}/projects/${projectId}/updates`, reset ? { reset: true } : {}),
  acceptUpdate: (projectId: string, updateId: string) => apiClient.post<UpdatesState>(`${BASE}/projects/${projectId}/updates/${updateId}/accept`, {}),
  refuseUpdate: (projectId: string, updateId: string) => apiClient.post<UpdatesState>(`${BASE}/projects/${projectId}/updates/${updateId}/refuse`, {}),
  /** Revenir sur une décision : la mise à jour redevient à traiter. */
  undoUpdate: (projectId: string, updateId: string) => apiClient.post<UpdatesState>(`${BASE}/projects/${projectId}/updates/${updateId}/undo`, {}),
  /** « Modifier » : le texte proposé modifié, accepté. */
  saveUpdateText: (projectId: string, updateId: string, html: string) =>
    apiClient.put<UpdatesState>(`${BASE}/projects/${projectId}/updates/${updateId}/text`, { html }),
  /** « Ajouter à la base » un nouvel article, dans la catégorie choisie. */
  addNewArticle: (projectId: string, updateId: string, categoryId: string) =>
    apiClient.post<UpdatesState>(`${BASE}/projects/${projectId}/updates/${updateId}/add`, { categoryId }),
  /** « Écarter » un nouvel article. */
  discardNewArticle: (projectId: string, updateId: string) => apiClient.post<UpdatesState>(`${BASE}/projects/${projectId}/updates/${updateId}/discard`, {}),

  // ── Fin de l'onboarding : faire relire ou publier (KD-79), invitations (US 6.2) ──
  /** Les nombres du choix, le lancement, la dernière création, son bilan et son résultat ; 503 PUBLICATION_UNAVAILABLE avant la migration 71. */
  getPublication: (projectId: string, planId: string) =>
    apiClient.get<PublicationState>(`${BASE}/projects/${projectId}/plans/${planId}/publication`),
  /** « Envoyer en relecture », « Publier maintenant » ou la reprise : 202 ; 409 PUBLICATION_CHANGED si les contenus ont changé depuis l'écran (`stamp`). */
  publish: (projectId: string, planId: string, body: { next: NextStep; stamp?: string }) =>
    apiClient.post<PublicationState>(`${BASE}/projects/${projectId}/plans/${planId}/publication`, body),
  /** « Envoyer les invitations » : adresses séparées par des virgules. */
  inviteReviewers: (projectId: string, emails: string) =>
    apiClient.post<InvitationsResult>(`${BASE}/projects/${projectId}/reviewers/invitations`, { emails }),
  listReviewerInvitations: (projectId: string) =>
    apiClient.get<ReviewerInvitation[]>(`${BASE}/projects/${projectId}/reviewers/invitations`),
  /** Le commentaire courant du plan et de chaque sujet commenté. */
  listPlanComments: (projectId: string, planId: string) =>
    apiClient.get<PlanComment[]>(`${BASE}/projects/${projectId}/plans/${planId}/comments`),
  /** 201 ; 409 COMMENT_CONFLICT si le commentaire courant a changé, PLAN_READ_ONLY sur un plan remplacé. */
  commentPlan: (projectId: string, planId: string, body: { subjectId: string | null; expectedCurrentId: string | null; comment: string }) =>
    apiClient.post<PlanComment>(`${BASE}/projects/${projectId}/plans/${planId}/comments`, body),
  cancelPlanComment: (projectId: string, planId: string, commentId: string) =>
    apiClient.post<{ cancelled: PlanComment; current: PlanComment | null }>(`${BASE}/projects/${projectId}/plans/${planId}/comments/${commentId}/cancel`, {}),

  // ── Modification du plan avant la rédaction (plan-construire-v1, étape 4) ──
  /** Le plan modifié (plan 0.1.0) et ses modifications en vigueur ; 503 PLAN_EDITS_UNAVAILABLE avant la migration 63. */
  getPlanEdits: (projectId: string, planId: string) =>
    apiClient.get<PlanEditsState>(`${BASE}/projects/${projectId}/plans/${planId}/edits`),
  /** 201 ; 409 PLAN_EDIT_CONFLICT (tête changée), PLAN_READ_ONLY (plan remplacé) ; 422 avec le message de ce qui ne s'applique pas. */
  editPlan: (projectId: string, planId: string, expectedHeadId: string | null, edit: PlanEditOp) =>
    apiClient.post<PlanEditsState>(`${BASE}/projects/${projectId}/plans/${planId}/edits`, { expectedHeadId, edit }),
  /** Annule la dernière modification en vigueur. */
  undoPlanEdit: (projectId: string, planId: string, expectedHeadId: string | null) =>
    apiClient.post<PlanEditsState>(`${BASE}/projects/${projectId}/plans/${planId}/edits/undo`, { expectedHeadId }),
  /** Revient au plan proposé. */
  resetPlanEdits: (projectId: string, planId: string, expectedHeadId: string | null) =>
    apiClient.post<PlanEditsState>(`${BASE}/projects/${projectId}/plans/${planId}/edits/reset`, { expectedHeadId }),

  // ── Rédaction des articles d'une base à construire (plan-construire-v1, lot C) ──
  /**
   * 202 : la rédaction part en file. Refus : PLAN_NOT_LATEST, ANSWERS_CHANGED (réponses changées
   * depuis le plan, C-Q1), CARDS_PENDING, ANALYSIS_IN_PROGRESS, PLAN_IN_PROGRESS, BUILD_IN_PROGRESS,
   * BUILD_QUOTA_EXCEEDED, 503 BUILD_UNAVAILABLE (avant la migration du back).
   */
  launchBuild: (projectId: string, planId: string) =>
    apiClient.post<OnboardingBuild>(`${BASE}/projects/${projectId}/plans/${planId}/builds`, {}),
  /** Les rédactions du plan, la plus récente d'abord ; le quota et ce que le back dit du lancement en meta. */
  listBuilds: (projectId: string, planId: string) =>
    apiClient.getWithMeta<OnboardingBuild[], BuildsMeta>(`${BASE}/projects/${projectId}/plans/${planId}/builds`),
  /** La rédaction telle que livrée (construction 0.1.0) ; 404 avant la réussite. */
  getBuildContent: (projectId: string, buildId: string) =>
    apiClient.get<BuildContent>(`${BASE}/projects/${projectId}/builds/${buildId}/content`),
  /** Le commentaire courant de la rédaction et de chaque article commenté. */
  listBuildComments: (projectId: string, buildId: string) =>
    apiClient.get<BuildComment[]>(`${BASE}/projects/${projectId}/builds/${buildId}/comments`),
  /** 201 ; 409 COMMENT_CONFLICT si le commentaire courant a changé, BUILD_READ_ONLY sur une rédaction remplacée. */
  commentBuild: (projectId: string, buildId: string, body: { subjectId: string | null; expectedCurrentId: string | null; comment: string }) =>
    apiClient.post<BuildComment>(`${BASE}/projects/${projectId}/builds/${buildId}/comments`, body),
  cancelBuildComment: (projectId: string, buildId: string, commentId: string) =>
    apiClient.post<{ cancelled: BuildComment; current: BuildComment | null }>(`${BASE}/projects/${projectId}/builds/${buildId}/comments/${commentId}/cancel`, {}),

  // ── Correction de la base (plan-correction-produit.md, lot 3) ──
  /**
   * 202 : la correction part en file. Refus : CARDS_PENDING, CORRECTION_IN_PROGRESS,
   * ANALYSIS_IN_PROGRESS, ANALYSIS_NOT_LATEST, CORRECTION_QUOTA_EXCEEDED, AUDIT_NOT_CORRECTABLE.
   */
  launchCorrection: (projectId: string, analysisId: string) =>
    apiClient.post<OnboardingCorrection>(`${BASE}/projects/${projectId}/analyses/${analysisId}/corrections`, {}),
  /** Les corrections de l'analyse, la plus récente d'abord ; le quota de l'organisation en meta. */
  listCorrections: (projectId: string, analysisId: string) =>
    apiClient.getWithMeta<OnboardingCorrection[], { quota: CorrectionQuota }>(`${BASE}/projects/${projectId}/analyses/${analysisId}/corrections`),
  getCorrection: (projectId: string, correctionId: string) =>
    apiClient.get<OnboardingCorrection>(`${BASE}/projects/${projectId}/corrections/${correctionId}`),
  /** La base corrigée (correction 0.1.0) ; 404 avant la réussite. */
  getBase: (projectId: string, correctionId: string) =>
    apiClient.get<BaseVersion>(`${BASE}/projects/${projectId}/corrections/${correctionId}/base`),
  listReviews: (projectId: string, correctionId: string) =>
    apiClient.get<ReviewsState>(`${BASE}/projects/${projectId}/corrections/${correctionId}/reviews`),
  /** 201 ; 409 REVIEW_CONFLICT si l'avis courant a changé, BASE_READ_ONLY sur une correction précédente. */
  review: (projectId: string, correctionId: string, body: {
    itemId: string; expectedCurrentId: string | null; verdict: Verdict | null; correctedText: string | null;
    correctedTexts: Record<string, string> | null; comment: string | null;
  }) => apiClient.post<Review>(`${BASE}/projects/${projectId}/corrections/${correctionId}/reviews`, body),
  cancelReview: (projectId: string, correctionId: string, reviewId: string) =>
    apiClient.post<ChainCancelResult<Review>>(`${BASE}/projects/${projectId}/corrections/${correctionId}/reviews/${reviewId}/cancel`, {}),
  listSectionComments: (projectId: string, correctionId: string) =>
    apiClient.get<SectionComment[]>(`${BASE}/projects/${projectId}/corrections/${correctionId}/section-comments`),
  commentSection: (projectId: string, correctionId: string, body: { sectionKey: string; expectedCurrentId: string | null; comment: string }) =>
    apiClient.post<SectionComment>(`${BASE}/projects/${projectId}/corrections/${correctionId}/section-comments`, body),
  /**
   * Valide la nouvelle base : 201, nouvelle version ; 200, avis inchangés (la dernière).
   * 409 REVIEWS_PENDING (un avis manque), BASE_READ_ONLY.
   */
  validateBase: (projectId: string, correctionId: string) =>
    apiClient.post<ValidationSummary>(`${BASE}/projects/${projectId}/corrections/${correctionId}/validations`, {}),
  /** Les versions validées, la plus récente d'abord. */
  listValidations: (projectId: string, correctionId: string) =>
    apiClient.get<ValidationSummary[]>(`${BASE}/projects/${projectId}/corrections/${correctionId}/validations`),
  getValidation: (projectId: string, validationId: string) =>
    apiClient.get<Validation>(`${BASE}/projects/${projectId}/validations/${validationId}`),
  /** « Corriger » sur n'importe quelle section : le texte courant de chaque section corrigée. */
  listSectionFixes: (projectId: string, correctionId: string) =>
    apiClient.get<SectionFix[]>(`${BASE}/projects/${projectId}/corrections/${correctionId}/section-fixes`),
  fixSection: (projectId: string, correctionId: string, body: { sectionKey: string; expectedCurrentId: string | null; correctedText: string }) =>
    apiClient.post<SectionFix>(`${BASE}/projects/${projectId}/corrections/${correctionId}/section-fixes`, body),
  cancelSectionFix: (projectId: string, correctionId: string, fixId: string) =>
    apiClient.post<ChainCancelResult<SectionFix>>(`${BASE}/projects/${projectId}/corrections/${correctionId}/section-fixes/${fixId}/cancel`, {}),
  cancelSectionComment: (projectId: string, correctionId: string, commentId: string) =>
    apiClient.post<ChainCancelResult<SectionComment>>(`${BASE}/projects/${projectId}/corrections/${correctionId}/section-comments/${commentId}/cancel`, {}),

  // ── Base de connaissance depuis la version propre (plan-articles-v1, lot 2) — administrateurs seulement ──
  /**
   * 201 : l'aperçu enregistré (titres des regroupements écrits par le modèle à cet appel).
   * 409 KNOWLEDGE_MODULE_DISABLED ; 403 hors administrateur.
   */
  previewKnowledgeBase: (projectId: string, validationId: string) =>
    apiClient.post<KnowledgeBasePreview>(`${BASE}/projects/${projectId}/validations/${validationId}/knowledge-base?dryRun=1`, {}),
  /**
   * 202 : la création de cet aperçu part en file (ou reprend après un échec). 409
   * KNOWLEDGE_BASE_NOT_EMPTY, KNOWLEDGE_BASE_CREATION_RUNNING, KNOWLEDGE_MODULE_DISABLED, CONFLICT (déjà
   * créée) ; 403 limite d'articles ou rôle.
   */
  createKnowledgeBase: (projectId: string, validationId: string, creationId: string) =>
    apiClient.post<KnowledgeBaseCreation>(`${BASE}/projects/${projectId}/validations/${validationId}/knowledge-base`, { creationId }),
  /**
   * La dernière création du projet (lancée d'abord, sinon le dernier aperçu) ou null : statut,
   * progression, erreur, identifiant. Admin ou manager ; 404 hors de l'organisation.
   */
  getLatestKnowledgeBaseCreation: (projectId: string) =>
    apiClient.get<LatestKnowledgeBaseCreation | null>(`${BASE}/projects/${projectId}/knowledge-base`),
  /** L'aperçu et l'état de sa création (progression, code d'erreur) ; administrateurs seulement. */
  getKnowledgeBaseCreation: (projectId: string, creationId: string) =>
    apiClient.get<KnowledgeBaseCreation>(`${BASE}/projects/${projectId}/knowledge-base/${creationId}`),

  // ── Base de connaissance depuis une rédaction (plan-construire-v1, lot D) ──
  /** L'état du bloc d'une rédaction : lancement possible (sinon pourquoi), dernière création. Tout membre. */
  getBuildKnowledgeBase: (projectId: string, buildId: string) =>
    apiClient.get<BuildKnowledgeBaseState>(`${BASE}/projects/${projectId}/builds/${buildId}/knowledge-base`),
  /**
   * 201 : l'aperçu enregistré, sans appel au modèle ; `applyAudienceTags` (défaut vrai) n'a d'effet
   * que si la rédaction distingue des publics. 409 avec le code et le message du bouton grisé.
   */
  previewBuildKnowledgeBase: (projectId: string, buildId: string, applyAudienceTags: boolean) =>
    apiClient.post<BuildKnowledgeBasePreview>(`${BASE}/projects/${projectId}/builds/${buildId}/knowledge-base?dryRun=1`, { applyAudienceTags }),
  /** 202 : la création de cet aperçu part en file (ou reprend après un échec). */
  createBuildKnowledgeBase: (projectId: string, buildId: string, creationId: string) =>
    apiClient.post<BuildKnowledgeBaseCreation>(`${BASE}/projects/${projectId}/builds/${buildId}/knowledge-base`, { creationId }),
  /** L'aperçu d'une création depuis une rédaction et son état (progression, code d'erreur). */
  getBuildKnowledgeBaseCreation: (projectId: string, creationId: string) =>
    apiClient.get<BuildKnowledgeBaseCreation>(`${BASE}/projects/${projectId}/knowledge-base/${creationId}`),
};
