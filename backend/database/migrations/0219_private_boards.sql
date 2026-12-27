CREATE TABLE "deleted_private_boards" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"key" text NOT NULL,
	"member_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"board_created_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_members" (
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"added_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_members_project_id_user_id_pk" PRIMARY KEY("project_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "former_board_id" uuid;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "private" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "deleted_private_boards" ADD CONSTRAINT "deleted_private_boards_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deleted_private_boards_workspace_key_idx" ON "deleted_private_boards" USING btree ("workspace_id","key");--> statement-breakpoint
CREATE INDEX "project_members_workspace_user_idx" ON "project_members" USING btree ("workspace_id","user_id");--> statement-breakpoint
CREATE INDEX "project_members_user_idx" ON "project_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "project_members_added_by_idx" ON "project_members" USING btree ("added_by");--> statement-breakpoint
-- Backfill (hand-written): pages take their parent’s board.
-- Private boards: pages take their parent's board.
--
-- A page (a document inside another) now takes its parent's board when it
-- is made, moved or published, so a page under a private board's document
-- is read only by that board's people. Pages made before this have no
-- board of their own and would stay readable by everyone. This gives every
-- page with no board the board of its nearest ancestor that has one.
--
-- Safe to re-run: it only fills project_id where it is null, never changes
-- a board already set, and stops at the workspace's own documents.

with recursive up(id, ancestor, board, depth) as (
  select d.id, p.id, p.project_id, 1
    from documents d
    join documents p on p.id = d.parent_id and p.workspace_id = d.workspace_id
   where d.project_id is null
  union all
  select up.id, p.id, p.project_id, up.depth + 1
    from up
    join documents a on a.id = up.ancestor
    join documents p on p.id = a.parent_id and p.workspace_id = a.workspace_id
   where up.board is null and up.depth < 64
),
nearest as (
  select distinct on (id) id, board
    from up
   where board is not null
   order by id, depth
)
update documents d
   set project_id = nearest.board
  from nearest
 where d.id = nearest.id
   and d.project_id is null;
