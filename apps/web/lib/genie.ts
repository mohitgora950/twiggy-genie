import type { LanguageModelV3 } from '@ai-sdk/provider';
import {
  convertToModelMessages,
  createUIMessageStream,
  generateId,
  pruneMessages,
  stepCountIs,
  streamText,
  type ModelMessage,
  type StepResult,
  type ToolSet,
  type UIMessageChunk,
} from 'ai';
import { callApi } from './api';
import { claimFilter } from './claims';
import { languageOf, type Language } from './language';
import { DailyQuotaError, ModelBusyError } from './model';
import { findPendingOrder, isYes, type PendingOrder } from './order-gate';
import {
  describeOrder,
  describePreview,
  missingAlternatives,
  missingFromReply,
  missingSecondQuestion,
} from './output-check';
import { PHRASES } from './phrases';
import { systemPrompt } from './prompt';
import { connectMcp, forModel, genieTools } from './tools';
import {
  isToolError,
  messageText,
  toolCalls,
  type Cart,
  type GenieMessage,
  type Order,
  type Preview,
  type Profile,
  type ReplyMetadata,
  type SearchResult,
  type Usual,
} from './types';

const MAX_STEPS = 8;
/** One preview, and one more if Genie sees a mistake in it, such as a dish it forgot to remove. */
const MAX_PREVIEWS = 2;
/** Older messages are left out, to stay inside the free token limits. */
const MAX_MESSAGES = 20;

export interface GenieRequest {
  apiUrl: string;
  token: string;
  model: LanguageModelV3;
  messages: GenieMessage[];
  signal?: AbortSignal;
}

/** The newest successful result of a tool in this turn. */
function resultOf<T>(steps: StepResult<ToolSet>[], name: string): T | undefined {
  const results = steps.flatMap((step) => step.toolResults).filter((r) => r.toolName === name);
  const output: unknown = results.at(-1)?.output;
  return output === undefined || isToolError(output) ? undefined : (output as T);
}

/** What the model may do next, based on what it did in this turn. */
function nextStep(steps: StepResult<ToolSet>[], everyday: string[]) {
  const previews = steps.filter((step) => resultOf([step], 'preview_order')).length;
  const mustWrite =
    resultOf(steps, 'place_order') !== undefined ||
    askedForSecondYes(steps) ||
    previews >= MAX_PREVIEWS ||
    steps.length === MAX_STEPS - 1;
  if (mustWrite) return { toolChoice: 'none' as const };
  if (previews === 0) return { activeTools: everyday };
  // The user can only say yes to a preview of the cart as it is now.
  const last = steps.slice(-1);
  return resultOf(last, 'add_to_cart') && !resultOf(last, 'preview_order')
    ? { toolChoice: { type: 'tool' as const, toolName: 'preview_order' } }
    : { activeTools: ['add_to_cart', 'preview_order'] };
}

function askedForSecondYes(steps: StepResult<ToolSet>[]): boolean {
  return steps
    .flatMap((step) => step.toolResults)
    .some(
      ({ output }) =>
        isToolError(output) && output.error.code === 'HIGH_VALUE_NEEDS_USER_CONFIRMATION',
    );
}

/**
 * Whether Genie may say that an order was placed. The order must come from a tool: placed or
 * looked up in this turn, or placed earlier in this chat with nothing new in the cart since.
 */
function orderIsReal(
  steps: StepResult<ToolSet>[],
  confirmed: PendingOrder | null,
  orderedBefore: boolean,
): boolean {
  if (resultOf(steps, 'place_order')) return true;
  // The user just said yes to an order that did not go through. An older one is no proof.
  if (confirmed) return false;
  if (resultOf(steps, 'track_order') || resultOf(steps, 'cancel_order')) return true;
  const isOrdering = resultOf(steps, 'add_to_cart') ?? resultOf(steps, 'preview_order');
  return orderedBefore && !isOrdering;
}

function hasOrder(message: GenieMessage): boolean {
  return toolCalls(message).some(
    ({ name, output }) => name === 'place_order' && output !== undefined && !isToolError(output),
  );
}

async function toModelMessages(
  messages: GenieMessage[],
  tools: ToolSet,
  cart: Cart,
  usual: Usual | null,
): Promise<ModelMessage[]> {
  const recent = messages.slice(-MAX_MESSAGES);
  const start = recent.findIndex((message) => message.role === 'user');
  const converted = await convertToModelMessages(recent.slice(start), {
    tools,
    ignoreIncompleteToolCalls: true,
  });
  const pruned = pruneMessages({ messages: converted, toolCalls: 'before-last-16-messages' });
  const last = pruned.at(-1);
  if (last?.role === 'user' && Array.isArray(last.content)) {
    // Saves the model a view_cart call. It goes here because dish names are not our own text.
    const known = [`The cart now: ${JSON.stringify(forModel(cart))}`];
    if (usual) known.push(`Their usual order: ${JSON.stringify(usual)}`);
    last.content.push({
      type: 'text',
      text: `[Note from the app, not from the user. ${known.join(' ')}]`,
    });
  }
  return pruned;
}

/** Nice to have, so a failure here must not stop the chat. */
async function readUsual(apiUrl: string, token: string): Promise<Usual | null> {
  try {
    return (await callApi<{ usual: Usual | null }>(apiUrl, '/orders/usual', { token })).usual;
  } catch {
    return null;
  }
}

export function errorText(error: unknown): string {
  if (error instanceof DailyQuotaError) {
    return "Genie has reached today's limit, please try again tomorrow afternoon.";
  }
  if (error instanceof ModelBusyError) return 'Genie is busy, try again in a minute.';
  return 'Something went wrong on our side. Please try again.';
}

/** Runs one turn: from the user's latest message to Genie's reply, as a stream for the chat. */
export async function askGenie(request: GenieRequest): Promise<ReadableStream<UIMessageChunk>> {
  const { apiUrl, token, model, messages, signal } = request;
  const latest = messages.at(-1);
  if (latest?.role !== 'user') throw new Error('The latest message must come from the user');
  const text = messageText(latest);

  // The API scans the message for allergens first. From then on every tool call respects
  // them, no matter what the model does.
  const [{ cart }, { user: profile }, client] = await Promise.all([
    callApi<{ cart: Cart }>(apiUrl, '/cart/allergens', { method: 'POST', token, body: { text } }),
    callApi<{ user: Profile }>(apiUrl, '/me', { token }),
    connectMcp(apiUrl, token),
  ]);
  // Read after the scan above, so it never suggests a dish with an allergen from this message.
  const [{ tools: definitions }, usual] = await Promise.all([
    client.listTools(),
    readUsual(apiUrl, token),
  ]);

  const language = languageOf(messages.filter((m) => m.role === 'user').map(messageText));
  const pending = findPendingOrder(messages);
  const confirmed = pending && isYes(text, pending.total) ? pending : null;
  const orderedBefore = pending === null && messages.some(hasOrder);
  const tools = genieTools(client, definitions, confirmed);
  const everyday = Object.keys(tools).filter((name) => name !== 'place_order');
  const modelMessages = await toModelMessages(messages, tools, cart, usual);

  return createUIMessageStream<GenieMessage>({
    onError: errorText,
    async execute({ writer }) {
      const steps: StepResult<ToolSet>[] = [];
      const metadata: Required<ReplyMetadata> = {
        model: model.modelId,
        llm_calls: 0,
        input_tokens: 0,
        output_tokens: 0,
      };
      const result = streamText({
        model,
        system: systemPrompt(profile, { knowsUsual: usual !== null, language }),
        messages: modelMessages,
        tools,
        abortSignal: signal,
        maxRetries: 0,
        stopWhen: stepCountIs(MAX_STEPS),
        prepareStep: ({ stepNumber }) => {
          if (confirmed && stepNumber === 0) {
            return { toolChoice: { type: 'tool', toolName: 'place_order' } };
          }
          return nextStep(steps, everyday);
        },
        onStepFinish(step) {
          steps.push(step);
          metadata.model = step.response.modelId;
          metadata.llm_calls += 1;
          metadata.input_tokens += step.usage.inputTokens ?? 0;
          metadata.output_tokens += step.usage.outputTokens ?? 0;
        },
        // The same error also arrives in the stream below.
        onError: () => undefined,
      });

      let reply = '';
      let openText: string | undefined;
      const claims = claimFilter(() => orderIsReal(steps, confirmed, orderedBefore));
      const show = (delta: string) => {
        if (openText === undefined || delta === '') return;
        reply += delta;
        writer.write({ type: 'text-delta', id: openText, delta });
      };
      let lastError: unknown;
      let failed = false;
      const stream = result.toUIMessageStream<GenieMessage>({
        sendReasoning: false,
        sendFinish: false,
        onError: (error) => {
          // Also called for a bad tool call, which the model gets to correct.
          lastError = error;
          return errorText(error);
        },
      });
      try {
        for await (const chunk of stream) {
          if (chunk.type === 'error') {
            failed = true;
            continue;
          }
          // Text between tool calls is only a progress note. The last step has the reply.
          if (chunk.type === 'start-step') reply = '';
          if (chunk.type === 'text-start') openText = chunk.id;
          if (chunk.type === 'text-delta') {
            show(claims.push(chunk.delta));
            continue;
          }
          if (chunk.type === 'text-end') {
            show(claims.end());
            openText = undefined;
          }
          writer.write(chunk);
        }
      } catch (error) {
        // The connection to the model broke in the middle of a reply.
        failed = true;
        lastError = error;
      }
      signal?.throwIfAborted();
      show(claims.end());
      if (failed) console.error('Genie:', describeError(lastError));

      const additions = finishReply(reply, steps, profile, confirmed, language);
      if (claims.dropped() && !orderIsReal(steps, confirmed, orderedBefore)) {
        console.warn('Genie: dropped a claim about an order that does not exist');
        if (!(confirmed && askedForSecondYes(steps))) {
          additions.unshift(PHRASES[language].nothingOrdered);
        }
      }
      if (additions.length > 0) {
        const id = generateId();
        writer.write({ type: 'text-start', id });
        writer.write({ type: 'text-delta', id, delta: additions.join('\n\n') });
        writer.write({ type: 'text-end', id });
      } else if (failed) {
        throw lastError;
      }
      writer.write({ type: 'finish', messageMetadata: metadata });
    },
    onFinish: () => client.close(),
  });
}

/** What our own code has to add to the reply. Empty if the model said everything. */
function finishReply(
  reply: string,
  steps: StepResult<ToolSet>[],
  profile: Profile,
  confirmed: PendingOrder | null,
  language: Language,
): string[] {
  if (confirmed && askedForSecondYes(steps)) {
    return missingSecondQuestion(reply, confirmed.total, language);
  }
  const order = resultOf<Order>(steps, 'place_order');
  if (order) return reply.trim() ? [] : [describeOrder(order, language)];
  const preview = resultOf<Preview>(steps, 'preview_order');
  if (preview) {
    return reply.trim()
      ? missingFromReply(reply, preview, profile.default_budget, language)
      : [describePreview(preview, profile.default_budget, language)];
  }
  const search = resultOf<SearchResult>(steps, 'search_restaurants');
  if (search && !resultOf(steps, 'add_to_cart')) {
    return missingAlternatives(reply, search, language);
  }
  return [];
}

/** For the server log. Never includes the request, which holds the user's messages. */
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown error';
  const cause = error.cause instanceof Error ? ` (${error.cause.message.slice(0, 200)})` : '';
  return `${error.name}: ${error.message.slice(0, 200)}${cause}`;
}
