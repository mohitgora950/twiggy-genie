import { Component, memo, type ReactNode } from 'react';
import Markdown from 'react-markdown';
import { isToolError, toolCalls, type GenieMessage, type Order, type Preview } from '@/lib/types';
import { OrderCard, PreviewCard } from './order-cards';
import type { CallState } from '@/lib/tool-labels';
import { ToolCard } from './tool-card';

/** No links or images: a reply must not be able to load or open anything from outside. */
const ALLOWED = ['p', 'strong', 'em', 'ul', 'ol', 'li', 'br'];

const STATES: Record<string, CallState> = {
  'output-available': 'done',
  'output-error': 'failed',
  'output-denied': 'failed',
};

interface PartProps {
  part: GenieMessage['parts'][number];
  active: boolean;
  /** False for a preview that Genie corrected in the same reply. */
  current: boolean;
}

function Part({ part, active, current }: PartProps) {
  if (part.type === 'text') {
    return (
      <div className="space-y-2 leading-relaxed [&_li]:ml-5 [&_ol]:list-decimal [&_ul]:list-disc">
        <Markdown allowedElements={ALLOWED} unwrapDisallowed>
          {part.text}
        </Markdown>
      </div>
    );
  }
  const [call] = toolCalls({ parts: [part] });
  if (!call || !('state' in part)) return null;
  // A call that never finished, because the user pressed Stop, is not running any more.
  const state = STATES[part.state ?? ''] ?? (active ? 'running' : 'failed');
  const succeeded = call.output !== undefined && !isToolError(call.output);
  return (
    <>
      <ToolCard call={call} state={state} />
      {succeeded && current && call.name === 'preview_order' && (
        <PreviewCard preview={call.output as Preview} />
      )}
      {succeeded && call.name === 'place_order' && <OrderCard order={call.output as Order} />}
    </>
  );
}

/** One card that cannot be shown must not take the whole chat down with it. */
class CardBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override render() {
    if (!this.state.failed) return this.props.children;
    return <p className="text-sm text-quiet">This step cannot be shown.</p>;
  }
}

interface MessageProps {
  message: GenieMessage;
  /** True while Genie is still writing this message. */
  active: boolean;
}

export const Message = memo(function Message({ message, active }: MessageProps) {
  if (message.role === 'user') {
    return (
      <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-leaf px-4 py-2.5 break-words whitespace-pre-wrap text-white">
        {message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('')}
      </div>
    );
  }
  const lastPreview = message.parts.map((part) => part.type).lastIndexOf('tool-preview_order');
  return (
    <div className="space-y-3">
      {message.parts.map((part, i) => (
        <CardBoundary key={i}>
          <Part part={part} active={active} current={i >= lastPreview} />
        </CardBoundary>
      ))}
    </div>
  );
});
