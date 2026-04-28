export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      schools: {
        Row: {
          address: string | null;
          academic_year_end: number | null;
          academic_year_start: number | null;
          created_at: string;
          district: string | null;
          grading_system: Database['public']['Enums']['grading_system'];
          grades_offered: string[];
          id: string;
          logo_url: string | null;
          name: string;
          onboarding_complete: boolean;
          province: string | null;
          date_format: Database['public']['Enums']['school_date_format'];
          status: Database['public']['Enums']['school_status'];
          type: Database['public']['Enums']['school_type'];
        };
        Insert: {
          address?: string | null;
          academic_year_end?: number | null;
          academic_year_start?: number | null;
          created_at?: string;
          district?: string | null;
          grading_system?: Database['public']['Enums']['grading_system'];
          grades_offered?: string[];
          id?: string;
          logo_url?: string | null;
          name: string;
          onboarding_complete?: boolean;
          province?: string | null;
          date_format?: Database['public']['Enums']['school_date_format'];
          status?: Database['public']['Enums']['school_status'];
          type?: Database['public']['Enums']['school_type'];
        };
        Update: {
          address?: string | null;
          academic_year_end?: number | null;
          academic_year_start?: number | null;
          created_at?: string;
          district?: string | null;
          grading_system?: Database['public']['Enums']['grading_system'];
          grades_offered?: string[];
          id?: string;
          logo_url?: string | null;
          name?: string;
          onboarding_complete?: boolean;
          province?: string | null;
          date_format?: Database['public']['Enums']['school_date_format'];
          status?: Database['public']['Enums']['school_status'];
          type?: Database['public']['Enums']['school_type'];
        };
      };
      users: {
        Row: {
          avatar_url: string | null;
          created_at: string;
          full_name: string | null;
          id: string;
          is_active: boolean;
          phone: string | null;
          role: Database['public']['Enums']['user_role'];
          school_id: string | null;
        };
        Insert: {
          avatar_url?: string | null;
          created_at?: string;
          full_name?: string | null;
          id?: string;
          is_active?: boolean;
          phone?: string | null;
          role?: Database['public']['Enums']['user_role'];
          school_id?: string | null;
        };
        Update: {
          avatar_url?: string | null;
          created_at?: string;
          full_name?: string | null;
          id?: string;
          is_active?: boolean;
          phone?: string | null;
          role?: Database['public']['Enums']['user_role'];
          school_id?: string | null;
        };
      };
      school_billing: {
        Row: {
          amount: number;
          created_at: string;
          id: string;
          notes: string | null;
          paid_at: string | null;
          payment_method: string | null;
          school_id: string;
          student_count_at_payment: number;
          valid_until: string | null;
        };
        Insert: {
          amount: number;
          created_at?: string;
          id?: string;
          notes?: string | null;
          paid_at?: string | null;
          payment_method?: string | null;
          school_id: string;
          student_count_at_payment: number;
          valid_until?: string | null;
        };
        Update: {
          amount?: number;
          created_at?: string;
          id?: string;
          notes?: string | null;
          paid_at?: string | null;
          payment_method?: string | null;
          school_id?: string;
          student_count_at_payment?: number;
          valid_until?: string | null;
        };
      };
      students: {
        Row: {
          academic_year: string | null;
          admission_date: string | null;
          address: string | null;
          avatar_url: string | null;
          blood_group: string | null;
          class_id: string | null;
          created_at: string;
          dob: string | null;
          emergency_contact_name: string | null;
          emergency_contact_phone: string | null;
          email: string | null;
          full_name: string;
          gender: string | null;
          grade: string;
          id: string;
          is_active: boolean;
          medical_notes: string | null;
          notes: string | null;
          parent_id: string | null;
          phone: string | null;
          roll_no: string | null;
          school_id: string;
          section: string | null;
          student_code: string | null;
          transport_route: string | null;
        };
        Insert: {
          academic_year?: string | null;
          admission_date?: string | null;
          address?: string | null;
          avatar_url?: string | null;
          blood_group?: string | null;
          class_id?: string | null;
          created_at?: string;
          dob?: string | null;
          emergency_contact_name?: string | null;
          emergency_contact_phone?: string | null;
          email?: string | null;
          full_name: string;
          gender?: string | null;
          grade: string;
          id?: string;
          is_active?: boolean;
          medical_notes?: string | null;
          notes?: string | null;
          parent_id?: string | null;
          phone?: string | null;
          roll_no?: string | null;
          school_id: string;
          section?: string | null;
          student_code?: string | null;
          transport_route?: string | null;
        };
        Update: {
          academic_year?: string | null;
          admission_date?: string | null;
          address?: string | null;
          avatar_url?: string | null;
          blood_group?: string | null;
          class_id?: string | null;
          created_at?: string;
          dob?: string | null;
          emergency_contact_name?: string | null;
          emergency_contact_phone?: string | null;
          email?: string | null;
          full_name?: string;
          gender?: string | null;
          grade?: string;
          id?: string;
          is_active?: boolean;
          medical_notes?: string | null;
          notes?: string | null;
          parent_id?: string | null;
          phone?: string | null;
          roll_no?: string | null;
          school_id?: string;
          section?: string | null;
          student_code?: string | null;
          transport_route?: string | null;
        };
      };
      teachers: {
        Row: {
          classes_assigned: string[];
          created_at: string;
          email: string | null;
          employee_id: string | null;
          full_name: string;
          id: string;
          joining_date: string | null;
          notes: string | null;
          phone: string | null;
          qualification: string | null;
          school_id: string;
          specialization: string | null;
          status: Database['public']['Enums']['teacher_status'];
          subjects: string[];
          user_id: string | null;
        };
        Insert: {
          classes_assigned?: string[];
          created_at?: string;
          email?: string | null;
          employee_id?: string | null;
          full_name: string;
          id?: string;
          joining_date?: string | null;
          notes?: string | null;
          phone?: string | null;
          qualification?: string | null;
          school_id: string;
          specialization?: string | null;
          status?: Database['public']['Enums']['teacher_status'];
          subjects?: string[];
          user_id?: string | null;
        };
        Update: {
          classes_assigned?: string[];
          created_at?: string;
          email?: string | null;
          employee_id?: string | null;
          full_name?: string;
          id?: string;
          joining_date?: string | null;
          notes?: string | null;
          phone?: string | null;
          qualification?: string | null;
          school_id?: string;
          specialization?: string | null;
          status?: Database['public']['Enums']['teacher_status'];
          subjects?: string[];
          user_id?: string | null;
        };
      };
      classes: {
        Row: {
          academic_year: string;
          class_capacity: number;
          class_teacher_id: string | null;
          created_at: string;
          grade: string;
          id: string;
          school_id: string;
          section: string | null;
          warning_threshold_percent: number;
        };
        Insert: {
          academic_year: string;
          class_capacity?: number;
          class_teacher_id?: string | null;
          created_at?: string;
          grade: string;
          id?: string;
          school_id: string;
          section?: string | null;
          warning_threshold_percent?: number;
        };
        Update: {
          academic_year?: string;
          class_capacity?: number;
          class_teacher_id?: string | null;
          created_at?: string;
          grade?: string;
          id?: string;
          school_id?: string;
          section?: string | null;
          warning_threshold_percent?: number;
        };
      };
      subjects: {
        Row: {
          code: string | null;
          created_at: string;
          credit_hours: number | null;
          grade: string | null;
          id: string;
          name: string;
          school_id: string;
        };
        Insert: {
          code?: string | null;
          created_at?: string;
          credit_hours?: number | null;
          grade?: string | null;
          id?: string;
          name: string;
          school_id: string;
        };
        Update: {
          code?: string | null;
          created_at?: string;
          credit_hours?: number | null;
          grade?: string | null;
          id?: string;
          name?: string;
          school_id?: string;
        };
      };
      attendance: {
        Row: {
          class_id: string;
          created_at: string;
          date: string;
          id: string;
          marked_by: string | null;
          school_id: string;
          status: Database['public']['Enums']['attendance_status'];
          student_id: string;
        };
        Insert: {
          class_id: string;
          created_at?: string;
          date: string;
          id?: string;
          marked_by?: string | null;
          school_id: string;
          status?: Database['public']['Enums']['attendance_status'];
          student_id: string;
        };
        Update: {
          class_id?: string;
          created_at?: string;
          date?: string;
          id?: string;
          marked_by?: string | null;
          school_id?: string;
          status?: Database['public']['Enums']['attendance_status'];
          student_id?: string;
        };
      };
      exams: {
        Row: {
          academic_year: string;
          created_at: string;
          end_date: string | null;
          grade: string | null;
          id: string;
          name: string;
          school_id: string;
          start_date: string | null;
        };
        Insert: {
          academic_year: string;
          created_at?: string;
          end_date?: string | null;
          grade?: string | null;
          id?: string;
          name: string;
          school_id: string;
          start_date?: string | null;
        };
        Update: {
          academic_year?: string;
          created_at?: string;
          end_date?: string | null;
          grade?: string | null;
          id?: string;
          name?: string;
          school_id?: string;
          start_date?: string | null;
        };
      };
      results: {
        Row: {
          created_at: string;
          exam_id: string;
          full_marks: number;
          grade: string | null;
          id: string;
          marks_obtained: number;
          remarks: string | null;
          school_id: string;
          student_id: string;
          subject_id: string;
        };
        Insert: {
          created_at?: string;
          exam_id: string;
          full_marks: number;
          grade?: string | null;
          id?: string;
          marks_obtained: number;
          remarks?: string | null;
          school_id: string;
          student_id: string;
          subject_id: string;
        };
        Update: {
          created_at?: string;
          exam_id?: string;
          full_marks?: number;
          grade?: string | null;
          id?: string;
          marks_obtained?: number;
          remarks?: string | null;
          school_id?: string;
          student_id?: string;
          subject_id?: string;
        };
      };
      timetable: {
        Row: {
          class_id: string;
          created_at: string;
          day_of_week: number;
          end_time: string;
          id: string;
          period_number: number;
          school_id: string;
          start_time: string;
          subject_id: string;
          teacher_id: string | null;
        };
        Insert: {
          class_id: string;
          created_at?: string;
          day_of_week: number;
          end_time: string;
          id?: string;
          period_number: number;
          school_id: string;
          start_time: string;
          subject_id: string;
          teacher_id?: string | null;
        };
        Update: {
          class_id?: string;
          created_at?: string;
          day_of_week?: number;
          end_time?: string;
          id?: string;
          period_number?: number;
          school_id?: string;
          start_time?: string;
          subject_id?: string;
          teacher_id?: string | null;
        };
      };
      fees: {
        Row: {
          amount: number;
          created_at: string;
          due_date: string | null;
          fee_type: string;
          id: string;
          paid_date: string | null;
          payment_method: string | null;
          school_id: string;
          status: Database['public']['Enums']['fee_status'];
          student_id: string;
        };
        Insert: {
          amount: number;
          created_at?: string;
          due_date?: string | null;
          fee_type: string;
          id?: string;
          paid_date?: string | null;
          payment_method?: string | null;
          school_id: string;
          status?: Database['public']['Enums']['fee_status'];
          student_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          due_date?: string | null;
          fee_type?: string;
          id?: string;
          paid_date?: string | null;
          payment_method?: string | null;
          school_id?: string;
          status?: Database['public']['Enums']['fee_status'];
          student_id?: string;
        };
      };
      notices: {
        Row: {
          content: string;
          created_at: string;
          created_by: string | null;
          id: string;
          is_pinned: boolean;
          school_id: string;
          target_role: Database['public']['Enums']['notice_target_role'];
          title: string;
        };
        Insert: {
          content: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_pinned?: boolean;
          school_id: string;
          target_role?: Database['public']['Enums']['notice_target_role'];
          title: string;
        };
        Update: {
          content?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_pinned?: boolean;
          school_id?: string;
          target_role?: Database['public']['Enums']['notice_target_role'];
          title?: string;
        };
      };
      ai_conversations: {
        Row: {
          created_at: string;
          id: string;
          messages: Json;
          school_id: string;
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          messages?: Json;
          school_id: string;
          title?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          messages?: Json;
          school_id?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
      };
      notifications: {
        Row: {
          created_at: string;
          id: string;
          is_read: boolean;
          message: string | null;
          recipient_id: string;
          related_id: string | null;
          school_id: string;
          title: string;
          type: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          is_read?: boolean;
          message?: string | null;
          recipient_id: string;
          related_id?: string | null;
          school_id: string;
          title: string;
          type: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_read?: boolean;
          message?: string | null;
          recipient_id?: string;
          related_id?: string | null;
          school_id?: string;
          title?: string;
          type?: string;
        };
      };
    };
    Enums: {
      attendance_status: 'present' | 'absent' | 'late' | 'excused';
      fee_status: 'paid' | 'unpaid' | 'partial';
      grading_system: 'percentage' | 'gpa' | 'letter_grade';
      notice_target_role: 'all' | 'super_admin' | 'school_admin' | 'teacher' | 'parent' | 'student';
      school_status: 'pending' | 'active' | 'suspended' | 'removed';
      school_date_format: 'ad' | 'bs';
      school_type: 'public' | 'private' | 'community';
      teacher_status: 'active' | 'on_leave' | 'inactive';
      user_role: 'super_admin' | 'school_admin' | 'teacher' | 'parent' | 'student';
    };
    CompositeTypes: Record<string, never>;
  };
};

export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row'];
