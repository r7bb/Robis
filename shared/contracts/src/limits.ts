/**
 * Numbers the client and the server must agree on.
 *
 * A separate module with no imports, exposed as `@robis/shared/limits`. The
 * package barrel pulls in the Zod schemas, and importing it from a client
 * component to read two integers added ~27kB of JavaScript to every page that
 * did. The schemas read these back, so there is still one source of truth.
 */

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 200;

/** Short: a live reset link is a standing takeover risk. */
export const PASSWORD_RESET_TTL_MINUTES = 30;

/** Longer: a welcome message can reasonably sit unread for a day. */
export const EMAIL_VERIFICATION_TTL_MINUTES = 24 * 60;

/** Longest a single chat message may be. Generous: chat is where people paste. */
export const MESSAGE_MAX_LENGTH = 4000;
/**
 * The most rooms one message may go to at once, the room it is written in
 * among them: an announcement to a few teams, not a mailing list.
 */
export const BROADCAST_ROOMS_MAX = 10;
/** How much of the message a reply answers is quoted above it: the gist, not the whole. */
export const REPLY_EXCERPT_MAX = 140;

/** The longest comment on an issue. */
export const COMMENT_MAX_LENGTH = 10_000;

/** Channel names are short because they are read as `#name` in a sidebar. */
export const CHANNEL_NAME_MAX_LENGTH = 48;

/** A page of chat history. Enough to fill a tall screen in one round trip. */
export const MESSAGE_PAGE_SIZE = 50;

/** Bounds on a meeting length, in minutes: a quarter hour to a full day. */
export const MEETING_MIN_MINUTES = 15;
export const MEETING_MAX_MINUTES = 60 * 24;

/**
 * The longest agenda, in characters: a page or two of items. Plain text,
 * shown as written with its line breaks, never as markup, here and on the
 * public record.
 */
export const MEETING_AGENDA_MAX_LENGTH = 5000;

/** A text story's words (B2): a line or two, read at a glance. */
export const STORY_TEXT_MAX_LENGTH = 280;

/** Stories one person may have showing in a workspace at once (B2). */
export const MAX_LIVE_STORIES = 20;
/** Stories kept on a profile past their day, at most, per person and workspace. */
export const MAX_HIGHLIGHTS = 12;

/** The backgrounds a text story may have, by name; the web app colours them. */
export const STORY_TONES = ['dusk', 'sea', 'forest', 'ember', 'ink'] as const;

/**
 * Quick reactions to a story, kept by name (each screen draws its own
 * mark). One per person per story, seen only by the story's author.
 */
export const STORY_REACTIONS = ['love', 'fire', 'laugh', 'wow', 'clap', 'sad'] as const;
export type StoryReaction = (typeof STORY_REACTIONS)[number];

/** A reply to a story: a word to its author, as short as a story's own words. */
export const STORY_REPLY_MAX_LENGTH = 280;

/** A profile's title in a workspace (B2): "Design lead", "Backend". */
export const PROFILE_TITLE_MAX_LENGTH = 60;

/** A profile's "working on" line (B2): one line, read at a glance. */
export const WORKING_ON_MAX_LENGTH = 120;

/** A profile's bio: one line about the person, under their name. */
export const PROFILE_BIO_MAX_LENGTH = 160;

/** Someone's pronouns, as they write them: "she/her", "they/them". */
export const PROFILE_PRONOUNS_MAX_LENGTH = 30;

/** Where someone works, studies or is: a name, not a story. */
export const PROFILE_PLACE_MAX_LENGTH = 80;

/** A profile's website: one web address. */
export const PROFILE_WEBSITE_MAX_LENGTH = 200;

/** Links on a profile besides its website, as GitHub has social accounts. */
export const PROFILE_LINKS_MAX = 4;

/** A profile's intro, as a README is on GitHub: a few short paragraphs. */
export const PROFILE_INTRO_MAX_LENGTH = 4000;

/** A feed post's words (Phase 2c): longer than a story, shorter than a document. */
export const POST_MAX_LENGTH = 2000;

/** A comment on a feed post. */
export const POST_COMMENT_MAX_LENGTH = 1000;

/**
 * The reactions a post, a celebration or a space's reply can have: faces,
 * never totals (Phase 2c). Thanks and Insightful joined the first three.
 */
export const POST_REACTIONS = ['celebrate', 'helpful', 'support', 'thanks', 'insightful'] as const;

/** A poll on a post: two to four answers, each short enough for a button. */
export const POLL_OPTIONS_MIN = 2;
export const POLL_OPTIONS_MAX = 4;
export const POLL_OPTION_MAX_LENGTH = 80;
export type PostReaction = (typeof POST_REACTIONS)[number];

/**
 * Quick reactions on a chat message, kept by name: each screen shows its own
 * glyph, and a name is what the API, the database and tests agree on.
 */
export const MESSAGE_REACTIONS = ['ok', 'love', 'laugh', 'party', 'eyes', 'done'] as const;
export type MessageReaction = (typeof MESSAGE_REACTIONS)[number];

/** Each reaction with nobody on it yet. */
export const noReactions = (): Record<PostReaction, string[]> =>
  Object.fromEntries(POST_REACTIONS.map((name) => [name, []])) as unknown as Record<
    PostReaction,
    string[]
  >;

/**
 * Spaces (the feed's topics): groups within the workspace where a question
 * or an idea gets a thread, replies nest under replies, and the best answer
 * is marked. Limits keep a thread a conversation, not a document.
 */
export const SPACE_THREAD_KINDS = ['question', 'idea', 'discussion', 'tip'] as const;
export type SpaceThreadKind = (typeof SPACE_THREAD_KINDS)[number];
export const SPACE_NAME_MAX_LENGTH = 40;
export const SPACE_DESCRIPTION_MAX_LENGTH = 200;
export const SPACES_PER_WORKSPACE_MAX = 100;
export const THREAD_TITLE_MAX_LENGTH = 160;
/** Threads pinned to the top of one space, at most: a pin stands out only while there are few. */
export const SPACE_PINS_MAX = 3;

/** Issues one thread may link to: enough for the work it led to, few enough to read. */
export const SPACE_THREAD_ISSUES_MAX = 10;
export const THREAD_BODY_MAX_LENGTH = 5000;
export const SPACE_REPLY_MAX_LENGTH = 3000;
/** How deep replies nest before a reply answers its parent's level instead. */
export const SPACE_REPLY_DEPTH_MAX = 6;

/**
 * How many levels documents nest, pages inside pages: a top-level document
 * is level one. Deep enough for a handbook's chapters and their sections,
 * shallow enough that the trail above the title still fits on a line.
 */
export const DOCUMENT_DEPTH_MAX = 5;
/** Replies a thread holds, all read with it at once. */
export const SPACE_REPLIES_SHOWN_MAX = 500;

/** A weekly check-in answer (Phase 2c): what you are working on, in a few lines. */
export const CHECK_IN_MAX_LENGTH = 500;

/** The most cards a column's work-in-progress limit can name. */
export const WIP_LIMIT_MAX = 99;

/**
 * Pins a room may hold at once: enough for the links and decisions people
 * come back to, few enough that the list stays worth reading.
 */
export const PINS_PER_CHANNEL = 50;

/** Messages one person may have waiting to send at once, across a workspace's rooms. */
export const SCHEDULED_PER_USER = 25;

/** The furthest ahead a message may be scheduled. */
export const SCHEDULE_MAX_DAYS = 60;

/** The most chat messages one person keeps saved in a workspace. */
export const SAVED_MESSAGES_MAX = 200;

/** Saved replies one person keeps: a short list to pick from, not a library. */
export const SAVED_REPLIES_MAX = 50;
/** A saved reply's name, as the picker lists it. */
export const SAVED_REPLY_TITLE_MAX = 60;
/** A saved reply's words: as long as a comment may be. */
export const SAVED_REPLY_BODY_MAX = 4000;

/**
 * People one piece of writing (a comment, post, message, thread or reply)
 * can name and tell: the first ones written. Names after these still show,
 * but nobody hears of them, so one message cannot page the whole workspace.
 */
export const MENTIONS_MAX = 20;
