import { createClient } from '@/lib/supabase/server';
import { protectRoute } from '@/lib/school/auth';

export async function POST(request: Request) {
  const { school, error } = await protectRoute(request, ['school_admin', 'super_admin']);
  if (error) return error;

  try {
    const body = await request.json();
    const { academicYear, type } = body as { academicYear: string; type: 'students' | 'teachers' | 'parents' | 'all' };

    if (!academicYear) {
      return Response.json({ error: 'Academic year required' }, { status: 400 });
    }

    const supabase = await createClient();

    if (type === 'students' || type === 'all') {
      const classes = await supabase
        .from('classes')
        .select('id, grade, section')
        .eq('school_id', school.id)
        .eq('academic_year', academicYear);

      if (classes.data) {
        const sampleNames = [
          'Aarav Kumar', 'Aditi Singh', 'Akshay Patel', 'Ananya Verma', 'Arjun Sharma',
          'Bhavna Gupta', 'Chirag Desai', 'Deepika Nair', 'Esha Kapoor', 'Fahim Ahmed',
          'Gaurav Joshi', 'Hema Rao', 'Ishan Malhotra', 'Jaya Reddy', 'Karim Khan'
        ];

        const students = sampleNames.map((name, idx) => ({
          school_id: school.id,
          full_name: name,
          student_code: `STU${academicYear}${String(idx + 1).padStart(3, '0')}`,
          roll_no: idx + 1,
          grade: '10',
          section: 'A',
          class_id: classes.data[0]?.id || null,
          dob: '2010-05-15',
          gender: idx % 2 === 0 ? 'male' : 'female',
          blood_group: ['A+', 'B+', 'O+', 'AB+'][idx % 4],
          is_active: true,
          created_at: new Date().toISOString()
        }));

        await supabase.from('students').insert(students);
      }
    }

    if (type === 'teachers' || type === 'all') {
      const teacherNames = [
        'Mr. Rajesh Kumar', 'Mrs. Priya Sharma', 'Dr. Vikram Singh', 'Ms. Neha Patel',
        'Mr. Amit Gupta', 'Mrs. Anjali Verma', 'Mr. Sanjay Joshi', 'Ms. Kavya Nair'
      ];

      const teachers = teacherNames.map((name, idx) => ({
        school_id: school.id,
        full_name: name,
        phone: `98${String(1000000 + idx).padStart(8, '0')}`,
        specialization: ['Mathematics', 'Science', 'English', 'History'][idx % 4],
        is_active: true,
        created_at: new Date().toISOString()
      }));

      await supabase.from('teachers').insert(teachers);
    }

    if (type === 'parents' || type === 'all') {
      const parentNames = [
        'Mr. Vikram Sharma', 'Mrs. Sunita Sharma', 'Mr. Ravi Kumar', 'Mrs. Anjali Kumar',
        'Mr. Ashok Singh', 'Mrs. Priya Singh', 'Mr. Sandeep Patel', 'Mrs. Neha Patel',
        'Mr. Rohit Gupta', 'Mrs. Pooja Gupta'
      ];

      const parents = parentNames.map((name, idx) => ({
        school_id: school.id,
        full_name: name,
        phone: `97${String(1000000 + idx).padStart(8, '0')}`,
        email: `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`,
        user_type: 'parent',
        is_active: true,
        created_at: new Date().toISOString()
      }));

      await supabase.from('users').insert(parents);
    }

    return Response.json({
      ok: true,
      message: `Boilerplate ${type} data created for ${academicYear}`
    });
  } catch (error) {
    console.error('Seed data error:', error);
    return Response.json(
      { error: error instanceof Error ? error.message : 'Failed to seed data' },
      { status: 500 }
    );
  }
}
