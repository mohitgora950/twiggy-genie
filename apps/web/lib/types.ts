import type { UIMessage } from 'ai';

/** The fields of the API's answers that Genie and the web app read. */
export interface Profile {
  id: string;
  name: string;
  email: string;
  diet: 'veg' | 'eggetarian' | 'jain' | 'nonveg';
  allergens: string[];
  untracked_allergens: string[];
  default_budget: number | null;
  city: string;
  address_text: string;
}

interface Price {
  food_total: number;
  delivery_fee: number;
  tax: number;
  total: number;
}

export interface Item {
  dish_id: string;
  name: string;
  price: number;
  quantity: number;
}

interface Place {
  id: string;
  name: string;
  open_hours: string;
  may_be_closed_now: boolean;
}

export interface Cart extends Price {
  restaurant: Place | null;
  items: (Item & { line_total: number; blocked_reasons: string[] })[];
  budget_exceeded: boolean;
  eta_minutes: number | null;
  allergens_checked: string[];
  warnings: string[];
}

export interface Preview extends Price {
  confirmation_id: string;
  restaurant: Place | null;
  items: Item[];
  address: { text: string };
  eta_minutes: number | null;
  budget_exceeded: boolean;
  requires_extra_confirmation: boolean;
  warnings: string[];
}

export interface Order extends Price {
  id: string;
  status: string;
  restaurant: { id: string; name: string };
  items: Item[];
  address: { text: string };
  eta_minutes: number;
  placed_at: string;
  /** When it arrives in this demo, which delivers faster than real life. */
  simulated_arrival_at: string;
  history: { status: string; at: string }[];
}

/** The meal this user orders most often. It is safe and can be ordered now. */
export interface Usual {
  restaurant: { id: string; name: string };
  items: Item[];
  times_ordered: number;
  was_last_order: boolean;
}

export interface SearchResult {
  total_matches: number;
  note: string | null;
  /** Safe dishes to offer when nothing matched. */
  alternatives: { dishes: { name: string; price: number; restaurant_name: string }[] } | null;
}

export interface ToolError {
  error: { code: string; message: string };
}

export function isToolError(output: unknown): output is ToolError {
  return typeof output === 'object' && output !== null && 'error' in output;
}

/** Sent with every finished reply, for the evals and the tool trace. */
export interface ReplyMetadata {
  model?: string;
  llm_calls?: number;
  input_tokens?: number;
  output_tokens?: number;
}

type AnyTool = { input: Record<string, unknown> | undefined; output: unknown };
export type GenieMessage = UIMessage<ReplyMetadata, never, Record<string, AnyTool>>;

export interface ToolCall {
  name: string;
  input: Record<string, unknown>;
  /** Undefined while the tool is still running, or if the call never reached it. */
  output: unknown;
}

/** The tool calls in one message, in order. */
export function toolCalls(message: Pick<GenieMessage, 'parts'>): ToolCall[] {
  return message.parts.flatMap((part) => {
    if (!('toolCallId' in part)) return [];
    // The AI SDK marks a call it could not run as "dynamic", such as one to an unknown tool.
    const name = part.type === 'dynamic-tool' ? part.toolName : part.type.slice('tool-'.length);
    const output = part.state === 'output-available' ? part.output : undefined;
    return [{ name, input: (part.input ?? {}) as Record<string, unknown>, output }];
  });
}

export function messageText(message: Pick<GenieMessage, 'parts'>): string {
  return message.parts
    .flatMap((part) => (part.type === 'text' ? [part.text] : []))
    .join('\n')
    .trim();
}
