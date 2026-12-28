// What the list shows with no pages in it.
import { useLayoutEffect, useRef } from 'react';
import { EmptyStateArt } from '../../shared/react/empty-state-art';
import { followEmptyStateArtIn } from '../../shared/ui/empty-state-art-theme';
import type { ReadLaterEmptyModel } from '../model';

export function EmptyList({ art, title, text, motion }: ReadLaterEmptyModel & {
  // Whether the illustration moves as it comes in.
  motion: boolean;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => followEmptyStateArtIn(listRef.current), [art]);
  return (
    <div className="x-lumno-read-later__empty" data-motion={motion ? 'true' : 'false'} ref={listRef}>
      <EmptyStateArt name={art} size={120} />
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  );
}
