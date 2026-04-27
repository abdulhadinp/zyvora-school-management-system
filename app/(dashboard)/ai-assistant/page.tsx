'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  ClipboardList,
  Clock3,
  Loader2,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  RefreshCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Users
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { fetchJsonWithCache } from '@/lib/school/client-cache';
import { createClient } from '@/lib/supabase/client';
import { formatSchoolDate } from '@/lib/school/date';
import type { AIConversationMessage, AIConversationPayload } from '@/lib/school/contracts';

const supabase = createClient();

function parseApiPayload(text: string): { error?: string } & Partial<AIConversationPayload> {
  const trimmed = text.trim();

  if (!trimmed) {
    return { error: 'Empty response from server.' };
  }

  try {
    return JSON.parse(trimmed) as { error?: string } & Partial<AIConversationPayload>;
  } catch {
    return { error: trimmed.slice(0, 500) };
  }
}

const quickActions = [
  {
    label: 'At-risk students',
    mode: 'at-risk-students' as const,
    prompt: 'Summarize the students who need urgent intervention and list the exact follow-up steps for this week.'
  },
  {
    label: 'Weekly report',
    mode: 'report-generator' as const,
    prompt: 'Generate a concise weekly school operations report covering attendance, performance, fees, and staffing.'
  },
  {
    label: 'Attendance summary',
    mode: 'attendance-summary' as const,
    prompt: 'Summarize the recent attendance trend and highlight any grades or students that need follow-up.'
  },
  {
    label: 'Fee follow-up',
    mode: 'fee-follow-up' as const,
    prompt: 'Identify the fee collection issues and suggest a practical fee follow-up plan for the admin team.'
  },
  {
    label: 'Teacher workload',
    mode: 'teacher-workload' as const,
    prompt: 'Review teacher workloads and suggest which assignments need balancing first.'
  },
  {
    label: 'Promotion readiness',
    mode: 'report-generator' as const,
    prompt: 'Create a promotion readiness brief by class with students at risk, blockers, and exact pre-promotion actions.'
  },
  {
    label: 'Capacity alerts',
    mode: 'attendance-summary' as const,
    prompt: 'Identify class capacity pressure points and provide immediate actions for balancing admissions and sections.'
  }
];

export default function AIAssistantPage() {
  const { school } = useAuth();
  const [payload, setPayload] = useState<AIConversationPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [input, setInput] = useState('');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [optimisticUserMessage, setOptimisticUserMessage] = useState<AIConversationMessage | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const fetchConversation = useCallback(
    async (conversationId?: string) => {
      if (!school?.id) {
        setPayload(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token ?? '';
      const query = conversationId ? `?conversationId=${encodeURIComponent(conversationId)}` : '';

      try {
        const nextPayload = await fetchJsonWithCache<AIConversationPayload & { error?: string }>(
          `/api/school/ai-assistant${query}`,
          {
            method: 'GET',
            headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined
          },
          8_000
        );

        setPayload(nextPayload);
        setActiveConversationId(nextPayload.conversationId ?? null);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Unable to load AI assistant.');
        setPayload(null);
      }
      setLoading(false);
    },
    [school?.id]
  );

  useEffect(() => {
    void fetchConversation();
  }, [fetchConversation]);

  const openConversation = useCallback(
    async (conversationId: string) => {
      await fetchConversation(conversationId);
    },
    [fetchConversation]
  );

  const startNewChat = useCallback(() => {
    setActiveConversationId(null);
    setInput('');
    setPayload((current) => {
      if (!current) {
        return current;
      }

      return {
        ...current,
        conversationId: null,
        title: 'School Ops Assistant',
        messages: []
      };
    });
  }, []);

  const sendMessage = useCallback(
    async (message: string, mode?: (typeof quickActions)[number]['mode']) => {
      const trimmedMessage = message.trim();

      if (!trimmedMessage || submitting) {
        return;
      }

      const now = new Date().toISOString();
      setOptimisticUserMessage({
        role: 'user',
        content: trimmedMessage,
        createdAt: now
      });
      setSubmitting(true);
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token ?? '';

      const response = await fetch('/api/school/ai-assistant', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
        },
        body: JSON.stringify({
          conversationId: activeConversationId ?? payload?.conversationId ?? '',
          message: trimmedMessage,
          mode
        })
      });

      const nextPayload = parseApiPayload(await response.text()) as AIConversationPayload & { error?: string };

      if (!response.ok) {
        toast.error(nextPayload.error ?? 'Unable to process AI request.');
        setOptimisticUserMessage(null);
        setSubmitting(false);
        return;
      }

      setPayload(nextPayload);
      setActiveConversationId(nextPayload.conversationId ?? null);
      setOptimisticUserMessage(null);
      setInput('');
      setSubmitting(false);
    },
    [activeConversationId, payload?.conversationId, submitting]
  );

  const resetConversation = useCallback(async () => {
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token ?? '';

    const response = await fetch('/api/school/ai-assistant', {
      method: 'DELETE',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined
    });

    const result = parseApiPayload(await response.text()) as { ok?: boolean; error?: string };

    if (!response.ok) {
      toast.error(result.error ?? 'Unable to clear AI conversation.');
      return;
    }

    toast.success('Latest conversation removed.');
    await fetchConversation();
  }, [fetchConversation]);

  const insights = useMemo(() => payload?.overview, [payload?.overview]);

  const displayedMessages = useMemo(() => {
    const base = payload?.messages ?? [];

    if (!optimisticUserMessage) {
      return base;
    }

    const alreadyExists = base.some(
      (message) =>
        message.role === 'user' &&
        message.content === optimisticUserMessage.content &&
        Math.abs(new Date(message.createdAt).getTime() - new Date(optimisticUserMessage.createdAt).getTime()) < 20_000
    );

    return alreadyExists ? base : [...base, optimisticUserMessage];
  }, [optimisticUserMessage, payload?.messages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [displayedMessages, submitting]);

  const conversationGroups = useMemo(() => {
    const groups = new Map<string, NonNullable<AIConversationPayload['conversations']>>();

    for (const conversation of payload?.conversations ?? []) {
      const key = formatSchoolDate(conversation.updatedAt, school?.date_format ?? 'ad');
      const list = groups.get(key) ?? [];
      list.push(conversation);
      groups.set(key, list);
    }

    return Array.from(groups.entries());
  }, [payload?.conversations, school?.date_format]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await sendMessage(input);
  };

  if (loading) {
    return (
      <div className="panel-surface p-10 text-center">
        <p className="text-sm font-medium text-slate-500">Loading AI assistant...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="panel-surface bg-gradient-to-br from-white via-sky-50 to-violet-50 p-5 sm:p-8 lg:p-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <Sparkles className="h-4 w-4" />
              AI School Ops Assistant
            </div>
            <h1 className="mt-4 font-heading text-3xl font-semibold text-slate-950 sm:mt-5 sm:text-4xl">AI Assistant</h1>
            <p className="mt-4 max-w-3xl text-slate-600">
              Ask for student tracking, report generation, fee follow-up plans, staffing reviews, and targeted intervention summaries using the live school dataset.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void resetConversation()}
            className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-brand-200 hover:text-brand-700"
          >
            <RefreshCcw className="h-4 w-4" />
            Delete latest chat
          </button>
        </div>
      </section>

      <div className="grid gap-4 sm:gap-6 xl:h-[calc(100vh-8.5rem)] xl:grid-cols-[20rem_minmax(0,1fr)_18rem] xl:overflow-hidden">
        <section className="space-y-6 xl:h-full xl:overflow-y-auto xl:pr-2">
          <div className="panel-surface p-5 sm:p-6">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Quick actions</p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
              {quickActions.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  onClick={() => void sendMessage(action.prompt, action.mode)}
                  disabled={submitting}
                  className="rounded-[1.25rem] border border-slate-200 bg-slate-50 px-4 py-4 text-left text-sm font-semibold text-slate-700 transition hover:border-brand-200 hover:bg-white"
                >
                  {action.label}
                </button>
              ))}
            </div>
          </div>

          <div className="panel-surface p-5 sm:p-6">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Live context</p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
              <InsightTile
                icon={Users}
                title="Students"
                value={insights ? insights.totals.students.toString() : '0'}
                note={insights ? `${insights.riskDistribution.high} high risk` : 'No data'}
              />
              <InsightTile
                icon={ShieldCheck}
                title="Attendance"
                value={insights ? `${insights.todayAttendanceRate}%` : '0%'}
                note="Latest recorded rate"
              />
              <InsightTile
                icon={ClipboardList}
                title="Average Score"
                value={
                  insights?.averageScore !== null && insights?.averageScore !== undefined
                    ? `${insights.averageScore}%`
                    : 'N/A'
                }
                note="Recent result entries"
              />
              <InsightTile
                icon={AlertTriangle}
                title="Outstanding Balance"
                value={insights ? `NPR ${insights.totals.outstandingBalance.toFixed(0)}` : 'NPR 0'}
                note={`${insights?.totals.overdueFeeRecords ?? 0} overdue fee records`}
              />
            </div>
          </div>

          <div className="panel-surface p-5 sm:p-6">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">Focus queue</p>
            <div className="mt-4 space-y-3">
              {insights?.atRiskStudents.slice(0, 4).map((student) => (
                <div key={student.id} className="rounded-[1.25rem] border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="font-semibold text-slate-900">{student.full_name}</p>
                      <p className="text-sm text-slate-500">
                        {student.classLabel} · Attendance {student.attendanceRate}% · Score{' '}
                        {student.averageScore !== null ? `${student.averageScore}%` : 'N/A'}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        student.riskLevel === 'high'
                          ? 'bg-rose-50 text-rose-700'
                          : student.riskLevel === 'medium'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {student.riskLevel}
                    </span>
                  </div>
                </div>
              ))}
              {!insights?.atRiskStudents.length ? (
                <p className="text-sm text-slate-500">No at-risk students detected.</p>
              ) : null}
            </div>
          </div>
        </section>

        <section className="panel-surface min-h-[76vh] xl:flex xl:h-full xl:min-h-0 xl:flex-col xl:overflow-hidden">
          <div className="border-b border-slate-200 px-4 py-4 sm:px-6 sm:py-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <Bot className="h-5 w-5" />
              </div>
              <div>
                <p className="font-semibold text-slate-900">{payload?.title ?? 'School Ops Assistant'}</p>
                <p className="text-sm text-slate-500">Live NVIDIA-powered school management support</p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHistoryOpen((open) => !open)}
                  className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-brand-200 hover:text-brand-700"
                >
                  {historyOpen ? <PanelLeftClose className="h-3.5 w-3.5" /> : <PanelLeftOpen className="h-3.5 w-3.5" />}
                  {historyOpen ? 'Hide history' : 'Show history'}
                </button>
                <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500 xl:hidden">
                  <MessageSquare className="h-3.5 w-3.5" /> Chat history
                </p>
              </div>

              <button
                type="button"
                onClick={startNewChat}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-brand-200 hover:text-brand-700"
              >
                <PlusCircle className="h-3.5 w-3.5" /> New chat
              </button>
            </div>

            <p className="mt-3 text-xs text-slate-500">
              Tip: Use IDs like <span className="font-semibold text-slate-700">STD-2526-10-A-0001</span> or <span className="font-semibold text-slate-700">TCH-26-0007</span> to query exact student or teacher records.
            </p>

            <div className={`mt-3 space-y-3 pr-1 xl:hidden ${historyOpen ? 'max-h-64 overflow-y-auto' : 'hidden'}`}>
              {conversationGroups.length === 0 ? (
                <p className="text-sm text-slate-500">No previous chats yet.</p>
              ) : (
                conversationGroups.map(([dateLabel, conversations]) => (
                  <div key={dateLabel}>
                    <p className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                      <Clock3 className="h-3.5 w-3.5" /> {dateLabel}
                    </p>
                    <div className="space-y-2">
                      {conversations.map((conversation) => (
                        <button
                          key={conversation.id}
                          type="button"
                          onClick={() => void openConversation(conversation.id)}
                          className={`w-full rounded-2xl border px-3 py-2 text-left transition ${
                            activeConversationId === conversation.id
                              ? 'border-brand-300 bg-brand-50'
                              : 'border-slate-200 bg-slate-50 hover:border-brand-200'
                          }`}
                        >
                          <p className="truncate text-sm font-semibold text-slate-800">{conversation.title}</p>
                          <p className="mt-1 truncate text-xs text-slate-500">
                            {conversation.preview || 'No preview yet'}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="space-y-4 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6 xl:flex-1">
            {displayedMessages.length ? (
              displayedMessages.map((message, index) => (
                <div
                  key={`${message.createdAt}-${index}`}
                  className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[96%] rounded-[1.5rem] px-4 py-3 text-sm leading-7 sm:max-w-[92%] sm:text-base sm:leading-8 ${
                      message.role === 'user'
                        ? 'bg-brand-600 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{message.content}</p>
                  </div>
                </div>
              ))
            ) : (
              <div className="flex min-h-64 items-center justify-center rounded-[1.75rem] border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center text-sm text-slate-500">
                Start a new chat or pick a conversation from history.
              </div>
            )}

            {submitting ? (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-[1.5rem] border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Preparing response...
                </div>
              </div>
            ) : null}

            <div ref={messagesEndRef} />
          </div>

          <form onSubmit={handleSubmit} className="border-t border-slate-200 px-4 py-4 sm:px-6 sm:py-5">
            <div className="flex flex-col gap-3 sm:flex-row">
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    if (!submitting && input.trim()) {
                      void sendMessage(input);
                    }
                  }
                }}
                placeholder="Ask about at-risk students, fee follow-up, attendance, or generate a weekly report..."
                className="min-h-24 flex-1 rounded-[1.5rem] border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-brand-300 focus:bg-white sm:min-h-32 sm:text-base"
              />
              <button
                type="submit"
                disabled={submitting || !input.trim()}
                className="inline-flex h-11 w-full shrink-0 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-soft transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-slate-300 sm:h-14 sm:w-14"
                title="Send message"
              >
                {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
              </button>
            </div>
          </form>
        </section>

        <section className="panel-surface hidden xl:flex xl:h-full xl:flex-col xl:overflow-hidden">
          <div className="border-b border-slate-200 px-4 py-4">
            <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
              <MessageSquare className="h-3.5 w-3.5" /> Chat history
            </p>
            <button
              type="button"
              onClick={startNewChat}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-brand-200 hover:text-brand-700"
            >
              <PlusCircle className="h-3.5 w-3.5" /> New chat
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {conversationGroups.length === 0 ? (
              <p className="text-sm text-slate-500">No previous chats yet.</p>
            ) : (
              conversationGroups.map(([dateLabel, conversations]) => (
                <div key={dateLabel}>
                  <p className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                    <Clock3 className="h-3.5 w-3.5" /> {dateLabel}
                  </p>
                  <div className="space-y-2">
                    {conversations.map((conversation) => (
                      <button
                        key={conversation.id}
                        type="button"
                        onClick={() => void openConversation(conversation.id)}
                        className={`w-full rounded-2xl border px-3 py-2 text-left transition ${
                          activeConversationId === conversation.id
                            ? 'border-brand-300 bg-brand-50'
                            : 'border-slate-200 bg-slate-50 hover:border-brand-200'
                        }`}
                      >
                        <p className="truncate text-sm font-semibold text-slate-800">{conversation.title}</p>
                        <p className="mt-1 truncate text-xs text-slate-500">{conversation.preview || 'No preview yet'}</p>
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function InsightTile({
  icon: Icon,
  title,
  value,
  note
}: {
  icon: typeof Sparkles;
  title: string;
  value: string;
  note: string;
}) {
  return (
    <div className="rounded-[1.25rem] border border-slate-200 bg-slate-50 p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">{title}</p>
          <p className="mt-2 font-heading text-2xl font-semibold text-slate-950">{value}</p>
          <p className="mt-2 text-sm text-slate-500">{note}</p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-brand-700">
          <Icon className="h-4 w-4" />
        </div>
      </div>
    </div>
  );
}
