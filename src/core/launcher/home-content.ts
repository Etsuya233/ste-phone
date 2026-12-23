/** Apps publish small read-only previews. The desktop owns layout, motion and subscription lifetime. */
export interface HomeItem {
  readonly title?: string;
  readonly text?: string;
  readonly image?: string;
  readonly avatar?: string;
}
export type HomeContent = (publish: (items: readonly HomeItem[]) => void) => () => void;

export function homeContent<T>(
  source: { subscribe(change: () => void): () => void; getSnapshot(): T },
  read: (snapshot: T) => readonly HomeItem[],
): HomeContent {
  return (publish) => {
    const update = () => publish(read(source.getSnapshot()));
    update();
    return source.subscribe(update);
  };
}
