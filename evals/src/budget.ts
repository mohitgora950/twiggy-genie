import type { LanguageModelV3 } from '@ai-sdk/provider';

/** One intent rarely needs more. The next one starts only if this many requests are left. */
export const REQUESTS_PER_INTENT = 15;

export class OverBudgetError extends Error {
  constructor(max: number) {
    super(`The limit of ${max} model requests is reached`);
  }
}

/** Counts the requests to the model in this sitting, and refuses one more than allowed. */
export function createBudget(max = Infinity) {
  let used = 0;
  let refused = false;
  return {
    max,
    used: () => used,
    left: () => max - used,
    /** True once a request was refused. The intent it belonged to does not count. */
    refused: () => refused,
    spend(): void {
      if (used >= max) {
        refused = true;
        throw new OverBudgetError(max);
      }
      used++;
    },
  };
}

export type Budget = ReturnType<typeof createBudget>;

/** Every call to the model, retries included, counts as one request. */
export function counted(model: LanguageModelV3, budget: Budget): LanguageModelV3 {
  return {
    ...model,
    specificationVersion: 'v3',
    provider: model.provider,
    modelId: model.modelId,
    supportedUrls: model.supportedUrls,
    doGenerate(options) {
      budget.spend();
      return model.doGenerate(options);
    },
    doStream(options) {
      budget.spend();
      return model.doStream(options);
    },
  };
}
