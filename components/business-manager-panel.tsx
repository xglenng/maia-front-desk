'use client';

import { useState, useRef, useEffect } from 'react';

type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  action?: { label: string; href: string };
};

function MessageContent({ message }: { message: Message }) {
  return <>
    {message.content}
    {message.action && (
      <a href={message.action.href} style={{ display: 'block', marginTop: 10, color: 'inherit', fontWeight: 600, textDecoration: 'underline' }}>
        {message.action.label} →
      </a>
    )}
  </>;
}

type BusinessManagerPanelProps = {
  firstName?: string;
  onOpenChange?: (isOpen: boolean) => void;
  launcherButtonRef?: React.RefObject<HTMLButtonElement | null>;
  isOpen?: boolean;
};

export function BusinessManagerPanel({ firstName = 'there', onOpenChange, launcherButtonRef, isOpen: controlledIsOpen }: BusinessManagerPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const mobilePanelRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messageIdRef = useRef(0);

  // If controlled isOpen prop is provided, use it
  const displayIsOpen = controlledIsOpen !== undefined ? controlledIsOpen : isOpen;

  // Initialize with greeting message
  useEffect(() => {
    if (displayIsOpen && messages.length === 0) {
      setMessages([{
        id: '1',
        role: 'assistant',
        content: `Hi ${firstName}! I'm your Maia Receptionist. I can walk you through setup or help you check your bookings, unpaid invoices, and revenue. If you're still setting up, I'll show you what's next and take you to the right screen.`,
        timestamp: new Date(),
      }]);
    }
    onOpenChange?.(displayIsOpen);
  }, [displayIsOpen, firstName, messages.length, onOpenChange]);

  // Auto-scroll messages
  useEffect(() => {
    const list = messagesEndRef.current?.parentElement;
    list?.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  // Detect mobile
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 700);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // On iOS the keyboard shrinks and pans the visual viewport only.
  useEffect(() => {
    const viewport = window.visualViewport;
    const panel = mobilePanelRef.current;
    if (!displayIsOpen || !isMobile || !panel) return;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    root.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    const fitPanel = () => {
      if (!viewport) return;
      panel.style.left = `${viewport.offsetLeft}px`;
      panel.style.width = `${viewport.width}px`;
      panel.style.top = `${viewport.offsetTop}px`;
      panel.style.height = `${viewport.height}px`;
    };
    fitPanel();
    viewport?.addEventListener('resize', fitPanel);
    viewport?.addEventListener('scroll', fitPanel);
    return () => {
      root.style.overflow = previousOverflow;
      document.body.style.overflow = previousBodyOverflow;
      viewport?.removeEventListener('resize', fitPanel);
      viewport?.removeEventListener('scroll', fitPanel);
    };
  }, [displayIsOpen, isMobile]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userMessage: Message = {
      id: `message-${++messageIdRef.current}`,
      role: 'user',
      content: input,
      timestamp: new Date(),
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setLoading(true);

    try {
      const response = await fetch('/api/business-manager/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: input }),
      });

      if (!response.ok) throw new Error('Failed to get response');
      const data = await response.json();

      const assistantMessage: Message = {
        id: `message-${++messageIdRef.current}`,
        role: 'assistant',
        content: data.reply,
        action: data.action,
        timestamp: new Date(),
      };

      setMessages(prev => [...prev, assistantMessage]);
    } catch (error) {
      const errorMessage: Message = {
        id: `message-${++messageIdRef.current}`,
        role: 'assistant',
        content: 'Sorry, I encountered an error. Please try again.',
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  };

  const handleStarterChip = (action: string) => {
    setInput(action);
    // Let mobile users send a preset without opening the keyboard or zooming the page.
    if (!isMobile) inputRef.current?.focus({ preventScroll: true });
  };

  if (isMobile && displayIsOpen) {
    // Mobile full-screen view
    return (
      <div
        ref={mobilePanelRef}
        style={{
          position: 'fixed',
          inset: 0,
          overscrollBehavior: 'none',
          touchAction: 'pan-y pinch-zoom',
          zIndex: 9999,
          background: '#fff',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Mobile Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid #e4e5e6',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            minHeight: 56,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Maia Receptionist</h2>
          <button
            onClick={() => {
              setIsOpen(false);
              onOpenChange?.(false);
              // Return focus to launcher button after close
              setTimeout(() => launcherButtonRef?.current?.focus(), 0);
            }}
            style={{
              background: 'none',
              border: 'none',
              fontSize: 24,
              cursor: 'pointer',
              color: '#111',
              padding: '4px 8px',
            }}
            aria-label="Close Maia Receptionist"
          >
            ×
          </button>
        </div>

        {/* Messages */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowX: 'hidden',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            overflowWrap: 'anywhere',
            padding: '16px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          {messages.map(msg => (
            <div
              key={msg.id}
              style={{
                display: 'flex',
                justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
                gap: 8,
              }}
            >
              <div
                style={{
                  maxWidth: '85%',
                  padding: '10px 14px',
                  borderRadius: 12,
                  fontSize: 14,
                  lineHeight: 1.5,
                  background: msg.role === 'user' ? '#111' : '#f0f0f0',
                  color: msg.role === 'user' ? '#fff' : '#111',
                  wordWrap: 'break-word',
                  whiteSpace: 'pre-wrap',
                }}
              >
                <MessageContent message={msg} />
              </div>
            </div>
          ))}
          {messages.length === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
              <button
                onClick={() => handleStarterChip('Walk me through setup')}
                style={{
                  padding: '10px 14px',
                  borderRadius: 8,
                  border: '1px solid #e4e5e6',
                  background: '#f9f9f9',
                  cursor: 'pointer',
                  fontSize: 13,
                  textAlign: 'left',
                  transition: 'background 0.2s',
                }}
              >
                ✦ Walk me through setup
              </button>
              <button
                onClick={() => handleStarterChip('This week\'s bookings')}
                style={{
                  padding: '10px 14px',
                  borderRadius: 8,
                  border: '1px solid #e4e5e6',
                  background: '#f9f9f9',
                  cursor: 'pointer',
                  fontSize: 13,
                  textAlign: 'left',
                }}
              >
                📅 This week's bookings
              </button>
              <button
                onClick={() => handleStarterChip('Unpaid invoices')}
                style={{
                  padding: '10px 14px',
                  borderRadius: 8,
                  border: '1px solid #e4e5e6',
                  background: '#f9f9f9',
                  cursor: 'pointer',
                  fontSize: 13,
                  textAlign: 'left',
                }}
              >
                📋 Unpaid invoices
              </button>
              <button
                onClick={() => handleStarterChip('Monthly revenue')}
                style={{
                  padding: '10px 14px',
                  borderRadius: 8,
                  border: '1px solid #e4e5e6',
                  background: '#f9f9f9',
                  cursor: 'pointer',
                  fontSize: 13,
                  textAlign: 'left',
                }}
              >
                $ Monthly revenue
              </button>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Mobile Composer - stays above keyboard */}
        <div
          style={{
            borderTop: '1px solid #e4e5e6',
            padding: '12px 16px calc(12px + env(safe-area-inset-bottom))',
            flexShrink: 0,
            background: '#fff',
          }}
        >
          <form onSubmit={handleSendMessage} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8 }}>
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Ask about setup, bookings, invoices..."
              style={{
                width: '100%',
                boxSizing: 'border-box',
                minWidth: 0,
                border: '1px solid #e4e5e6',
                borderRadius: 8,
                padding: '10px 12px',
                fontSize: 16,
                fontFamily: 'inherit',
                resize: 'none',
                minHeight: 40,
                maxHeight: 80,
              }}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              style={{
                background: '#111',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: '10px 14px',
                cursor: loading || !input.trim() ? 'default' : 'pointer',
                opacity: loading || !input.trim() ? 0.6 : 1,
                fontSize: 13,
                fontWeight: 600,
                minWidth: 44,
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {loading ? '...' : 'Send'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Desktop view
  if (!displayIsOpen) {
    if (controlledIsOpen !== undefined) return null;
    return (
      <button
        onClick={() => setIsOpen(true)}
        style={{
          position: 'fixed',
          bottom: 20,
          right: 20,
          width: 48,
          height: 48,
          borderRadius: '50%',
          background: '#111',
          color: '#fff',
          border: 'none',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 20,
          boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
          zIndex: 100,
        }}
        aria-label="Open Maia Receptionist"
      >
        ✦
      </button>
    );
  }

  // Desktop panel
  return (
    <div
      style={{
        position: 'fixed',
        bottom: 20,
        right: 20,
        width: isExpanded ? 560 : 360,
        height: isExpanded ? 720 : 520,
        maxWidth: 'calc(100vw - 40px)',
        maxHeight: 'calc(100vh - 40px)',
        background: '#fff',
        borderRadius: 12,
        boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 100,
        overflow: 'hidden',
      }}
    >
      {/* Desktop Header */}
      <div
        style={{
          padding: '14px 16px',
          borderBottom: '1px solid #e4e5e6',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Maia Receptionist</h2>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            style={{
              background: 'none',
              border: 'none',
              fontSize: 16,
              cursor: 'pointer',
              color: '#666',
              padding: '4px 6px',
            }}
            aria-label={isExpanded ? 'Minimize' : 'Expand'}
          >
            {isExpanded ? '−' : '+'}
          </button>
          <button
            onClick={() => {
              setIsOpen(false);
              onOpenChange?.(false);
              // Return focus to launcher button after close
              setTimeout(() => launcherButtonRef?.current?.focus(), 0);
            }}
            style={{
              background: 'none',
              border: 'none',
              fontSize: 18,
              cursor: 'pointer',
              color: '#999',
              padding: '4px 6px',
            }}
            aria-label="Close Maia Receptionist"
          >
            ×
          </button>
        </div>
      </div>

      {/* Messages */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '12px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        {messages.map(msg => (
          <div
            key={msg.id}
            style={{
              display: 'flex',
              justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
              gap: 6,
            }}
          >
            <div
              style={{
                maxWidth: '80%',
                padding: '8px 10px',
                borderRadius: 8,
                fontSize: 12,
                lineHeight: 1.4,
                background: msg.role === 'user' ? '#111' : '#f0f0f0',
                color: msg.role === 'user' ? '#fff' : '#111',
                wordWrap: 'break-word',
                whiteSpace: 'pre-wrap',
              }}
            >
              <MessageContent message={msg} />
            </div>
          </div>
        ))}
        {messages.length === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
            <button
              onClick={() => handleStarterChip('Walk me through setup')}
              style={{
                padding: '8px 10px',
                borderRadius: 6,
                border: '1px solid #e4e5e6',
                background: '#fafafa',
                cursor: 'pointer',
                fontSize: 11,
                textAlign: 'left',
                transition: 'background 0.2s',
              }}
            >
              ✦ Walk me through setup
            </button>
            <button
              onClick={() => handleStarterChip('This week\'s bookings')}
              style={{
                padding: '8px 10px',
                borderRadius: 6,
                border: '1px solid #e4e5e6',
                background: '#fafafa',
                cursor: 'pointer',
                fontSize: 11,
                textAlign: 'left',
              }}
            >
              📅 This week's bookings
            </button>
            <button
              onClick={() => handleStarterChip('Unpaid invoices')}
              style={{
                padding: '8px 10px',
                borderRadius: 6,
                border: '1px solid #e4e5e6',
                background: '#fafafa',
                cursor: 'pointer',
                fontSize: 11,
                textAlign: 'left',
              }}
            >
              📋 Unpaid invoices
            </button>
            <button
              onClick={() => handleStarterChip('Monthly revenue')}
              style={{
                padding: '8px 10px',
                borderRadius: 6,
                border: '1px solid #e4e5e6',
                background: '#fafafa',
                cursor: 'pointer',
                fontSize: 11,
                textAlign: 'left',
              }}
            >
              $ Monthly revenue
            </button>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Desktop Composer */}
      <form
        onSubmit={handleSendMessage}
        style={{
          borderTop: '1px solid #e4e5e6',
          padding: '10px 12px',
          display: 'flex',
          gap: 6,
          background: '#fff',
        }}
      >
        <textarea
          ref={inputRef}
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Ask a question..."
          style={{
            flex: 1,
            border: '1px solid #e4e5e6',
            borderRadius: 6,
            padding: '8px 10px',
            fontSize: 12,
            fontFamily: 'inherit',
            resize: 'none',
            minHeight: 32,
            maxHeight: 60,
          }}
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          style={{
            background: '#111',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            padding: '8px 12px',
            cursor: loading || !input.trim() ? 'default' : 'pointer',
            opacity: loading || !input.trim() ? 0.6 : 1,
            fontSize: 12,
            fontWeight: 600,
            minWidth: 36,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {loading ? '...' : '→'}
        </button>
      </form>
    </div>
  );
}
