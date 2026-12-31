import { z } from 'zod';
import { accountContracts } from './account.ts';
import { accountExportContracts } from './account-export.ts';
import { agentContracts } from './agents.ts';
import { answerReminderContracts } from './answer-reminders.ts';
import { approvalContracts } from './approvals.ts';
import { askContracts } from './asks.ts';
import { assistContracts } from './assist.ts';
import { attachmentContracts } from './attachments.ts';
import { attendanceContracts } from './attendance.ts';
import { auditContracts } from './audit.ts';
import { authContracts } from './auth.ts';
import { automationContracts } from './automation.ts';
import { boardDependencyContracts } from './board-dependencies.ts';
import { boardFieldContracts } from './board-fields.ts';
import { boardPeopleContracts } from './board-people.ts';
import { boardStateContracts } from './board-states.ts';
import { boardTemplateContracts } from './board-templates.ts';
import { boardWatchContracts } from './board-watch.ts';
import { boardWeekContracts } from './board-week.ts';
import { budgetContracts } from './budgets.ts';
import { calendarContracts } from './calendar.ts';
import { catchUpContracts } from './catch-up.ts';
import { channelContracts } from './channels.ts';
import { charterContracts } from './charter.ts';
import { chatBridgeContracts } from './chat-bridge.ts';
import { chatReadContracts } from './chat-reads.ts';
import { checkinContracts } from './checkins.ts';
import { committeeContracts } from './committees.ts';
import { type Contract, statusesOf } from './contract.ts';
import { contributionContracts } from './contribution.ts';
import { customerContracts } from './customers.ts';
import { cycleContracts } from './cycles.ts';
import { dashboardContracts } from './dashboards.ts';
import { decisionContracts } from './decisions.ts';
import { delegationContracts } from './delegations.ts';
import { directContracts } from './direct.ts';
import { discussionContracts } from './discussion.ts';
import { documentCommentContracts } from './document-comments.ts';
import { documentConfirmationContracts } from './document-confirmations.ts';
import { documentTemplateContracts } from './document-templates.ts';
import { documentContracts } from './documents.ts';
import { duesContracts } from './dues.ts';
import { emailChangeContracts } from './email-change.ts';
import { emailInContracts } from './email-in.ts';
import { exportContracts } from './exports.ts';
import { favouriteContracts } from './favourites.ts';
import { feedContracts } from './feed.ts';
import { feedHighlightContracts } from './feed-highlights.ts';
import { feedbackContracts } from './feedback.ts';
import { firstWeekContracts } from './first-week.ts';
import { forecastContracts } from './forecasts.ts';
import { githubContracts } from './github.ts';
import { handoffContracts } from './handoffs.ts';
import { handoverContracts } from './handover.ts';
import { hillChartContracts } from './hill-charts.ts';
import { homeLayoutContracts } from './home-layout.ts';
import { ideaContracts } from './ideas.ts';
import { importContracts } from './imports.ts';
import { initiativeContracts } from './initiatives.ts';
import { insightContracts } from './insights.ts';
import { interestRegisterContracts } from './interest-register.ts';
import { inviteRequestContracts } from './invite-requests.ts';
import { issueBlockContracts } from './issue-blocks.ts';
import { issueDuplicateContracts } from './issue-duplicates.ts';
import { issueGraphContracts } from './issue-graph.ts';
import { issueHistoryContracts } from './issue-history.ts';
import { issueRelationContracts } from './issue-relations.ts';
import { issueTemplateContracts } from './issue-templates.ts';
import { issueTypeContracts } from './issue-types.ts';
import { issueContracts } from './issues.ts';
import { bulkIssueContracts } from './issues-bulk.ts';
import { labelContracts } from './labels.ts';
import { mailStopContracts } from './mail-stop.ts';
import { meetingActionsContracts } from './meeting-actions.ts';
import { meetingAgendaContracts } from './meeting-agenda.ts';
import { meetingPaperContracts } from './meeting-papers.ts';
import { meetingContracts } from './meetings.ts';
import { memberContracts } from './members.ts';
import { milestoneContracts } from './milestones.ts';
import { minutesContracts } from './minutes.ts';
import { motionContracts } from './motions.ts';
import { notificationSettingContracts, unsubscribeContracts } from './notification-settings.ts';
import { notificationContracts } from './notifications.ts';
import { orgDateContracts } from './org-dates.ts';
import { organizationContracts } from './organization.ts';
import { overviewContracts } from './overview.ts';
import { passkeyContracts } from './passkeys.ts';
import { personalTokenContracts } from './personal-tokens.ts';
import { planContracts } from './plans.ts';
import { profileContracts } from './profiles.ts';
import { projectReportContracts } from './project-report.ts';
import { projectUpdateContracts } from './project-updates.ts';
import { projectContracts } from './projects.ts';
import { proofContracts } from './proofs.ts';
import { publicDemoContracts } from './public-demos.ts';
import { publicRecordContracts } from './public-record.ts';
import { pushContracts } from './push.ts';
import { apiReference } from './reference.ts';
import { reimbursementContracts } from './reimbursements.ts';
import { releaseContracts } from './releases.ts';
import { reminderContracts } from './reminders.ts';
import { repeatContracts } from './repeats.ts';
import { requestFormContracts } from './request-forms.ts';
import { resolutionContracts } from './resolutions.ts';
import { retroContracts } from './retros.ts';
import { rewindContracts } from './rewind.ts';
import { riskContracts } from './risks.ts';
import { roomPollContracts } from './room-polls.ts';
import { saphaChatContracts } from './sapha-chat.ts';
import { savedReplyContracts } from './saved-replies.ts';
import { savedViewContracts } from './saved-views.ts';
import { scheduledMessageContracts } from './scheduled-messages.ts';
import { seatHandoverContracts } from './seat-handovers.ts';
import { seatContracts } from './seats.ts';
import { serviceHoursContracts } from './service-hours.ts';
import { sidebarGroupsContracts } from './sidebar-groups.ts';
import { signInProviderContracts } from './sign-in-providers.ts';
import { signalContracts } from './signals.ts';
import { signupSheetContracts } from './signup-sheets.ts';
import { skillsMatrixContracts } from './skills-matrix.ts';
import { spaceContracts } from './spaces.ts';
import { starContracts } from './stars.ts';
import { statusContracts } from './status.ts';
import { storyContracts } from './stories.ts';
import { surveyContracts } from './surveys.ts';
import { timeBlockContracts } from './time-blocks.ts';
import { timeEntryContracts } from './time-entries.ts';
import { timeOffContracts } from './time-off.ts';
import { timePollContracts } from './time-polls.ts';
import { todayContracts } from './today.ts';
import { trashContracts } from './trash.ts';
import { triageContracts } from './triage.ts';
import { twoFactorContracts } from './two-factor.ts';
import { usageCountContracts } from './usage-counts.ts';
import { webhookContracts } from './webhooks.ts';
import { weekContracts } from './week.ts';
import { welcomeBriefContracts } from './welcome-brief.ts';
import { workflowContracts } from './workflows.ts';
import { workloadContracts } from './workload.ts';
import { workspaceContracts } from './workspaces.ts';

export {
  AGENT_CHANGE_STATES,
  AGENT_CHANGES_SHOWN,
  RUN_STEPS_SHOWN,
  RUNS_SHOWN,
} from './agents.ts';
export { SEARCH_KINDS, SEARCH_LIMIT_MAX } from './audit.ts';
export {
  AUTOMATION_BRANCH_ACTIONS_MAX,
  AUTOMATION_BRANCHES_MAX,
  AUTOMATION_CONDITIONS_MAX,
  AUTOMATION_HOOK_MAX_BYTES,
  AUTOMATION_MAX_DEPTH,
  AUTOMATION_MORE_ACTIONS_MAX,
  AUTOMATION_MOVE_MAX,
  AUTOMATION_PREVIEW_DAYS,
  AUTOMATION_PREVIEW_SHOWN,
  AUTOMATION_RULES_MAX,
  AUTOMATION_TRIGGERS,
  type AutomationAction,
  type AutomationBranch,
  type AutomationCondition,
  automationAction,
  automationHookPath,
  automationSchedule,
  CONDITION_FIELDS,
  CONDITION_OPS,
  ISSUE_TRIGGERS,
  type RuleTrigger,
} from './automation.ts';
export { BOARD_DEPENDENCIES_MAX } from './board-dependencies.ts';
export { BOARD_TEMPLATE_ISSUES_MAX, BOARD_TEMPLATES_MAX } from './board-templates.ts';
export { CATCH_UP_DAYS_MAX } from './catch-up.ts';
export { UNREAD_SHOWN_MAX } from './chat-reads.ts';
export * from './contract.ts';
export {
  CUSTOMER_NAME_MAX,
  CUSTOMER_NOTE_MAX,
  CUSTOMER_REQUESTS_SHOWN,
  CUSTOMERS_MAX,
  CUSTOMERS_PER_ISSUE_MAX,
} from './customers.ts';
export { CYCLE_DAYS_MAX } from './cycles.ts';
export {
  DECISION_VERIFY_STATES,
  DECISIONS_LIST_MAX,
  decisionInput,
  decisionSourceInput,
} from './decisions.ts';
export {
  DIRECT_DOWNLOAD_MAX_MESSAGES,
  DIRECT_DOWNLOAD_MINUTES,
  DIRECT_GROUP_MAX,
  DIRECT_REPORT_CONTEXT_MAX,
  DIRECT_RETENTION_DAYS_MAX,
  DIRECT_STARTS_PER_DAY,
} from './direct.ts';
export { DISCUSSION_LIMIT, DISCUSSION_PREVIEW_CHARS } from './discussion.ts';
export { DOCUMENT_TEMPLATE_TEXT_MAX, DOCUMENT_TEMPLATES_MAX } from './document-templates.ts';
export {
  EXPORT_KEEP_DAYS,
  EXPORT_KINDS,
  EXPORT_LINK_MINUTES,
  EXPORT_STATUSES,
  EXPORTS_SHOWN,
  type ExportKind,
} from './exports.ts';
export { FAVOURITE_KINDS, FAVOURITES_MAX, type FavouriteKind } from './favourites.ts';
export {
  CELEBRATION_KINDS,
  type CelebrationKind,
  PROJECT_HEALTH_STATES,
  type ProjectHealthState,
} from './feed-highlights.ts';
export {
  OFFLINE_DUPLICATE_EVALUATION,
  SUGGESTION_ACTIONS,
  SUGGESTION_KINDS,
} from './feedback.ts';
export {
  FORECAST_HORIZON_WEEKS,
  FORECAST_MIN_WEEKS,
  FORECAST_STATES,
  FORECAST_TRIALS,
  FORECAST_WEEKS,
  type ForecastState,
} from './forecasts.ts';
export { PULL_REQUEST_STATES } from './github.ts';
export { HANDOFF_LINK_KINDS, type HandoffBrief } from './handoffs.ts';
export {
  CATCH_UP_DECISIONS,
  CATCH_UP_MEETINGS,
  CATCH_UP_NOTES,
  CATCH_UP_UNASSIGNED,
  HANDOVER_ITEMS_MAX,
  HANDOVER_KINDS,
  HANDOVER_NOTE_MAX,
  HANDOVER_NOTES_DAYS,
  HANDOVER_SKIP_REASONS,
  type Holdings,
  type NewcomerCatchUp,
} from './handover.ts';
export type { MemberIdea } from './ideas.ts';
export {
  IMPORT_CSV_MAX_BYTES,
  IMPORT_PROBLEMS_SHOWN,
  IMPORT_REMOTE_MAX_ISSUES,
  IMPORT_ZIP_MAX_BYTES,
} from './imports.ts';
export {
  INITIATIVE_DESCRIPTION_MAX,
  INITIATIVE_NAME_MAX,
  INITIATIVE_PROJECTS_MAX,
  INITIATIVE_STATUSES,
  INITIATIVES_MAX,
  type InitiativeStatus,
} from './initiatives.ts';
export {
  BREAKDOWN_MEASURES,
  BREAKDOWN_PERIOD_WEEKS,
  BREAKDOWN_PERIODS,
  BREAKDOWN_SLICES,
  BREAKDOWN_TOP,
  type BreakdownMeasure,
  type BreakdownPeriod,
  type BreakdownSlice,
  HEALTH_HOURS,
  INSIGHT_MIN_SAMPLE,
  INSIGHT_WEEKS,
  INSTRUMENT_BOUNDS_MS,
  INSTRUMENTS,
  type Instrument,
  QUEUED_FOR_HEADER,
  SUGGESTION_DAYS,
  TRIAGE_INSIGHT_DAYS,
} from './insights.ts';
export { INVITE_NOTE_MAX, type InviteRequest } from './invite-requests.ts';
export { BLOCKERS_MAX, WAITING_SHIFT_MAX } from './issue-blocks.ts';
export { HISTORY_SHOWN } from './issue-history.ts';
export { RELATED_MAX } from './issue-relations.ts';
export { ISSUE_TEMPLATES_MAX } from './issue-templates.ts';
export {
  BULK_ISSUES_MAX,
  BULK_SKIP_REASONS,
  type BulkChange,
} from './issues-bulk.ts';
export { LABEL_DESCRIPTION_MAX, LABEL_ISSUES_SHOWN } from './labels.ts';
export { MY_MEETINGS_LIMIT, MY_MEETINGS_MAX_HOURS } from './meetings.ts';
export { MILESTONE_NAME_MAX, MILESTONES_PER_BOARD } from './milestones.ts';
export type { MinutesView } from './minutes.ts';
export { MINUTES_CHECK_RESULTS } from './minutes.ts';
export type { MotionsBoard } from './motions.ts';
export {
  TOKEN_LIFETIMES,
  TOKEN_SCOPES,
  TOKEN_WORKSPACES_MAX,
  TOKENS_MAX,
} from './personal-tokens.ts';
export {
  PLAN_EXTRAS_MAX,
  PLAN_HOURS_PER_DAY,
  PLAN_PEOPLE_MAX,
  PLAN_PLATFORMS,
  PLAN_ROLES,
  PLAN_TASK_DAYS_MAX,
  PLAN_TASKS_MAX,
  type PlanCreateRequest,
  type PlanDraft,
  type PlanDraftRequest,
  type PlanRole,
} from './plans.ts';
export {
  type ProjectReport,
  REPORT_CYCLES_MAX,
  REPORT_DECISIONS_MAX,
  REPORT_OPEN_SHOWN,
  REPORT_RETROS_MAX,
} from './project-report.ts';
export {
  PROJECT_UPDATE_FRESH_DAYS,
  PROJECT_UPDATE_HEALTH,
  PROJECT_UPDATE_MAX_LENGTH,
  type ProjectUpdateHealth,
  UPDATE_DRAFT_STATUSES,
  type UpdateDraftCounts,
} from './project-updates.ts';
export {
  DEMO_DESCRIPTION_MAX,
  DEMO_TITLE_MAX,
  PUBLIC_SAMPLE_ISSUES,
  PUBLIC_SIMILAR_MODELS,
  PUBLIC_SIMILAR_SHOWN,
  type PublicPlan,
  type PublicSampleIssue,
  type PublicSimilarAnswer,
  type PublicSimilarModel,
} from './public-demos.ts';
export { PUBLIC_RECORD_CHECK_RESULTS } from './public-record.ts';
export { REMINDER_SUBJECTS } from './reminders.ts';
export { SAVED_VIEWS_PER_PROJECT } from './saved-views.ts';
export {
  SIGNAL_THEME_ISSUES_MAX,
  SIGNAL_THEME_NAMES_SHOWN,
  SIGNALS_REQUESTS_MAX,
  SIGNALS_THEMES_SHOWN,
} from './signals.ts';
export { STARS_MAX } from './stars.ts';
export { TIME_ENTRIES_SHOWN, TIME_EXPORT_DAYS_MAX, TIME_EXPORT_MAX } from './time-entries.ts';
export {
  TRIAGE_MATCHES_MAX,
  TRIAGE_REASON_MAX,
  TRIAGE_SHOWN_MAX,
  TRIAGE_SNOOZE_DAYS_MAX,
  type TriageItem,
} from './triage.ts';
export {
  WEBHOOK_ATTEMPTS,
  WEBHOOK_DELIVERIES_SHOWN,
  WEBHOOK_EVENT_NAMES,
  WEBHOOK_EVENTS,
  WEBHOOKS_MAX,
  type WebhookEvent,
} from './webhooks.ts';
export { WEEK_WINDOW_MAX_HOURS } from './week.ts';
export type { WelcomeBrief } from './welcome-brief.ts';
export {
  AUTO_PAUSE,
  type BoardApprover,
  PROPOSAL_EXPIRY_DAYS,
  PROPOSAL_FIELDS,
  PROPOSAL_LABELS_MAX,
  PROPOSAL_REASON_MAX,
  PROPOSAL_STATUSES,
  type Proposal,
  type ProposalChange,
  type ProposalField,
  type ProposalStatus,
  proposalChangeSchema,
  REVIEW_CHASE,
  STALE_REVIEWS_JOB,
  WEEKLY_REWORD_JOB,
  WEEKLY_UPDATE,
  WEEKLY_UPDATE_JOB,
  type WeeklyRewordJob,
  WORKFLOW_CATALOGUE,
  WORKFLOW_KEYS,
  WORKFLOW_LIMITS,
  WORKFLOW_TRIAGE_JOB,
  type WorkflowKey,
  type WorkflowTriageJob,
  type WorkflowView,
} from './workflows.ts';
export { WORKLOAD_HEAVY_MIN, WORKLOAD_HEAVY_RATIO } from './workload.ts';

/** Every route the API serves through a contract, by name. */
export const contracts = {
  ...workspaceContracts,
  ...usageCountContracts,
  ...publicRecordContracts,
  ...statusContracts,
  ...workloadContracts,
  ...projectContracts,
  ...projectUpdateContracts,
  ...projectReportContracts,
  ...rewindContracts,
  ...memberContracts,
  ...handoverContracts,
  ...welcomeBriefContracts,
  ...agentContracts,
  ...feedbackContracts,
  ...labelContracts,
  ...savedViewContracts,
  ...issueContracts,
  ...discussionContracts,
  ...bulkIssueContracts,
  ...issueBlockContracts,
  ...issueGraphContracts,
  ...issueRelationContracts,
  ...issueDuplicateContracts,
  ...customerContracts,
  ...signalContracts,
  ...initiativeContracts,
  ...decisionContracts,
  ...riskContracts,
  ...surveyContracts,
  ...boardDependencyContracts,
  ...hillChartContracts,
  ...approvalContracts,
  ...documentContracts,
  ...documentTemplateContracts,
  ...documentCommentContracts,
  ...channelContracts,
  ...scheduledMessageContracts,
  ...answerReminderContracts,
  ...roomPollContracts,
  ...askContracts,
  ...savedReplyContracts,
  ...cycleContracts,
  ...milestoneContracts,
  ...retroContracts,
  ...boardStateContracts,
  ...boardFieldContracts,
  ...boardWeekContracts,
  ...boardTemplateContracts,
  ...chatReadContracts,
  ...directContracts,
  ...starContracts,
  ...trashContracts,
  ...favouriteContracts,
  ...boardWatchContracts,
  ...boardPeopleContracts,
  ...issueHistoryContracts,
  ...meetingContracts,
  ...meetingPaperContracts,
  ...documentConfirmationContracts,
  ...meetingAgendaContracts,
  ...meetingActionsContracts,
  ...timePollContracts,
  ...minutesContracts,
  ...motionContracts,
  ...resolutionContracts,
  ...orgDateContracts,
  ...interestRegisterContracts,
  ...skillsMatrixContracts,
  ...committeeContracts,
  ...delegationContracts,
  ...reimbursementContracts,
  ...duesContracts,
  ...budgetContracts,
  ...attendanceContracts,
  ...serviceHoursContracts,
  ...signupSheetContracts,
  ...notificationContracts,
  ...reminderContracts,
  ...repeatContracts,
  ...issueTemplateContracts,
  ...issueTypeContracts,
  ...releaseContracts,
  ...forecastContracts,
  ...triageContracts,
  ...requestFormContracts,
  ...ideaContracts,
  ...timeEntryContracts,
  ...timeBlockContracts,
  ...timeOffContracts,
  ...notificationSettingContracts,
  ...unsubscribeContracts,
  ...pushContracts,
  ...auditContracts,
  ...overviewContracts,
  ...homeLayoutContracts,
  ...sidebarGroupsContracts,
  ...firstWeekContracts,
  ...catchUpContracts,
  ...attachmentContracts,
  ...authContracts,
  ...twoFactorContracts,
  ...passkeyContracts,
  ...signInProviderContracts,
  ...storyContracts,
  ...profileContracts,
  ...feedContracts,
  ...feedHighlightContracts,
  ...spaceContracts,
  ...todayContracts,
  ...assistContracts,
  ...saphaChatContracts,
  ...insightContracts,
  ...contributionContracts,
  ...proofContracts,
  ...checkinContracts,
  ...charterContracts,
  ...organizationContracts,
  ...seatContracts,
  ...seatHandoverContracts,
  ...dashboardContracts,
  ...calendarContracts,
  ...automationContracts,
  ...weekContracts,
  ...accountContracts,
  ...accountExportContracts,
  ...emailChangeContracts,
  ...mailStopContracts,
  ...exportContracts,
  ...importContracts,
  ...webhookContracts,
  ...personalTokenContracts,
  ...githubContracts,
  ...emailInContracts,
  ...handoffContracts,
  ...chatBridgeContracts,
  ...workflowContracts,
  ...planContracts,
  ...publicDemoContracts,
  ...inviteRequestContracts,
} as const satisfies Record<string, Contract>;

export type ContractName = keyof typeof contracts;

/** `/workspaces/:workspaceId` as OpenAPI spells it: `/workspaces/{workspaceId}`. */
function openApiPath(path: string): string {
  return path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

function jsonSchema(schema: z.ZodType, io: 'input' | 'output') {
  return z.toJSONSchema(schema, {
    io,
    // A Date is the one type JSON cannot carry; it travels as an ISO string.
    unrepresentable: 'any',
    override: (ctx) => {
      if (ctx.zodSchema._zod.def.type === 'date') {
        ctx.jsonSchema.type = 'string';
        ctx.jsonSchema.format = 'date-time';
      }
    },
  });
}

function parameters(schema: z.ZodType | undefined, where: 'path' | 'query') {
  if (!schema) return [];
  const { properties = {}, required = [] } = jsonSchema(schema, 'input') as {
    properties?: Record<string, unknown>;
    required?: string[];
  };
  return Object.entries(properties).map(([name, property]) => ({
    name,
    in: where,
    required: where === 'path' || required.includes(name),
    schema: property,
  }));
}

/**
 * The OpenAPI 3.1 document for every contract, generated: never edited by
 * hand. `bun run openapi` writes it to docs/openapi.json, and a test fails
 * when that file is not what this returns.
 */
/** The API reference as Markdown, from the same contracts (C7). */
export const apiReferenceMarkdown = (table: Record<string, Contract> = contracts) =>
  apiReference(table);

export function openApiDocument(table: Record<string, Contract> = contracts) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [name, route] of Object.entries(table)) {
    const operation = {
      operationId: name,
      summary: route.summary,
      parameters: [...parameters(route.params, 'path'), ...parameters(route.query, 'query')],
      ...(route.body
        ? {
            requestBody: {
              required: true,
              content: { 'application/json': { schema: jsonSchema(route.body, 'input') } },
            },
          }
        : route.rawBody
          ? {
              requestBody: {
                required: true,
                content: { [route.rawBody]: { schema: { type: 'string', format: 'binary' } } },
              },
            }
          : {}),
      responses: Object.fromEntries(
        statusesOf(route).map((status) => [
          String(status),
          route.response
            ? {
                description: 'OK',
                content: { 'application/json': { schema: jsonSchema(route.response, 'output') } },
              }
            : { description: 'No content' },
        ]),
      ),
    };
    const key = openApiPath(route.path);
    paths[key] = { ...paths[key], [route.method.toLowerCase()]: operation };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'Robis API',
      version: '0',
      description:
        'Generated from the route contracts in shared/contracts/src/http. A refused request answers { error, message }.',
    },
    paths,
  };
}
