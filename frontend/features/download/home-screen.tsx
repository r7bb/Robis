import Image from 'next/image';

/** Blank places on the drawn Home Screen, and the one Robis takes. */
const PLACES = 16;
const ROBIS_AT = 5;
const DOCK = 4;

/**
 * A phone drawn in lines with Robis on its Home Screen: where the app ends
 * up once installed. The other places are blank on purpose; they stand for
 * whatever else is on the reader's phone, not for any real app. Decoration,
 * so it is hidden from screen readers.
 */
export function HomeScreen() {
  return (
    <div
      aria-hidden="true"
      className="relative aspect-[9/18.5] w-[17rem] rounded-[3rem] border-[10px] border-content bg-raised shadow-[0_40px_80px_-40px_rgb(20_20_20/0.55)]"
    >
      <div className="absolute left-1/2 top-2.5 h-5 w-20 -translate-x-1/2 rounded-full bg-content" />
      <div className="grid grid-cols-4 gap-x-3.5 gap-y-5 px-5 pt-14">
        {Array.from({ length: PLACES }, (_, place) =>
          place === ROBIS_AT ? (
            <div key="robis" className="flex flex-col items-center gap-1.5">
              <Image
                src="/icons/icon-192.png"
                alt=""
                width={48}
                height={48}
                className="aspect-square w-full rounded-[0.85rem] shadow-[0_6px_16px_-6px_rgb(20_20_20/0.5)]"
              />
              <span className="text-[0.625rem] font-medium leading-none text-content">Robis</span>
            </div>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: the places are blank and never move
            <div key={place} className="flex flex-col items-center gap-1.5">
              <span className="aspect-square w-full rounded-[0.85rem] bg-content/[0.07]" />
              <span className="h-[10px] w-8 rounded-full bg-content/[0.05]" />
            </div>
          ),
        )}
      </div>
      <div className="absolute inset-x-4 bottom-4 grid grid-cols-4 gap-3.5 rounded-[1.6rem] bg-content/[0.05] p-3">
        {Array.from({ length: DOCK }, (_, place) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: as above
          <span key={place} className="aspect-square rounded-[0.85rem] bg-content/[0.07]" />
        ))}
      </div>
    </div>
  );
}
