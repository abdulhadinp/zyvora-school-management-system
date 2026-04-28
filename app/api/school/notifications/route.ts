import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireSchoolRoles } from '@/lib/school/auth';
import type { Database } from '@/types/database.types';

type NotificationRow = Database['public']['Tables']['notifications']['Row'];

const patchSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).optional(),
  markAllRead: z.boolean().optional()
});

const postSchema = z.object({
  recipientId: z.string().uuid(),
  title: z.string().min(1),
  message: z.string().optional(),
  type: z.string().min(1),
  relatedId: z.string().uuid().optional()
});

// GET /api/school/notifications?limit=20&unreadOnly=true
export async function GET(request: Request) {
  const guard = await requireSchoolRoles(request);
  if ('error' in guard) return guard.error;

  const url = new URL(request.url);
  const limit = Math.min(Number(url.searchParams.get('limit') ?? '30'), 100);
  const unreadOnly = url.searchParams.get('unreadOnly') === 'true';

  try {
    let query = guard.admin
      .from('notifications')
      .select('id, school_id, recipient_id, title, message, type, related_id, is_read, created_at')
      .eq('school_id', guard.schoolId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (unreadOnly) {
      query = query.eq('is_read', false);
    }

    const { data, error } = await query;

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    const rows = (data ?? []) as NotificationRow[];
    const unreadCount = unreadOnly ? rows.length : rows.filter((n) => !n.is_read).length;

    return NextResponse.json({ rows, unreadCount });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load notifications.' },
      { status: 500 }
    );
  }
}

// POST /api/school/notifications — create a notification
export async function POST(request: Request) {
  const guard = await requireSchoolRoles(request);
  if ('error' in guard) return guard.error;

  const parsed = postSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const { error } = await guard.admin.from('notifications').insert({
      school_id: guard.schoolId,
      recipient_id: parsed.data.recipientId,
      title: parsed.data.title,
      message: parsed.data.message ?? null,
      type: parsed.data.type,
      related_id: parsed.data.relatedId ?? null,
      is_read: false
    } as never);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create notification.' },
      { status: 500 }
    );
  }
}

// PATCH /api/school/notifications — mark notifications as read
export async function PATCH(request: Request) {
  const guard = await requireSchoolRoles(request);
  if ('error' in guard) return guard.error;

  const parsed = patchSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    if (parsed.data.markAllRead) {
      const { error } = await guard.admin
        .from('notifications')
        .update({ is_read: true } as never)
        .eq('school_id', guard.schoolId)
        .eq('is_read', false);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
    } else if (parsed.data.ids && parsed.data.ids.length > 0) {
      const { error } = await guard.admin
        .from('notifications')
        .update({ is_read: true } as never)
        .eq('school_id', guard.schoolId)
        .in('id', parsed.data.ids);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update notifications.' },
      { status: 500 }
    );
  }
}

// DELETE /api/school/notifications?id=uuid — delete one notification
export async function DELETE(request: Request) {
  const guard = await requireSchoolRoles(request);
  if ('error' in guard) return guard.error;

  const url = new URL(request.url);
  const id = url.searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: 'id is required' }, { status: 400 });
  }

  try {
    const { error } = await guard.admin
      .from('notifications')
      .delete()
      .eq('id', id)
      .eq('school_id', guard.schoolId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete notification.' },
      { status: 500 }
    );
  }
}
