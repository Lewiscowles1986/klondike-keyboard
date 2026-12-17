export type Listener<T> = (event: T) => void;

export type Emitter<T> = {
  emit: Listener<T>;
  subscribe: (listener: Listener<T>) => () => void;
};

/** A subscribe/emit pair, kept free of React so the game can hold it across renders. */
export function createEmitter<T>(): Emitter<T> {
  const listeners = new Set<Listener<T>>();

  return {
    emit(event) {
      // Iterate a copy: a listener may subscribe or unsubscribe while handling.
      for (const listener of [...listeners]) {
        listener(event);
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
