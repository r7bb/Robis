# Email a board: the Cloudflare Email Worker

This Worker lets people email a Robis board. A new email becomes an issue on the board (waiting in
triage when the board has triage on), and a reply to one becomes a comment on that issue. It runs on
Cloudflare's free plan: Email Routing and Workers cost nothing at this size, and Robis uses no paid
mail provider.

`worker.js` is plain JavaScript with no packages. It reads each raw email with a small MIME reader
of its own, posts it to the board's hook in Robis as JSON, and signs it with HMAC-SHA256 so Robis
knows it came from your Worker.

## Steps for you to do

These steps are yours to do once per board, in your own Cloudflare account. Robis cannot do them
for you.

You need a domain whose DNS is on Cloudflare (the free plan is enough).

1. **Enter your domain in Robis.** Open the board, choose **More**, then **Email this board**. Under
   "Your domain", enter the domain (for example `example.com`) and save. This is for every board in
   the workspace.
2. **Turn the board's address on.** In the same panel, switch on "Take email on this board". Robis
   shows:
   - the board's address, such as `support-k3j9x2m4qa@example.com`;
   - where your Worker sends the mail (the hook address, which is your `ROBIS_URL`);
   - the signing secret (your `SIGNING_SECRET`). **It is shown once.** Copy it now. If you lose it,
     choose **New address** to get a new address, hook and secret.
3. **Turn on Email Routing.** In the Cloudflare dashboard, open your domain, then **Email**, then
   **Email Routing**, and turn it on. Cloudflare adds the DNS records it needs; accept them.
4. **Create the Worker.** In **Email Routing**, open **Email Workers** and choose **Create**. Start
   from the blank template, replace its code with the whole of `worker.js`, and deploy it. Give it a
   name such as `robis-support`.
5. **Add the two secrets.** In the Worker's **Settings**, under **Variables and Secrets**, add:
   - `ROBIS_URL`, of type Secret: the hook address from step 2, in full
     (`https://your-robis-site/api/hooks/email/...`);
   - `SIGNING_SECRET`, of type Secret: the signing secret from step 2.
6. **Route the address to the Worker.** In **Email Routing**, open **Routing rules**, choose
   **Create address**, enter the part before the @ that Robis showed (such as
   `support-k3j9x2m4qa`), set the action to **Send to a Worker**, and pick the Worker from step 4.
   Save.
7. **Try it.** Send an email to the address. It shows on the board (or in its triage) within a few
   seconds. Reply to that email and the reply shows as a comment.

Each board has its own address, hook and secret, so each board needs its own Worker (repeat steps 4
to 6 with another name). If you use Wrangler instead of the dashboard, `wrangler secret put
ROBIS_URL` and `wrangler secret put SIGNING_SECRET` set the same secrets.

## What Robis does with an email

- **New email:** an issue on the board, in triage when triage is on. The subject is its title
  (without "Re:" or "Fwd:"), the words are its description, and the sender's address is written
  under them so your team can reply.
- **Reply:** a comment on the issue, when the email answers one the board took before (its
  In-Reply-To or References name it), or its subject has the issue's key in square brackets, such
  as `[SUP-12]`. A key only reaches issues on this board that came in by email, so the address
  cannot be used to comment on the board's other issues.
- **HTML** is turned into plain text and never shown as HTML. **Quoted earlier emails** below a
  reply ("On ... wrote:", "Original Message", Outlook's From/Sent block) are cut off.
- **Files** are kept when they are kinds Robis keeps for any upload (pictures, PDFs, text files and
  voice notes, up to 8 MB each, ten an email), checked the same way. Anything else is left off, and
  the issue or comment says which files were and why.
- **Left out:** auto-replies and bounces (an Auto-Submitted header, vacation-reply headers, a
  Precedence of bulk or junk, or mail from the mailer daemon or postmaster), and the same email sent
  twice (by its Message-ID).
- **Limits:** a board takes up to 120 emails an hour, and one sender up to 20 an hour per board.
  An email over 10 MB is turned away; the Worker leaves the largest files off first to fit.

When Robis turns an email away (the address is off, too much mail, or Robis cannot be reached), the
Worker rejects it, so the sender's mail server tells them it was not delivered.

## Personal data

The sender's address and what they wrote are personal data. Robis handles them like request form
submissions: they are kept in the issue or comment and nowhere else, as any issue or comment is,
and go with it when it is deleted. To spot repeats and replies, Robis keeps a one-way fingerprint
of each email's Message-ID, never the ID itself, and counts how often a sender writes for an hour
under a fingerprint of their address. Nothing is logged with the email's contents. The Worker runs
in your Cloudflare account, under Cloudflare's terms.

## Not built: reading a mailbox over IMAP

Robis does not poll a mailbox over IMAP or POP. That would need a mail account's password kept in
Robis and a long-running poller, and it is not built. Cloudflare Email Routing, above, is the only
way in.
