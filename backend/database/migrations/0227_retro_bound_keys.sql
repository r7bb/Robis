-- Hand-written: the retrospective tables' keys to other tables of one workspace carry the
-- workspace too, as 0220 did for every key before them, so a retrospective, card or +1 can
-- never point at another workspace’s row. The tables are new, so the twins are checked at
-- once. Checked at commit, after every cascade and set null has run (see 0220).
SET LOCAL lock_timeout = '30s';
ALTER TABLE "retros" ADD CONSTRAINT "retros_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "retro_cards" ADD CONSTRAINT "retro_cards_workspace_id_id_key" UNIQUE ("workspace_id", "id");
--> statement-breakpoint
ALTER TABLE "retros" ADD CONSTRAINT "retros_project_id_ws_fk" FOREIGN KEY ("workspace_id", "project_id") REFERENCES "projects" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "retros" ADD CONSTRAINT "retros_cycle_id_ws_fk" FOREIGN KEY ("workspace_id", "cycle_id") REFERENCES "cycles" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "retros" ADD CONSTRAINT "retros_milestone_id_ws_fk" FOREIGN KEY ("workspace_id", "milestone_id") REFERENCES "milestones" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "retro_cards" ADD CONSTRAINT "retro_cards_retro_id_ws_fk" FOREIGN KEY ("workspace_id", "retro_id") REFERENCES "retros" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "retro_cards" ADD CONSTRAINT "retro_cards_issue_id_ws_fk" FOREIGN KEY ("workspace_id", "issue_id") REFERENCES "issues" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "retro_cards" ADD CONSTRAINT "retro_cards_decision_id_ws_fk" FOREIGN KEY ("workspace_id", "decision_id") REFERENCES "decisions" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
--> statement-breakpoint
ALTER TABLE "retro_votes" ADD CONSTRAINT "retro_votes_card_id_ws_fk" FOREIGN KEY ("workspace_id", "card_id") REFERENCES "retro_cards" ("workspace_id", "id") DEFERRABLE INITIALLY DEFERRED;
