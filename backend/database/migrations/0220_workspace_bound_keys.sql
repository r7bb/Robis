-- Hand-written: every key between two tables of one workspace now carries the workspace too,
-- so a row can never point at another workspace’s row. Each existing key and what it does on
-- delete stays; these twins only refuse a mismatch. They are added NOT VALID and then checked,
-- and a check that finds old rows across workspaces warns and leaves that key NOT VALID (still
-- enforced for every new or changed row) rather than stopping the deploy.
-- The twins are checked at commit, after every cascade and set null has run, so the order in
-- which Postgres fires its key triggers can never make a twin refuse a delete the plain key allows.
-- A lock that cannot be had within 30 seconds stops the deploy rather than leaving it waiting.
SET LOCAL lock_timeout = '30s';
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "automation_rules" ADD CONSTRAINT "automation_rules_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "board_fields" ADD CONSTRAINT "board_fields_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "board_states" ADD CONSTRAINT "board_states_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "channels" ADD CONSTRAINT "channels_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "checkin_rounds" ADD CONSTRAINT "checkin_rounds_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "cycles" ADD CONSTRAINT "cycles_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "direct_conversations" ADD CONSTRAINT "direct_conversations_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "direct_messages" ADD CONSTRAINT "direct_messages_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "initiatives" ADD CONSTRAINT "initiatives_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "issue_templates" ADD CONSTRAINT "issue_templates_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "issue_types" ADD CONSTRAINT "issue_types_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "labels" ADD CONSTRAINT "labels_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD CONSTRAINT "project_update_drafts_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "project_updates" ADD CONSTRAINT "project_updates_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "releases" ADD CONSTRAINT "releases_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "request_forms" ADD CONSTRAINT "request_forms_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "space_replies" ADD CONSTRAINT "space_replies_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "space_threads" ADD CONSTRAINT "space_threads_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "spaces" ADD CONSTRAINT "spaces_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "stories" ADD CONSTRAINT "stories_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "workspace_webhooks" ADD CONSTRAINT "workspace_webhooks_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "agent_steps" ADD CONSTRAINT "agent_steps_run_id_ws_fk" FOREIGN KEY ("workspace_id", "run_id") REFERENCES "agent_runs" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_rule_id_ws_fk" FOREIGN KEY ("workspace_id", "rule_id") REFERENCES "automation_rules" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_field_values" ADD CONSTRAINT "issue_field_values_field_id_ws_fk" FOREIGN KEY ("workspace_id", "field_id") REFERENCES "board_fields" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_state_id_ws_fk" FOREIGN KEY ("workspace_id", "state_id") REFERENCES "board_states" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "asks" ADD CONSTRAINT "asks_channel_id_ws_fk" FOREIGN KEY ("workspace_id", "channel_id") REFERENCES "channels" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "channel_mutes" ADD CONSTRAINT "channel_mutes_channel_id_ws_fk" FOREIGN KEY ("workspace_id", "channel_id") REFERENCES "channels" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "channel_reads" ADD CONSTRAINT "channel_reads_channel_id_ws_fk" FOREIGN KEY ("workspace_id", "channel_id") REFERENCES "channels" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_channel_id_ws_fk" FOREIGN KEY ("workspace_id", "channel_id") REFERENCES "channels" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "scheduled_messages" ADD CONSTRAINT "scheduled_messages_channel_id_ws_fk" FOREIGN KEY ("workspace_id", "channel_id") REFERENCES "channels" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "checkin_ratings" ADD CONSTRAINT "checkin_ratings_round_id_ws_fk" FOREIGN KEY ("workspace_id", "round_id") REFERENCES "checkin_rounds" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "checkin_responses" ADD CONSTRAINT "checkin_responses_round_id_ws_fk" FOREIGN KEY ("workspace_id", "round_id") REFERENCES "checkin_rounds" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_comment_id_ws_fk" FOREIGN KEY ("workspace_id", "comment_id") REFERENCES "comments" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "customer_requests" ADD CONSTRAINT "customer_requests_customer_id_ws_fk" FOREIGN KEY ("workspace_id", "customer_id") REFERENCES "customers" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_cycle_id_ws_fk" FOREIGN KEY ("workspace_id", "cycle_id") REFERENCES "cycles" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "decision_follows" ADD CONSTRAINT "decision_follows_decision_id_ws_fk" FOREIGN KEY ("workspace_id", "decision_id") REFERENCES "decisions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "decision_options" ADD CONSTRAINT "decision_options_decision_id_ws_fk" FOREIGN KEY ("workspace_id", "decision_id") REFERENCES "decisions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "decision_sources" ADD CONSTRAINT "decision_sources_decision_id_ws_fk" FOREIGN KEY ("workspace_id", "decision_id") REFERENCES "decisions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_replaces_id_ws_fk" FOREIGN KEY ("workspace_id", "replaces_id") REFERENCES "decisions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_superseded_by_id_ws_fk" FOREIGN KEY ("workspace_id", "superseded_by_id") REFERENCES "decisions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "direct_messages" ADD CONSTRAINT "direct_messages_conversation_id_ws_fk" FOREIGN KEY ("workspace_id", "conversation_id") REFERENCES "direct_conversations" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "direct_participants" ADD CONSTRAINT "direct_participants_conversation_id_ws_fk" FOREIGN KEY ("workspace_id", "conversation_id") REFERENCES "direct_conversations" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "answer_reminders" ADD CONSTRAINT "answer_reminders_direct_message_id_ws_fk" FOREIGN KEY ("workspace_id", "direct_message_id") REFERENCES "direct_messages" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "direct_messages" ADD CONSTRAINT "direct_messages_reply_to_id_ws_fk" FOREIGN KEY ("workspace_id", "reply_to_id") REFERENCES "direct_messages" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "charter_agreements" ADD CONSTRAINT "charter_agreements_document_id_ws_fk" FOREIGN KEY ("workspace_id", "document_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "document_author_counts" ADD CONSTRAINT "document_author_counts_document_id_ws_fk" FOREIGN KEY ("workspace_id", "document_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "document_comments" ADD CONSTRAINT "document_comments_document_id_ws_fk" FOREIGN KEY ("workspace_id", "document_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "document_links" ADD CONSTRAINT "document_links_document_id_ws_fk" FOREIGN KEY ("workspace_id", "document_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "document_watchers" ADD CONSTRAINT "document_watchers_document_id_ws_fk" FOREIGN KEY ("workspace_id", "document_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_parent_id_ws_fk" FOREIGN KEY ("workspace_id", "parent_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "workspace_charters" ADD CONSTRAINT "workspace_charters_document_id_ws_fk" FOREIGN KEY ("workspace_id", "document_id") REFERENCES "documents" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "idea_votes" ADD CONSTRAINT "idea_votes_idea_id_ws_fk" FOREIGN KEY ("workspace_id", "idea_id") REFERENCES "ideas" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "initiative_projects" ADD CONSTRAINT "initiative_projects_initiative_id_ws_fk" FOREIGN KEY ("workspace_id", "initiative_id") REFERENCES "initiatives" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_types" ADD CONSTRAINT "issue_types_template_id_ws_fk" FOREIGN KEY ("workspace_id", "template_id") REFERENCES "issue_templates" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_type_id_ws_fk" FOREIGN KEY ("workspace_id", "type_id") REFERENCES "issue_types" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "agent_handoffs" ADD CONSTRAINT "agent_handoffs_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "customer_requests" ADD CONSTRAINT "customer_requests_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "email_in_messages" ADD CONSTRAINT "email_in_messages_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_blocks" ADD CONSTRAINT "issue_blocks_blocked_id_ws_fk" FOREIGN KEY ("workspace_id", "blocked_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_blocks" ADD CONSTRAINT "issue_blocks_blocker_id_ws_fk" FOREIGN KEY ("workspace_id", "blocker_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_field_values" ADD CONSTRAINT "issue_field_values_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_imports" ADD CONSTRAINT "issue_imports_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_labels" ADD CONSTRAINT "issue_labels_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_pull_requests" ADD CONSTRAINT "issue_pull_requests_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_relations" ADD CONSTRAINT "issue_relations_high_id_ws_fk" FOREIGN KEY ("workspace_id", "high_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_relations" ADD CONSTRAINT "issue_relations_low_id_ws_fk" FOREIGN KEY ("workspace_id", "low_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_stars" ADD CONSTRAINT "issue_stars_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_watchers" ADD CONSTRAINT "issue_watchers_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_duplicate_of_id_ws_fk" FOREIGN KEY ("workspace_id", "duplicate_of_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_parent_id_ws_fk" FOREIGN KEY ("workspace_id", "parent_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "review_chases" ADD CONSTRAINT "review_chases_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "space_thread_issues" ADD CONSTRAINT "space_thread_issues_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "time_blocks" ADD CONSTRAINT "time_blocks_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "time_entries" ADD CONSTRAINT "time_entries_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "workflow_proposals" ADD CONSTRAINT "workflow_proposals_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_labels" ADD CONSTRAINT "issue_labels_label_id_ws_fk" FOREIGN KEY ("workspace_id", "label_id") REFERENCES "labels" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "answer_reminders" ADD CONSTRAINT "answer_reminders_message_id_ws_fk" FOREIGN KEY ("workspace_id", "message_id") REFERENCES "messages" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "asks" ADD CONSTRAINT "asks_message_id_ws_fk" FOREIGN KEY ("workspace_id", "message_id") REFERENCES "messages" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_reply_to_id_ws_fk" FOREIGN KEY ("workspace_id", "reply_to_id") REFERENCES "messages" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "room_polls" ADD CONSTRAINT "room_polls_message_id_ws_fk" FOREIGN KEY ("workspace_id", "message_id") REFERENCES "messages" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "saved_messages" ADD CONSTRAINT "saved_messages_message_id_ws_fk" FOREIGN KEY ("workspace_id", "message_id") REFERENCES "messages" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_milestone_id_ws_fk" FOREIGN KEY ("workspace_id", "milestone_id") REFERENCES "milestones" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "post_comments" ADD CONSTRAINT "post_comments_post_id_ws_fk" FOREIGN KEY ("workspace_id", "post_id") REFERENCES "posts" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "workflow_provider_calls" ADD CONSTRAINT "workflow_provider_calls_draft_id_ws_fk" FOREIGN KEY ("workspace_id", "draft_id") REFERENCES "project_update_drafts" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD CONSTRAINT "project_update_drafts_update_id_ws_fk" FOREIGN KEY ("workspace_id", "update_id") REFERENCES "project_updates" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "board_dependencies" ADD CONSTRAINT "board_dependencies_blocked_project_id_ws_fk" FOREIGN KEY ("workspace_id", "blocked_project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "board_dependencies" ADD CONSTRAINT "board_dependencies_blocker_project_id_ws_fk" FOREIGN KEY ("workspace_id", "blocker_project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "board_email_inboxes" ADD CONSTRAINT "board_email_inboxes_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "board_fields" ADD CONSTRAINT "board_fields_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "board_states" ADD CONSTRAINT "board_states_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "board_watchers" ADD CONSTRAINT "board_watchers_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "chat_bridges" ADD CONSTRAINT "chat_bridges_default_project_id_ws_fk" FOREIGN KEY ("workspace_id", "default_project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "chat_feeds" ADD CONSTRAINT "chat_feeds_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "cycles" ADD CONSTRAINT "cycles_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "email_in_messages" ADD CONSTRAINT "email_in_messages_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "hill_positions" ADD CONSTRAINT "hill_positions_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "idea_pages" ADD CONSTRAINT "idea_pages_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "initiative_projects" ADD CONSTRAINT "initiative_projects_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issue_imports" ADD CONSTRAINT "issue_imports_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "project_update_drafts" ADD CONSTRAINT "project_update_drafts_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "project_updates" ADD CONSTRAINT "project_updates_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "recurring_issues" ADD CONSTRAINT "recurring_issues_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "request_forms" ADD CONSTRAINT "request_forms_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "trashed_issues" ADD CONSTRAINT "trashed_issues_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_release_id_ws_fk" FOREIGN KEY ("workspace_id", "release_id") REFERENCES "releases" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "release_publications" ADD CONSTRAINT "release_publications_release_id_ws_fk" FOREIGN KEY ("workspace_id", "release_id") REFERENCES "releases" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_request_form_id_ws_fk" FOREIGN KEY ("workspace_id", "request_form_id") REFERENCES "request_forms" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "space_replies" ADD CONSTRAINT "space_replies_parent_id_ws_fk" FOREIGN KEY ("workspace_id", "parent_id") REFERENCES "space_replies" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "space_threads" ADD CONSTRAINT "space_threads_solved_reply_id_ws_fk" FOREIGN KEY ("workspace_id", "solved_reply_id") REFERENCES "space_replies" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "space_replies" ADD CONSTRAINT "space_replies_thread_id_ws_fk" FOREIGN KEY ("workspace_id", "thread_id") REFERENCES "space_threads" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "space_thread_follows" ADD CONSTRAINT "space_thread_follows_thread_id_ws_fk" FOREIGN KEY ("workspace_id", "thread_id") REFERENCES "space_threads" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "space_thread_issues" ADD CONSTRAINT "space_thread_issues_thread_id_ws_fk" FOREIGN KEY ("workspace_id", "thread_id") REFERENCES "space_threads" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "space_threads" ADD CONSTRAINT "space_threads_duplicate_of_id_ws_fk" FOREIGN KEY ("workspace_id", "duplicate_of_id") REFERENCES "space_threads" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "space_follows" ADD CONSTRAINT "space_follows_space_id_ws_fk" FOREIGN KEY ("workspace_id", "space_id") REFERENCES "spaces" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "space_threads" ADD CONSTRAINT "space_threads_space_id_ws_fk" FOREIGN KEY ("workspace_id", "space_id") REFERENCES "spaces" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "story_reactions" ADD CONSTRAINT "story_reactions_story_id_ws_fk" FOREIGN KEY ("workspace_id", "story_id") REFERENCES "stories" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "story_replies" ADD CONSTRAINT "story_replies_story_id_ws_fk" FOREIGN KEY ("workspace_id", "story_id") REFERENCES "stories" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_webhook_id_ws_fk" FOREIGN KEY ("workspace_id", "webhook_id") REFERENCES "workspace_webhooks" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED NOT VALID;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "agent_steps" VALIDATE CONSTRAINT "agent_steps_run_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'agent_steps_run_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "automation_runs" VALIDATE CONSTRAINT "automation_runs_rule_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'automation_runs_rule_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_field_values" VALIDATE CONSTRAINT "issue_field_values_field_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_field_values_field_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issues" VALIDATE CONSTRAINT "issues_state_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issues_state_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "asks" VALIDATE CONSTRAINT "asks_channel_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'asks_channel_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "channel_mutes" VALIDATE CONSTRAINT "channel_mutes_channel_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'channel_mutes_channel_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "channel_reads" VALIDATE CONSTRAINT "channel_reads_channel_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'channel_reads_channel_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "messages" VALIDATE CONSTRAINT "messages_channel_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'messages_channel_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "scheduled_messages" VALIDATE CONSTRAINT "scheduled_messages_channel_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'scheduled_messages_channel_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "checkin_ratings" VALIDATE CONSTRAINT "checkin_ratings_round_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'checkin_ratings_round_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "checkin_responses" VALIDATE CONSTRAINT "checkin_responses_round_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'checkin_responses_round_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "attachments" VALIDATE CONSTRAINT "attachments_comment_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'attachments_comment_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "customer_requests" VALIDATE CONSTRAINT "customer_requests_customer_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'customer_requests_customer_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issues" VALIDATE CONSTRAINT "issues_cycle_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issues_cycle_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "decision_follows" VALIDATE CONSTRAINT "decision_follows_decision_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'decision_follows_decision_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "decision_options" VALIDATE CONSTRAINT "decision_options_decision_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'decision_options_decision_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "decision_sources" VALIDATE CONSTRAINT "decision_sources_decision_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'decision_sources_decision_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "decisions" VALIDATE CONSTRAINT "decisions_replaces_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'decisions_replaces_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "decisions" VALIDATE CONSTRAINT "decisions_superseded_by_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'decisions_superseded_by_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "direct_messages" VALIDATE CONSTRAINT "direct_messages_conversation_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'direct_messages_conversation_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "direct_participants" VALIDATE CONSTRAINT "direct_participants_conversation_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'direct_participants_conversation_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "answer_reminders" VALIDATE CONSTRAINT "answer_reminders_direct_message_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'answer_reminders_direct_message_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "direct_messages" VALIDATE CONSTRAINT "direct_messages_reply_to_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'direct_messages_reply_to_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "charter_agreements" VALIDATE CONSTRAINT "charter_agreements_document_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'charter_agreements_document_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "document_author_counts" VALIDATE CONSTRAINT "document_author_counts_document_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'document_author_counts_document_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "document_comments" VALIDATE CONSTRAINT "document_comments_document_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'document_comments_document_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "document_links" VALIDATE CONSTRAINT "document_links_document_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'document_links_document_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "document_watchers" VALIDATE CONSTRAINT "document_watchers_document_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'document_watchers_document_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "documents" VALIDATE CONSTRAINT "documents_parent_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'documents_parent_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "workspace_charters" VALIDATE CONSTRAINT "workspace_charters_document_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'workspace_charters_document_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "idea_votes" VALIDATE CONSTRAINT "idea_votes_idea_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'idea_votes_idea_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "initiative_projects" VALIDATE CONSTRAINT "initiative_projects_initiative_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'initiative_projects_initiative_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_types" VALIDATE CONSTRAINT "issue_types_template_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_types_template_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issues" VALIDATE CONSTRAINT "issues_type_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issues_type_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "agent_handoffs" VALIDATE CONSTRAINT "agent_handoffs_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'agent_handoffs_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "attachments" VALIDATE CONSTRAINT "attachments_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'attachments_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "automation_runs" VALIDATE CONSTRAINT "automation_runs_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'automation_runs_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "comments" VALIDATE CONSTRAINT "comments_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'comments_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "customer_requests" VALIDATE CONSTRAINT "customer_requests_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'customer_requests_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "email_in_messages" VALIDATE CONSTRAINT "email_in_messages_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'email_in_messages_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_blocks" VALIDATE CONSTRAINT "issue_blocks_blocked_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_blocks_blocked_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_blocks" VALIDATE CONSTRAINT "issue_blocks_blocker_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_blocks_blocker_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_field_values" VALIDATE CONSTRAINT "issue_field_values_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_field_values_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_imports" VALIDATE CONSTRAINT "issue_imports_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_imports_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_labels" VALIDATE CONSTRAINT "issue_labels_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_labels_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_pull_requests" VALIDATE CONSTRAINT "issue_pull_requests_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_pull_requests_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_relations" VALIDATE CONSTRAINT "issue_relations_high_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_relations_high_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_relations" VALIDATE CONSTRAINT "issue_relations_low_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_relations_low_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_stars" VALIDATE CONSTRAINT "issue_stars_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_stars_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_watchers" VALIDATE CONSTRAINT "issue_watchers_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_watchers_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issues" VALIDATE CONSTRAINT "issues_duplicate_of_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issues_duplicate_of_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issues" VALIDATE CONSTRAINT "issues_parent_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issues_parent_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "review_chases" VALIDATE CONSTRAINT "review_chases_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'review_chases_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "space_thread_issues" VALIDATE CONSTRAINT "space_thread_issues_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'space_thread_issues_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "time_blocks" VALIDATE CONSTRAINT "time_blocks_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'time_blocks_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "time_entries" VALIDATE CONSTRAINT "time_entries_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'time_entries_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "workflow_proposals" VALIDATE CONSTRAINT "workflow_proposals_issue_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'workflow_proposals_issue_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_labels" VALIDATE CONSTRAINT "issue_labels_label_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_labels_label_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "answer_reminders" VALIDATE CONSTRAINT "answer_reminders_message_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'answer_reminders_message_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "asks" VALIDATE CONSTRAINT "asks_message_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'asks_message_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "messages" VALIDATE CONSTRAINT "messages_reply_to_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'messages_reply_to_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "room_polls" VALIDATE CONSTRAINT "room_polls_message_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'room_polls_message_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "saved_messages" VALIDATE CONSTRAINT "saved_messages_message_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'saved_messages_message_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issues" VALIDATE CONSTRAINT "issues_milestone_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issues_milestone_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "post_comments" VALIDATE CONSTRAINT "post_comments_post_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'post_comments_post_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "workflow_provider_calls" VALIDATE CONSTRAINT "workflow_provider_calls_draft_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'workflow_provider_calls_draft_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "project_update_drafts" VALIDATE CONSTRAINT "project_update_drafts_update_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'project_update_drafts_update_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "board_dependencies" VALIDATE CONSTRAINT "board_dependencies_blocked_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'board_dependencies_blocked_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "board_dependencies" VALIDATE CONSTRAINT "board_dependencies_blocker_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'board_dependencies_blocker_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "board_email_inboxes" VALIDATE CONSTRAINT "board_email_inboxes_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'board_email_inboxes_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "board_fields" VALIDATE CONSTRAINT "board_fields_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'board_fields_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "board_states" VALIDATE CONSTRAINT "board_states_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'board_states_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "board_watchers" VALIDATE CONSTRAINT "board_watchers_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'board_watchers_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "chat_bridges" VALIDATE CONSTRAINT "chat_bridges_default_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'chat_bridges_default_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "chat_feeds" VALIDATE CONSTRAINT "chat_feeds_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'chat_feeds_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "cycles" VALIDATE CONSTRAINT "cycles_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'cycles_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "decisions" VALIDATE CONSTRAINT "decisions_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'decisions_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "documents" VALIDATE CONSTRAINT "documents_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'documents_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "email_in_messages" VALIDATE CONSTRAINT "email_in_messages_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'email_in_messages_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "hill_positions" VALIDATE CONSTRAINT "hill_positions_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'hill_positions_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "idea_pages" VALIDATE CONSTRAINT "idea_pages_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'idea_pages_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "ideas" VALIDATE CONSTRAINT "ideas_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'ideas_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "initiative_projects" VALIDATE CONSTRAINT "initiative_projects_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'initiative_projects_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issue_imports" VALIDATE CONSTRAINT "issue_imports_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issue_imports_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issues" VALIDATE CONSTRAINT "issues_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issues_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "milestones" VALIDATE CONSTRAINT "milestones_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'milestones_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "project_members" VALIDATE CONSTRAINT "project_members_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'project_members_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "project_update_drafts" VALIDATE CONSTRAINT "project_update_drafts_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'project_update_drafts_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "project_updates" VALIDATE CONSTRAINT "project_updates_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'project_updates_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "recurring_issues" VALIDATE CONSTRAINT "recurring_issues_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'recurring_issues_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "request_forms" VALIDATE CONSTRAINT "request_forms_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'request_forms_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "saved_views" VALIDATE CONSTRAINT "saved_views_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'saved_views_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "trashed_issues" VALIDATE CONSTRAINT "trashed_issues_project_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'trashed_issues_project_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issues" VALIDATE CONSTRAINT "issues_release_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issues_release_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "release_publications" VALIDATE CONSTRAINT "release_publications_release_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'release_publications_release_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "issues" VALIDATE CONSTRAINT "issues_request_form_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'issues_request_form_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "space_replies" VALIDATE CONSTRAINT "space_replies_parent_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'space_replies_parent_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "space_threads" VALIDATE CONSTRAINT "space_threads_solved_reply_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'space_threads_solved_reply_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "space_replies" VALIDATE CONSTRAINT "space_replies_thread_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'space_replies_thread_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "space_thread_follows" VALIDATE CONSTRAINT "space_thread_follows_thread_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'space_thread_follows_thread_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "space_thread_issues" VALIDATE CONSTRAINT "space_thread_issues_thread_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'space_thread_issues_thread_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "space_threads" VALIDATE CONSTRAINT "space_threads_duplicate_of_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'space_threads_duplicate_of_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "space_follows" VALIDATE CONSTRAINT "space_follows_space_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'space_follows_space_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "space_threads" VALIDATE CONSTRAINT "space_threads_space_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'space_threads_space_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "story_reactions" VALIDATE CONSTRAINT "story_reactions_story_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'story_reactions_story_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "story_replies" VALIDATE CONSTRAINT "story_replies_story_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'story_replies_story_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "webhook_deliveries" VALIDATE CONSTRAINT "webhook_deliveries_webhook_id_ws_fk"; EXCEPTION WHEN foreign_key_violation THEN RAISE WARNING 'webhook_deliveries_webhook_id_ws_fk: rows point into another workspace, left NOT VALID'; END $$;
