import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { requireSchoolRoles } from '@/lib/school/auth';
import type { AIConversationListItem, AIConversationMessage } from '@/lib/school/contracts';
import {
  buildSchoolOverview,
  buildStudentManagementPayload,
  buildTeacherManagementPayload,
  createAIContextSummary
} from '@/lib/school/insights';
import { getCachedInsightDatasets } from '@/lib/school/insightCache';
import type { Database } from '@/types/database.types';

const messageSchema = z.object({
  message: z.string().min(4, 'Enter a longer message.'),
  conversationId: z.string().uuid().nullable().optional().or(z.literal('')),
  reset: z.boolean().optional(),
  mode: z.enum(['general', 'at-risk-students', 'report-generator', 'teacher-workload', 'attendance-summary', 'fee-follow-up']).optional()
});

type ConversationRow = {
  id: string;
  title: string;
  messages: AIConversationMessage[];
  updated_at?: string;
  created_at?: string;
};

type ParsedNvidiaPayload = {
  choices?: Array<{ message?: { content?: string } }>;
  error?: { message?: string };
  message?: string;
};

const AI_PROVIDER_TIMEOUT_MS = 7_000;

async function getLatestConversation(
  admin: SupabaseClient<Database>,
  schoolId: string,
  userId: string
) {
  const { data, error } = await admin
    .from('ai_conversations')
    .select('id, title, messages, updated_at, created_at')
    .eq('school_id', schoolId)
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle<ConversationRow>();

  if (error) {
    throw new Error(error.message);
  }

  return data ?? null;
}

async function getConversationById(
  admin: SupabaseClient<Database>,
  schoolId: string,
  userId: string,
  conversationId: string
) {
  const { data, error } = await admin
    .from('ai_conversations')
    .select('id, title, messages, updated_at, created_at')
    .eq('id', conversationId)
    .eq('school_id', schoolId)
    .eq('user_id', userId)
    .maybeSingle<ConversationRow>();

  if (error) {
    throw new Error(error.message);
  }

  return data ?? null;
}

async function listConversations(
  admin: SupabaseClient<Database>,
  schoolId: string,
  userId: string
) {
  const { data, error } = await admin
    .from('ai_conversations')
    .select('id, title, messages, updated_at, created_at')
    .eq('school_id', schoolId)
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(60);

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as ConversationRow[]).map((row) => {
    const messages = sanitizeConversationMessages(row.messages);
    const lastAssistant = [...messages].reverse().find((message) => message.role === 'assistant');
    const previewSource = lastAssistant?.content ?? messages.at(-1)?.content ?? '';

    return {
      id: row.id,
      title: row.title,
      updatedAt: row.updated_at ?? row.created_at ?? new Date().toISOString(),
      preview: previewSource.slice(0, 140),
      messageCount: messages.length
    } satisfies AIConversationListItem;
  });
}

function conversationTitle(mode?: z.infer<typeof messageSchema>['mode']) {
  switch (mode) {
    case 'at-risk-students':
      return 'At-Risk Student Review';
    case 'report-generator':
      return 'School Report Generator';
    case 'teacher-workload':
      return 'Teacher Workload Review';
    case 'attendance-summary':
      return 'Attendance Summary';
    case 'fee-follow-up':
      return 'Fee Follow-up Plan';
    default:
      return 'School Ops Assistant';
  }
}

function sanitizeConversationMessages(value: unknown): AIConversationMessage[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter(
      (message): message is AIConversationMessage =>
        Boolean(
          message &&
            typeof message === 'object' &&
            'role' in message &&
            'content' in message &&
            'createdAt' in message &&
            (message as { role?: string }).role &&
            (message as { content?: string }).content &&
            (message as { createdAt?: string }).createdAt
        )
    )
    .filter((message) => message.role === 'user' || message.role === 'assistant');
}

function parseLooseJson(text: string): unknown {
  const trimmed = text.trim();

  if (!trimmed) {
    return {};
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    // NVIDIA may occasionally return SSE-like chunks. Extract the last data payload.
    const dataLines = trimmed
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.startsWith('data:'));

    for (let index = dataLines.length - 1; index >= 0; index -= 1) {
      const raw = dataLines[index].slice(5).trim();
      if (!raw || raw === '[DONE]') {
        continue;
      }

      try {
        return JSON.parse(raw);
      } catch {
        continue;
      }
    }

    return {
      message: trimmed.slice(0, 2000)
    };
  }
}

function modeSpecificInstructions(mode?: z.infer<typeof messageSchema>['mode']) {
  switch (mode) {
    case 'at-risk-students':
      return 'Return sections: 1) Priority students, 2) Risks with evidence, 3) 7-day action plan, 4) Owner and due date.';
    case 'report-generator':
      return 'Return sections: Executive summary, Metrics snapshot, Risks, Wins, Next-week actions.';
    case 'teacher-workload':
      return 'Return sections: Overload findings, Rebalancing moves, Expected impact, Immediate actions.';
    case 'attendance-summary':
      return 'Return sections: Trend, Problem clusters by class/student, Root-cause hypotheses, Intervention plan.';
    case 'fee-follow-up':
      return 'Return sections: Collection risk tiers, Parent communication plan, Escalation list, Weekly targets.';
    default:
      return 'Return sections: Situation, Insights, Recommended actions, This-week checklist.';
  }
}

function buildLocalFallbackResponse(
  mode: z.infer<typeof messageSchema>['mode'],
  message: string,
  overview: ReturnType<typeof buildSchoolOverview>,
  providerError?: string
) {
  const topRisk = overview.atRiskStudents.slice(0, 3);
  const topWorkload = overview.teacherWorkloads.slice(0, 3);
  const lines: string[] = [];

  if (providerError) {
    lines.push('The AI provider is temporarily unavailable, so this is a local operations fallback summary.');
    lines.push('');
  }

  lines.push(`Request: ${message.trim()}`);
  lines.push('');

  if (mode === 'at-risk-students') {
    lines.push('Priority students:');
    if (topRisk.length === 0) {
      lines.push('- No high-priority students detected in current data.');
    } else {
      for (const student of topRisk) {
        lines.push(
          `- ${student.full_name} (${student.classLabel}) | attendance ${student.attendanceRate}% | score ${student.averageScore ?? 'N/A'}% | fees NPR ${student.outstandingBalance.toFixed(0)}`
        );
      }
    }
    lines.push('');
    lines.push('7-day action plan:');
    lines.push('- Day 1-2: Call guardians of high-risk students and document commitments.');
    lines.push('- Day 3-4: Assign remedial support for low-score students.');
    lines.push('- Day 5-7: Review attendance recovery and fee follow-up completion.');
  } else if (mode === 'teacher-workload') {
    lines.push('Workload hotspots:');
    if (topWorkload.length === 0) {
      lines.push('- No teacher workload records available.');
    } else {
      for (const teacher of topWorkload) {
        lines.push(`- ${teacher.full_name}: ${teacher.workloadLevel} workload, ${teacher.classCount} classes, ${teacher.studentLoad} students`);
      }
    }
    lines.push('');
    lines.push('Immediate balancing actions:');
    lines.push('- Reassign one class from overloaded to busy/balanced teachers where possible.');
    lines.push('- Cap new assignments until next timetable cycle.');
  } else if (mode === 'fee-follow-up') {
    lines.push('Collection snapshot:');
    lines.push(`- Outstanding balance: NPR ${overview.totals.outstandingBalance.toFixed(0)}`);
    lines.push(`- Overdue records: ${overview.totals.overdueFeeRecords}`);
    lines.push('');
    lines.push('Follow-up plan:');
    lines.push('- Segment overdue families by amount and due-date age.');
    lines.push('- Send reminder batch today; escalate critical cases within 48 hours.');
  } else {
    lines.push('Operations snapshot:');
    lines.push(`- Students: ${overview.totals.students} (${overview.riskDistribution.high} high risk)`);
    lines.push(`- Today attendance: ${overview.todayAttendanceRate}%`);
    lines.push(`- Average score: ${overview.averageScore ?? 'N/A'}%`);
    lines.push(`- Outstanding fees: NPR ${overview.totals.outstandingBalance.toFixed(0)}`);
    lines.push('');
    lines.push('Recommended this-week checklist:');
    lines.push('- Review high-risk list and assign case owners.');
    lines.push('- Run attendance intervention for classes below target.');
    lines.push('- Execute fee follow-up for overdue accounts.');
  }

  return lines.join('\n');
}

function extractReferencedIds(message: string) {
  const matches = message.match(/\b[A-Za-z]{2,6}(?:-[A-Za-z0-9]{2,}){2,}\b/g) ?? [];
  return Array.from(new Set(matches.map((item) => item.toUpperCase()))).slice(0, 20);
}

function buildIdContext(
  requestedIds: string[],
  students: ReturnType<typeof buildStudentManagementPayload>['students'],
  teachers: ReturnType<typeof buildTeacherManagementPayload>['teachers']
) {
  const studentsByCode = new Map(
    students
      .filter((student) => Boolean(student.student_code))
      .map((student) => [String(student.student_code).toUpperCase(), student])
  );
  const teachersByCode = new Map(
    teachers
      .filter((teacher) => Boolean(teacher.employee_id))
      .map((teacher) => [String(teacher.employee_id).toUpperCase(), teacher])
  );

  const matchedStudents: Array<{
    id: string;
    studentCode: string | null;
    name: string;
    classLabel: string;
    attendanceRate: number;
    averageScore: number | null;
    outstandingBalance: number;
    riskLevel: string;
    parentName: string | null;
  }> = [];
  const matchedTeachers: Array<{
    id: string;
    employeeId: string | null;
    name: string;
    status: string;
    workloadLevel: string;
    classCount: number;
    studentLoad: number;
    subjects: string[];
  }> = [];
  const unmatchedIds: string[] = [];

  for (const requestedId of requestedIds) {
    const student = studentsByCode.get(requestedId);
    if (student) {
      matchedStudents.push({
        id: student.id,
        studentCode: student.student_code,
        name: student.full_name,
        classLabel: student.classLabel,
        attendanceRate: student.attendanceRate,
        averageScore: student.averageScore,
        outstandingBalance: student.outstandingBalance,
        riskLevel: student.riskLevel,
        parentName: student.parentName
      });
      continue;
    }

    const teacher = teachersByCode.get(requestedId);
    if (teacher) {
      matchedTeachers.push({
        id: teacher.id,
        employeeId: teacher.employee_id,
        name: teacher.full_name,
        status: teacher.status,
        workloadLevel: teacher.workloadLevel,
        classCount: teacher.classCount,
        studentLoad: teacher.studentLoad,
        subjects: teacher.subjects
      });
      continue;
    }

    unmatchedIds.push(requestedId);
  }

  return {
    requestedIds,
    unmatchedIds,
    matchedStudents,
    matchedTeachers
  };
}

export async function GET(request: Request) {
  const guard = await requireSchoolRoles(request);

  if ('error' in guard) {
    return guard.error;
  }

  try {
    const datasets = await getCachedInsightDatasets(guard.admin, guard.schoolId);
    const overview = buildSchoolOverview(datasets);
    const conversationId = new URL(request.url).searchParams.get('conversationId')?.trim();
    const conversation = conversationId
      ? await getConversationById(guard.admin, guard.schoolId, guard.profile.id, conversationId)
      : await getLatestConversation(guard.admin, guard.schoolId, guard.profile.id);
    const conversations = await listConversations(guard.admin, guard.schoolId, guard.profile.id);

    return NextResponse.json({
      conversationId: conversation?.id ?? null,
      title: conversation?.title ?? 'School Ops Assistant',
      messages: sanitizeConversationMessages(conversation?.messages ?? []),
      conversations,
      overview: {
        totals: overview.totals,
        todayAttendanceRate: overview.todayAttendanceRate,
        averageScore: overview.averageScore,
        riskDistribution: overview.riskDistribution,
        atRiskStudents: overview.atRiskStudents,
        teacherWorkloads: overview.teacherWorkloads,
        attendanceTrend: overview.attendanceTrend
      }
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to load AI assistant context.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const guard = await requireSchoolRoles(request);

    if ('error' in guard) {
      return guard.error;
    }

    const parsed = messageSchema.safeParse(await request.json());

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const apiKey = process.env.NVIDIA_NIM_API_KEY;

    if (!apiKey) {
      return NextResponse.json({ error: 'NVIDIA_NIM_API_KEY is not configured.' }, { status: 503 });
    }

    const datasets = await getCachedInsightDatasets(guard.admin, guard.schoolId);
    const overview = buildSchoolOverview(datasets);
    const requestedIds = extractReferencedIds(parsed.data.message);
    const idContext =
      requestedIds.length > 0
        ? buildIdContext(
            requestedIds,
            buildStudentManagementPayload(datasets).students,
            buildTeacherManagementPayload(datasets).teachers
          )
        : {
            requestedIds,
            unmatchedIds: [] as string[],
            matchedStudents: [] as Array<{
              id: string;
              studentCode: string | null;
              name: string;
              classLabel: string;
              attendanceRate: number;
              averageScore: number | null;
              outstandingBalance: number;
              riskLevel: string;
              parentName: string | null;
            }>,
            matchedTeachers: [] as Array<{
              id: string;
              employeeId: string | null;
              name: string;
              status: string;
              workloadLevel: string;
              classCount: number;
              studentLoad: number;
              subjects: string[];
            }>
          };
    const previousConversation =
      parsed.data.reset || !parsed.data.conversationId
        ? null
        : await getConversationById(guard.admin, guard.schoolId, guard.profile.id, parsed.data.conversationId);
    const previousMessages = sanitizeConversationMessages(previousConversation?.messages ?? []).slice(-8);
    const createdAt = new Date().toISOString();
    const userMessage: AIConversationMessage = {
      role: 'user',
      content: parsed.data.message.trim(),
      createdAt
    };

    const systemPrompt = [
      'You are an operations copilot for a school management system.',
      'Use the provided school context only.',
      'Be concise, practical, and action-oriented for school administrators.',
      'Prioritize operational decisions over generic advice.',
      'Always include concrete next steps with owners and timelines when possible.',
      'Treat the latest school context in this request as source of truth over earlier messages.',
      'When asked for reports, produce clean sections with short recommendations.',
      'When discussing risk, cite the exact student names and metrics from context.',
      'If the user provides student or teacher IDs, focus only on those matched records and clearly list IDs not found.',
      'If data is missing, state what is missing and provide best-effort actions.',
      modeSpecificInstructions(parsed.data.mode),
      'Do not invent data.'
    ].join(' ');

    const model = process.env.NVIDIA_NIM_MODEL ?? 'meta/llama-3.1-8b-instruct';
    let assistantContent = '';

    try {
      const timeoutController = new AbortController();
      const timeoutId = setTimeout(() => timeoutController.abort(), AI_PROVIDER_TIMEOUT_MS);

      try {
        const aiResponse = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`
          },
          signal: timeoutController.signal,
          body: JSON.stringify({
            model,
            temperature: 0.2,
            max_tokens: 900,
            messages: [
              {
                role: 'system',
                content: `${systemPrompt}\n\nSchool context:\n${createAIContextSummary(overview)}\n\nReferenced ID context:\n${JSON.stringify(idContext, null, 2)}`
              },
              ...previousMessages.map((message) => ({
                role: message.role,
                content: message.content
              })),
              {
                role: 'user',
                content: parsed.data.message.trim()
              }
            ]
          })
        });

        const rawAiPayload = await aiResponse.text();
        const aiPayload = parseLooseJson(rawAiPayload) as ParsedNvidiaPayload;

        const remoteMessage =
          typeof aiPayload?.error?.message === 'string'
            ? aiPayload.error.message
            : typeof aiPayload?.message === 'string'
              ? aiPayload.message
              : 'NVIDIA API request failed.';

        const assistantContentCandidate = aiPayload?.choices?.[0]?.message?.content;
        assistantContent =
          aiResponse.ok && typeof assistantContentCandidate === 'string' && assistantContentCandidate.trim()
            ? assistantContentCandidate.trim()
            : buildLocalFallbackResponse(parsed.data.mode, parsed.data.message, overview, remoteMessage);
      } finally {
        clearTimeout(timeoutId);
      }
    } catch (error) {
      const providerError = error instanceof Error && error.name === 'AbortError' ? 'NVIDIA API timeout.' : undefined;
      assistantContent = buildLocalFallbackResponse(parsed.data.mode, parsed.data.message, overview, providerError);
    }

    const assistantMessage: AIConversationMessage = {
      role: 'assistant',
      content: assistantContent.trim(),
      createdAt: new Date().toISOString()
    };

    const nextMessages = [...previousMessages, userMessage, assistantMessage];
    const title = previousConversation?.title ?? conversationTitle(parsed.data.mode);

    let conversationId = previousConversation?.id ?? null;

    if (conversationId) {
      const { error } = await guard.admin
        .from('ai_conversations')
        .update({
          title,
          messages: nextMessages,
          updated_at: assistantMessage.createdAt
        } as never)
        .eq('id', conversationId)
        .eq('school_id', guard.schoolId);

      if (error) {
        throw new Error(error.message);
      }
    } else {
      const { data, error } = await guard.admin
        .from('ai_conversations')
        .insert({
          school_id: guard.schoolId,
          user_id: guard.profile.id,
          title,
          messages: nextMessages,
          updated_at: assistantMessage.createdAt
        } as never)
        .select('id')
        .maybeSingle<{ id: string }>();

      if (error) {
        throw new Error(error.message);
      }

      conversationId = data?.id ?? null;
    }

    const conversations = await listConversations(guard.admin, guard.schoolId, guard.profile.id);

    return NextResponse.json({
      conversationId,
      title,
      messages: nextMessages,
      conversations,
      overview: {
        totals: overview.totals,
        todayAttendanceRate: overview.todayAttendanceRate,
        averageScore: overview.averageScore,
        riskDistribution: overview.riskDistribution,
        atRiskStudents: overview.atRiskStudents,
        teacherWorkloads: overview.teacherWorkloads,
        attendanceTrend: overview.attendanceTrend
      }
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to process AI request.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const guard = await requireSchoolRoles(request);

  if ('error' in guard) {
    return guard.error;
  }

  try {
    const latest = await getLatestConversation(guard.admin, guard.schoolId, guard.profile.id);

    if (!latest) {
      return NextResponse.json({ ok: true });
    }

    const { error } = await guard.admin
      .from('ai_conversations')
      .delete()
      .eq('id', latest.id)
      .eq('school_id', guard.schoolId);

    if (error) {
      throw new Error(error.message);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Unable to clear conversation.' },
      { status: 500 }
    );
  }
}
