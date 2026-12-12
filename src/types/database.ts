export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      canteen_settings: {
        Row: {
          canteen_id: string
          created_at: string
          id: string
          is_accepting_orders: boolean
          max_orders_per_slot: number
          ordering_end_time: string
          ordering_start_time: string
          pickup_end_time: string
          pickup_start_time: string
          slot_duration_minutes: number
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canteen_id: string
          created_at?: string
          id?: string
          is_accepting_orders?: boolean
          max_orders_per_slot?: number
          ordering_end_time?: string
          ordering_start_time?: string
          pickup_end_time?: string
          pickup_start_time?: string
          slot_duration_minutes?: number
          timezone?: string
          updated_at?: string
        }
        Update: {
          canteen_id?: string
          created_at?: string
          id?: string
          is_accepting_orders?: boolean
          max_orders_per_slot?: number
          ordering_end_time?: string
          ordering_start_time?: string
          pickup_end_time?: string
          pickup_start_time?: string
          slot_duration_minutes?: number
          timezone?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "canteen_settings_canteen_id_fkey"
            columns: ["canteen_id"]
            isOneToOne: true
            referencedRelation: "canteens"
            referencedColumns: ["id"]
          },
        ]
      }
      canteen_staff: {
        Row: {
          canteen_id: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          canteen_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          canteen_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "canteen_staff_canteen_id_fkey"
            columns: ["canteen_id"]
            isOneToOne: false
            referencedRelation: "canteens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "canteen_staff_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      canteens: {
        Row: {
          college_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          college_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          college_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "canteens_college_id_fkey"
            columns: ["college_id"]
            isOneToOne: false
            referencedRelation: "colleges"
            referencedColumns: ["id"]
          },
        ]
      }
      colleges: {
        Row: {
          address: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          address?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      menu_categories: {
        Row: {
          canteen_id: string
          created_at: string
          display_order: number
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canteen_id: string
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          canteen_id?: string
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_categories_canteen_id_fkey"
            columns: ["canteen_id"]
            isOneToOne: false
            referencedRelation: "canteens"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_items: {
        Row: {
          archived_at: string | null
          canteen_id: string
          category_id: string
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          is_archived: boolean
          is_available: boolean
          name: string
          price: number
          stock_quantity: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          canteen_id: string
          category_id: string
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_archived?: boolean
          is_available?: boolean
          name: string
          price: number
          stock_quantity?: number
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          canteen_id?: string
          category_id?: string
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_archived?: boolean
          is_available?: boolean
          name?: string
          price?: number
          stock_quantity?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_canteen_id_fkey"
            columns: ["canteen_id"]
            isOneToOne: false
            referencedRelation: "canteens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_items_category_canteen_fkey"
            columns: ["category_id", "canteen_id"]
            isOneToOne: false
            referencedRelation: "menu_categories"
            referencedColumns: ["id", "canteen_id"]
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string
          id: string
          item_name: string
          menu_item_id: string | null
          order_id: string
          quantity: number
          subtotal: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          item_name: string
          menu_item_id?: string | null
          order_id: string
          quantity: number
          subtotal: number
          unit_price: number
        }
        Update: {
          created_at?: string
          id?: string
          item_name?: string
          menu_item_id?: string | null
          order_id?: string
          quantity?: number
          subtotal?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          accepted_at: string | null
          cancellation_reason: string | null
          canteen_id: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          id: string
          idempotency_key: string
          order_number: string
          order_status: Database["public"]["Enums"]["order_status"]
          paid_at: string | null
          paid_by: string | null
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          payment_status: Database["public"]["Enums"]["payment_status"]
          pickup_idempotency_key: string | null
          preparing_at: string | null
          ready_at: string | null
          requested_pickup_time: string
          stock_restored: boolean
          student_id: string
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          cancellation_reason?: string | null
          canteen_id: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          id?: string
          idempotency_key: string
          order_number: string
          order_status?: Database["public"]["Enums"]["order_status"]
          paid_at?: string | null
          paid_by?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          pickup_idempotency_key?: string | null
          preparing_at?: string | null
          ready_at?: string | null
          requested_pickup_time: string
          stock_restored?: boolean
          student_id: string
          total_amount: number
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          cancellation_reason?: string | null
          canteen_id?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          id?: string
          idempotency_key?: string
          order_number?: string
          order_status?: Database["public"]["Enums"]["order_status"]
          paid_at?: string | null
          paid_by?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          pickup_idempotency_key?: string | null
          preparing_at?: string | null
          ready_at?: string | null
          requested_pickup_time?: string
          stock_restored?: boolean
          student_id?: string
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_canteen_id_fkey"
            columns: ["canteen_id"]
            isOneToOne: false
            referencedRelation: "canteens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_paid_by_fkey"
            columns: ["paid_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          college_id: string
          created_at: string
          email: string
          full_name: string
          id: string
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          college_id: string
          created_at?: string
          email: string
          full_name: string
          id: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          college_id?: string
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_college_id_fkey"
            columns: ["college_id"]
            isOneToOne: false
            referencedRelation: "colleges"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      adjust_menu_item_stock: {
        Args: { p_amount: number; p_menu_item_id: string; p_mode: string }
        Returns: {
          archived_at: string | null
          canteen_id: string
          category_id: string
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          is_archived: boolean
          is_available: boolean
          name: string
          price: number
          stock_quantity: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "menu_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      archive_menu_item: {
        Args: { p_archive: boolean; p_menu_item_id: string }
        Returns: {
          archived_at: string | null
          canteen_id: string
          category_id: string
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          is_archived: boolean
          is_available: boolean
          name: string
          price: number
          stock_quantity: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "menu_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      cancel_order: {
        Args: { p_order_id: string; p_reason?: string }
        Returns: {
          accepted_at: string | null
          cancellation_reason: string | null
          canteen_id: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          id: string
          idempotency_key: string
          order_number: string
          order_status: Database["public"]["Enums"]["order_status"]
          paid_at: string | null
          paid_by: string | null
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          payment_status: Database["public"]["Enums"]["payment_status"]
          pickup_idempotency_key: string | null
          preparing_at: string | null
          ready_at: string | null
          requested_pickup_time: string
          stock_restored: boolean
          student_id: string
          total_amount: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      complete_order: {
        Args: { p_order_id: string }
        Returns: {
          accepted_at: string | null
          cancellation_reason: string | null
          canteen_id: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          id: string
          idempotency_key: string
          order_number: string
          order_status: Database["public"]["Enums"]["order_status"]
          paid_at: string | null
          paid_by: string | null
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          payment_status: Database["public"]["Enums"]["payment_status"]
          pickup_idempotency_key: string | null
          preparing_at: string | null
          ready_at: string | null
          requested_pickup_time: string
          stock_restored: boolean
          student_id: string
          total_amount: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      complete_pickup_order: {
        Args: {
          p_expected_updated_at?: string
          p_order_id: string
          p_payment_method?: Database["public"]["Enums"]["payment_method"]
          p_pickup_idempotency_key?: string
        }
        Returns: Json
      }
      complete_canteen_onboarding: {
        Args: {
          p_canteen_name: string
          p_college_name: string
          p_full_name?: string
        }
        Returns: Json
      }
      get_canteen_joining_code_hint: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      rotate_canteen_joining_code: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      complete_student_onboarding: {
        Args: { p_full_name?: string; p_joining_code: string }
        Returns: Json
      }
      create_menu_item: {
        Args: {
          p_canteen_id: string
          p_category_id: string
          p_description?: string
          p_is_available?: boolean
          p_name: string
          p_price?: number
          p_stock_quantity?: number
        }
        Returns: {
          archived_at: string | null
          canteen_id: string
          category_id: string
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          is_archived: boolean
          is_available: boolean
          name: string
          price: number
          stock_quantity: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "menu_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      get_canteen_dashboard_summary: {
        Args: { p_canteen_id: string }
        Returns: Json
      }
      get_canteen_menu_overview: {
        Args: { p_canteen_id: string }
        Returns: Json
      }
      get_canteen_orders_workspace: {
        Args: {
          p_canteen_id: string
          p_date_from?: string
          p_date_preset?: string
          p_date_to?: string
          p_limit?: number
          p_offset?: number
          p_pickup_slot_start?: string
          p_search?: string
          p_sort?: string
          p_status?: string
        }
        Returns: Json
      }
      get_canteen_payment_history: {
        Args: {
          p_canteen_id: string
          p_date_from?: string
          p_date_preset?: string
          p_date_to?: string
          p_limit?: number
          p_offset?: number
          p_payment_method?: string
          p_search?: string
        }
        Returns: Json
      }
      get_canteen_pickup_workspace: {
        Args: { p_canteen_id: string; p_token_query?: string }
        Returns: Json
      }
      get_student_canteen_menu: {
        Args: { p_canteen_id: string }
        Returns: Json
      }
      get_student_order_detail: { Args: { p_order_id: string }; Returns: Json }
      get_student_orders_feed: {
        Args: {
          p_history_date_range?: string
          p_history_limit?: number
          p_history_offset?: number
          p_history_status?: string
        }
        Returns: Json
      }
      get_student_pickup_slots: {
        Args: { p_canteen_id: string }
        Returns: Json
      }
      place_order: {
        Args: {
          p_canteen_id: string
          p_expected_total?: number
          p_idempotency_key: string
          p_items: Json
          p_requested_pickup_time: string
        }
        Returns: Json
      }
      record_order_payment: {
        Args: {
          p_expected_updated_at?: string
          p_order_id: string
          p_payment_method: Database["public"]["Enums"]["payment_method"]
        }
        Returns: {
          accepted_at: string | null
          cancellation_reason: string | null
          canteen_id: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          id: string
          idempotency_key: string
          order_number: string
          order_status: Database["public"]["Enums"]["order_status"]
          paid_at: string | null
          paid_by: string | null
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          payment_status: Database["public"]["Enums"]["payment_status"]
          pickup_idempotency_key: string | null
          preparing_at: string | null
          ready_at: string | null
          requested_pickup_time: string
          stock_restored: boolean
          student_id: string
          total_amount: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reject_order: {
        Args: { p_order_id: string; p_reason?: string }
        Returns: {
          accepted_at: string | null
          cancellation_reason: string | null
          canteen_id: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          id: string
          idempotency_key: string
          order_number: string
          order_status: Database["public"]["Enums"]["order_status"]
          paid_at: string | null
          paid_by: string | null
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          payment_status: Database["public"]["Enums"]["payment_status"]
          pickup_idempotency_key: string | null
          preparing_at: string | null
          ready_at: string | null
          requested_pickup_time: string
          stock_restored: boolean
          student_id: string
          total_amount: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reorder_menu_categories: {
        Args: { p_canteen_id: string; p_ordered_category_ids: string[] }
        Returns: undefined
      }
      toggle_canteen_accepting_orders: {
        Args: { p_canteen_id: string; p_is_accepting_orders: boolean }
        Returns: {
          canteen_id: string
          created_at: string
          id: string
          is_accepting_orders: boolean
          max_orders_per_slot: number
          ordering_end_time: string
          ordering_start_time: string
          pickup_end_time: string
          pickup_start_time: string
          slot_duration_minutes: number
          timezone: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "canteen_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      toggle_menu_item_availability: {
        Args: { p_is_available: boolean; p_menu_item_id: string }
        Returns: {
          archived_at: string | null
          canteen_id: string
          category_id: string
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          is_archived: boolean
          is_available: boolean
          name: string
          price: number
          stock_quantity: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "menu_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_canteen_operational_settings: {
        Args: {
          p_canteen_id: string
          p_is_accepting_orders: boolean
          p_max_orders_per_slot: number
          p_ordering_end_time: string
          p_ordering_start_time: string
          p_pickup_end_time: string
          p_pickup_start_time: string
          p_slot_duration_minutes: number
          p_timezone?: string
        }
        Returns: {
          canteen_id: string
          created_at: string
          id: string
          is_accepting_orders: boolean
          max_orders_per_slot: number
          ordering_end_time: string
          ordering_start_time: string
          pickup_end_time: string
          pickup_start_time: string
          slot_duration_minutes: number
          timezone: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "canteen_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_menu_item_details: {
        Args: {
          p_category_id: string
          p_description: string
          p_expected_updated_at?: string
          p_is_available: boolean
          p_menu_item_id: string
          p_name: string
          p_price: number
          p_stock_quantity: number
          p_update_stock?: boolean
        }
        Returns: {
          archived_at: string | null
          canteen_id: string
          category_id: string
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          is_archived: boolean
          is_available: boolean
          name: string
          price: number
          stock_quantity: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "menu_items"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_order_status: {
        Args: {
          p_expected_current_status?: Database["public"]["Enums"]["order_status"]
          p_new_status: Database["public"]["Enums"]["order_status"]
          p_order_id: string
          p_reason?: string
        }
        Returns: {
          accepted_at: string | null
          cancellation_reason: string | null
          canteen_id: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          id: string
          idempotency_key: string
          order_number: string
          order_status: Database["public"]["Enums"]["order_status"]
          paid_at: string | null
          paid_by: string | null
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          payment_status: Database["public"]["Enums"]["payment_status"]
          pickup_idempotency_key: string | null
          preparing_at: string | null
          ready_at: string | null
          requested_pickup_time: string
          stock_restored: boolean
          student_id: string
          total_amount: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      validate_student_cart: {
        Args: { p_canteen_id: string; p_items: Json }
        Returns: Json
      }
    }
    Enums: {
      order_status:
        | "placed"
        | "accepted"
        | "preparing"
        | "ready_for_pickup"
        | "completed"
        | "cancelled"
        | "rejected"
      payment_method: "cash" | "upi"
      payment_status: "unpaid" | "paid"
      user_role: "student" | "canteen_admin"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      order_status: [
        "placed",
        "accepted",
        "preparing",
        "ready_for_pickup",
        "completed",
        "cancelled",
        "rejected",
      ],
      payment_method: ["cash", "upi"],
      payment_status: ["unpaid", "paid"],
      user_role: ["student", "canteen_admin"],
    },
  },
} as const
