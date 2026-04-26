# Migration & Update Guide

## IMPORTANT: Do NOT Delete All Tables

**Answer: NO, you do NOT need to delete all tables and re-run migrations.**

### Why?
- Your original migration (`001_initial.sql`) has already been applied
- Supabase manages schema versioning automatically
- Just apply the new migration file

---

## How to Apply the Major Update

### Option 1: Using Supabase CLI (Recommended)

```bash
# 1. Navigate to your project
cd "/Users/abdulhadi/Desktop/Data's/school"

# 2. List migrations to see current state
supabase migration list

# 3. Push new migration (applies 002_major_update.sql)
supabase db push

# 4. Verify all migrations ran successfully
supabase migration list --remote
```

### Option 2: Using Supabase Dashboard

1. Go to [Supabase Dashboard](https://app.supabase.com)
2. Select your project
3. Go to **SQL Editor**
4. Create a new query
5. Copy and paste the contents of `supabase/migrations/002_major_update.sql`
6. Execute the query
7. Verify success - you should see 0 errors

### Option 3: Direct Database Connection

```sql
-- Run this SQL directly against your Supabase database
-- Use pgAdmin or any PostgreSQL client
-- Simply execute all the SQL from 002_major_update.sql
```

---

## What the Major Update Adds

### 1. **Leave Management**
- Student leaves (sick, casual, medical, other)
- Teacher leaves
- Approval workflow
- Tables: `student_leaves`, `teacher_leaves`

### 2. **Enhanced Performance Tracking**
- Grade distribution analytics
- Report cards with ranking
- Promotion status tracking
- Tables: `grade_distribution`, `report_cards`

### 3. **Events & Achievements**
- School events management
- Student achievements tracking
- Event types: academic, sports, cultural, health
- Tables: `events`, `student_achievements`

### 4. **Library Management**
- Library items catalog
- Issue/return tracking
- Fine calculation
- Tables: `library_items`, `library_issues`

### 5. **Transport Management**
- Routes and stops
- Student assignments
- Driver tracking
- Tables: `transport_routes`, `transport_stops`, `student_transport`

### 6. **Hostel Management**
- Room allocation
- Occupancy tracking
- Student housing management
- Tables: `hostel_rooms`, `hostel_allocation`

### 7. **Audit Logging**
- Track all database changes
- User audit trails
- Table: `audit_logs`

### 8. **Notifications**
- User notifications
- Read/unread tracking
- Table: `notifications`

### 9. **Enhanced Student Data**
- Guardian information
- Emergency contacts
- Address fields
- Blood group
- Added to `students` table

---

## Additional Columns Added to Existing Tables

### students table:
```sql
guardian_name
guardian_phone
guardian_relationship
blood_group
emergency_contact
emergency_phone
address
city
province
zip_code
```

---

## Post-Migration Steps

### 1. Update TypeScript Types
```bash
supabase gen types typescript --linked > types/database.types.ts
```

### 2. Update API Routes
The existing API routes (`/api/school/records` and `/api/school/mutations`) will automatically support the new tables through their generic table handling.

### 3. Create UI Components (Optional)
You can now create dashboard pages for:
- Leave requests
- Attendance reports
- Grade analysis
- Event management
- Library tracking
- Transport routing
- Hostel allocation

---

## Verification Checklist

After applying the migration:

```sql
-- Check if all new tables were created
SELECT table_name FROM information_schema.tables 
WHERE table_schema = 'public' AND table_name IN (
  'student_leaves', 'teacher_leaves', 'grade_distribution', 'report_cards',
  'events', 'student_achievements', 'library_items', 'library_issues',
  'transport_routes', 'transport_stops', 'student_transport',
  'hostel_rooms', 'hostel_allocation', 'audit_logs', 'notifications'
);
-- Should return 15 rows

-- Check if student table has new columns
SELECT column_name FROM information_schema.columns 
WHERE table_name = 'students' AND column_name IN (
  'guardian_name', 'guardian_phone', 'blood_group', 'emergency_contact'
);
-- Should return 4 rows
```

---

## Troubleshooting 500 Errors

### Common Causes & Fixes:

1. **Missing School ID in JWT**
   - Check: `app/lib/school/auth.ts` 
   - Ensure JWT claims include `school_id`

2. **RLS Policy Violations**
   - Enable Supabase logging to see which policies fail
   - Check user role in `users` table

3. **Database Connection Issues**
   - Verify `.env.local` has correct `SUPABASE_URL` and `SUPABASE_ANON_KEY`
   - Test connection: `supabase status`

4. **Type Mismatches**
   - Regenerate types: `supabase gen types typescript --linked > types/database.types.ts`
   - Restart development server

### Debug API Errors:

```bash
# Check server logs
npm run dev

# Test API endpoint
curl -H "Authorization: Bearer YOUR_TOKEN" \
  http://localhost:3000/api/school/records?resource=students

# Check Supabase logs
supabase logs tail --type all
```

---

## Next Steps

1. **Apply the migration** using one of the methods above
2. **Run type generation** to update your TypeScript types
3. **Test API endpoints** to ensure they work
4. **Create UI components** for new features
5. **Set up RLS policies** properly for your roles

---

## Database Statistics

**Total Tables:** 28 (original 13 + new 15)
**Total Policies:** 150+
**Total Indexes:** 60+
**All with RLS enabled & proper indexing**

