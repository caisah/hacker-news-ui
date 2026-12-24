export type GatedApply<T> = {
  apply: (value: T) => void;
  markReady: (value: T) => void;
};

export function createGatedApply<T>(apply: (value: T) => void): GatedApply<T> {
  let ready = false;
  return {
    apply(value) {
      if (ready) {
        apply(value);
      }
    },
    markReady(value) {
      ready = true;
      apply(value);
    },
  };
}
