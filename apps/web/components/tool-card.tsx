import { labelFor, type CallState } from '@/lib/tool-labels';
import { isToolError, type ToolCall } from '@/lib/types';

const MAX_JSON = 3000;

function Json({ title, value }: { title: string; value: unknown }) {
  const text = JSON.stringify(value, null, 2) ?? '';
  return (
    <div>
      <p className="font-semibold">{title}</p>
      <pre className="mt-1 max-h-56 overflow-auto rounded-lg bg-page p-2.5 text-xs whitespace-pre-wrap">
        {text.length > MAX_JSON ? `${text.slice(0, MAX_JSON)}\n…` : text}
      </pre>
    </div>
  );
}

/** One tool call: a readable line that opens to show exactly what was sent and returned. */
export function ToolCard({ call, ...props }: { call: ToolCall; state: CallState }) {
  const state = isToolError(call.output) ? 'failed' : props.state;
  const { title, detail, result } = labelFor(call, state);
  const refused = state === 'failed';
  const mark = state === 'running' ? '…' : refused ? '!' : '✓';
  const markStyle = refused ? 'bg-marigold-soft text-marigold' : 'bg-leaf-soft text-leaf-dark';
  return (
    <details className="group text-sm">
      <summary className="flex items-start gap-2.5 rounded-lg py-1 text-quiet hover:text-ink">
        <span
          aria-hidden="true"
          className={`mt-px grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold ${markStyle}`}
        >
          {mark}
        </span>
        <span className="min-w-0">
          <span className="font-semibold text-ink">{title}</span>
          {detail && <span> · {detail}</span>}
          {result && <span className="block break-words">{result}</span>}
        </span>
      </summary>
      <div className="mt-1 mb-2 ml-7.5 space-y-2">
        <Json title={`Sent to ${call.name}`} value={call.input} />
        {call.output !== undefined && <Json title="Returned" value={call.output} />}
      </div>
    </details>
  );
}
