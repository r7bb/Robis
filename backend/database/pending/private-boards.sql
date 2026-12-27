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
