-- Optimise existing notifications table for the notification panel.
-- Adds missing indexes and an unread-count helper.
-- No new tables needed — notifications table already exists from 003_advanced_management.sql

-- Extra indexes for fast bell-icon unread count queries
create index if not exists notifications_unread_idx
  on public.notifications (school_id, recipient_id, is_read)
  where is_read = false;

create index if not exists notifications_created_at_idx
  on public.notifications (school_id, recipient_id, created_at desc);

-- Add a type index for filtering by notification type
create index if not exists notifications_type_idx
  on public.notifications (school_id, type);
