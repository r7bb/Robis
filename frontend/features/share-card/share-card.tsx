import { ImageResponse } from 'next/og';
import { BRAND } from '../../components/brand/logo.tsx';
import { siteOrigin } from '../../lib/site-origin.ts';
import { cardText, DETAIL_MAX, TITLE_MAX } from './card-text.ts';
import { cardFonts } from './fonts.ts';

/**
 * How long others may keep a card. Not the year the renderer would set on
 * its own: What's new changes with each release, and a shared release's
 * card must go when its page does.
 */
const KEEP = { site: 'public, max-age=3600', private: 'no-store' } as const;

/** The size every site that shows link pictures expects. */
export const CARD_SIZE = { width: 1200, height: 630 };

// The default theme's colours (globals.css), written out: the card is drawn
// on the server, away from the stylesheet.
const SURFACE = '#22162b';
const RAISED = '#2e1f3a';
const LINE = '#48345a';
const CONTENT = '#f2ecf6';
const MUTED = '#c0b4cc';
const ACCENT_SOFT = '#f591a5';

const NOTES = [
  { label: 'Plan', fill: '#fde68a', top: 40, left: 40 },
  { label: 'Build', fill: '#bae6fd', top: 200, left: 150 },
  { label: 'Ship', fill: '#a7f3d0', top: 360, left: 40 },
];

/** The Robis mark (components/brand/logo.tsx): an r reaching for a spark. */
function Mark() {
  return (
    <svg aria-hidden="true" width="40" height="40" viewBox="0 0 32 32" fill="none">
      <path d="M9 23.5V9.5" stroke={BRAND.grape} strokeWidth="4.6" strokeLinecap="round" />
      <path
        d="M9 17.5A8 8 0 0 1 17 9.5"
        stroke={BRAND.rose}
        strokeWidth="4.6"
        strokeLinecap="round"
      />
      <circle cx="22.5" cy="9.5" r="2.9" fill={BRAND.saffron} />
    </svg>
  );
}

/** A few notes joined up: the board the product is about, at a glance. */
function Motif() {
  return (
    <div style={{ display: 'flex', position: 'relative', width: 320, height: 500 }}>
      <div
        style={{
          position: 'absolute',
          left: 110,
          top: 90,
          width: 4,
          height: 330,
          background: LINE,
          borderRadius: 2,
        }}
      />
      {NOTES.map((note) => (
        <div
          key={note.label}
          style={{
            position: 'absolute',
            top: note.top,
            left: note.left,
            width: 150,
            height: 104,
            display: 'flex',
            alignItems: 'flex-end',
            padding: 16,
            background: note.fill,
            color: '#18181b',
            borderRadius: 12,
            fontSize: 26,
            fontWeight: 600,
            boxShadow: '0 18px 40px -16px rgba(0,0,0,0.6)',
          }}
        >
          {note.label}
        </div>
      ))}
    </div>
  );
}

/**
 * The picture shown for a Robis link elsewhere: a line saying what it is,
 * a headline, a line under it, and the site's address, on the dark theme
 * with the board motif. Text is cut to fit, never shrunk to unreadable.
 */
export async function shareCard({
  eyebrow,
  title,
  detail,
  keep = 'site',
}: {
  eyebrow: string;
  title: string;
  detail?: string;
  /** `private` for anything behind a link that can be taken down. */
  keep?: keyof typeof KEEP;
}): Promise<ImageResponse> {
  const host = siteOrigin().host;
  const fonts = await cardFonts();
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '64px 72px',
        background: SURFACE,
        backgroundImage: `radial-gradient(circle at 85% 15%, rgba(229,79,109,0.28), transparent 50%), radial-gradient(circle at 100% 100%, rgba(114,78,145,0.45), transparent 60%)`,
        color: CONTENT,
        fontFamily: fonts.length > 0 ? 'Geist' : 'sans-serif',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          height: '100%',
          width: 700,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Mark />
          <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: -0.8 }}>Robis</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div style={{ fontSize: 26, color: ACCENT_SOFT, fontWeight: 600 }}>{eyebrow}</div>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.05, letterSpacing: -1.5 }}>
            {cardText(title, TITLE_MAX)}
          </div>
          {detail ? (
            <div style={{ fontSize: 28, color: MUTED, lineHeight: 1.35 }}>
              {cardText(detail, DETAIL_MAX)}
            </div>
          ) : null}
        </div>
        <div
          style={{
            display: 'flex',
            alignSelf: 'flex-start',
            padding: '8px 18px',
            borderRadius: 999,
            border: `1px solid ${LINE}`,
            background: RAISED,
            fontSize: 22,
            color: MUTED,
          }}
        >
          {host}
        </div>
      </div>
      <Motif />
    </div>,
    { ...CARD_SIZE, fonts, headers: { 'cache-control': KEEP[keep] } },
  );
}
