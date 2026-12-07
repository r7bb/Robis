import { z } from 'zod';
import { SAVED_REPLIES_MAX, SAVED_REPLY_BODY_MAX, SAVED_REPLY_TITLE_MAX } from '../limits.ts';
import { uuid } from '../schemas.ts';
import { contract } from './contract.ts';

const reply = z.object({ id: uuid, title: z.string(), body: z.string() });

const fields = z.object({
  title: z.string().trim().min(1).max(SAVED_REPLY_TITLE_MAX),
  body: z.string().trim().min(1).max(SAVED_REPLY_BODY_MAX),
});

const replyParams = z.object({ replyId: z.string() });

/** Your saved replies: words to drop into a comment or a message; yours alone. */
export const savedReplyContracts = {
  'savedReplies.list': contract({
    method: 'GET',
    path: '/me/saved-replies',
    summary: 'Your saved replies, by name.',
    response: z.object({ replies: z.array(reply) }),
  }),
  'savedReplies.create': contract({
    method: 'POST',
    path: '/me/saved-replies',
    summary: `Keep words to use again, under a name. At most ${SAVED_REPLIES_MAX}.`,
    body: fields,
    response: z.object({ reply }),
  }),
  'savedReplies.update': contract({
    method: 'PATCH',
    path: '/me/saved-replies/:replyId',
    summary: 'Change a saved reply’s name or words.',
    params: replyParams,
    body: fields.partial(),
    response: z.object({ reply }),
  }),
  'savedReplies.delete': contract({
    method: 'DELETE',
    path: '/me/saved-replies/:replyId',
    summary: 'Forget a saved reply.',
    params: replyParams,
    status: 204,
    response: null,
  }),
} as const;
