import { createContext } from "svelte";

// Each layout instance owns its queue. Components register during setup and
// report the work they already perform, without fetching a second copy.
export function createPreload() {
  const tasks: { weight: number; fraction: number }[] = [];
  let update: (() => void) | undefined;
  let revealed = false;

  return {
    get revealed() {
      return revealed;
    },
    reveal() {
      revealed = true;
      tasks.length = 0;
      // Settle an outstanding wait when startup falls back or is cancelled.
      update?.();
    },
    register(weight = 1) {
      if (revealed) return () => {};
      const task = { weight, fraction: 0 };
      tasks.push(task);
      return (fraction = 1) => {
        if (revealed || !Number.isFinite(fraction) || fraction <= task.fraction) return;
        task.fraction = Math.min(1, fraction);
        update?.();
      };
    },
    wait(report: (fraction: number) => void) {
      return new Promise<void>((resolve) => {
        update = () => {
          let total = 0;
          let complete = 0;
          for (const { weight, fraction } of tasks) {
            total += weight;
            complete += weight * fraction;
          }
          if (!revealed) report(total ? complete / total : 1);
          if (complete === total) {
            update = undefined;
            resolve();
          }
        };
        update();
      });
    },
  };
}

export const [getPreload, setPreload] = createContext<ReturnType<typeof createPreload>>();
