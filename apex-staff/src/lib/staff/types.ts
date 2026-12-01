export type StaffRole = "admin" | "manager" | "closer" | "setter";

export type CallOutcome =
  | "scheduled"
  | "no_show"
  | "cancelled"
  | "follow_up"
  | "lost"
  | "closed";

export type PaymentType = "paid_in_full" | "deposit" | "payment_plan";

export interface StaffRow {
  id: string;
  email: string;
  full_name: string;
  role: StaffRole;
  active: boolean;
  /** A setter Harry has let see their own KPI card (never anyone else's). */
  sees_own_kpis?: boolean;
  calendly_email: string | null;
  /** GoHighLevel user id, so the Call Grader credits their calls to them. */
  ghl_user_id: string | null;
  login_enabled: boolean;
  /** Lets a non-admin change who set and who closed a call (not on closed deals). */
  can_assign_calls?: boolean;
  manager_id: string | null;
  created_at: string;
  deactivated_at: string | null;
}

export interface CallRow {
  id: string;
  lead_name: string;
  lead_email: string | null;
  lead_phone: string | null;
  source: string | null;
  /** Set when the booking came from the GoHighLevel calendar. */
  ghl_event_id?: string | null;
  setter_id: string | null;
  closer_id: string | null;
  booked_at: string;
  call_at: string;
  outcome: CallOutcome;
  outcome_logged_at: string | null;
  recording_url: string | null;
  notes: string | null;
  setter_notes: Record<string, string> | null;
  confirmation: CallConfirmation;
  confirmation_note: string | null;
  confirmation_at: string | null;
  confirmation_by: string | null;
  reschedule_url: string | null;
  recording_waived: boolean;
  rescheduled_at: string | null;
  same_day_confirmation: CallConfirmation;
  same_day_note: string | null;
  same_day_at: string | null;
  same_day_by: string | null;
}

export interface PaymentRow {
  id: string;
  close_id: string;
  amount: number;
  paid_at: string;
  method: string;
  note: string | null;
  recorded_by: string | null;
}

export interface CloseRow {
  id: string;
  call_id: string;
  closer_id: string | null;
  setter_id: string | null;
  deal_value: number;
  payment_type: PaymentType;
  next_payment_due: string | null;
  notes: string | null;
  closed_at: string;
  contract_signed_at: string | null; // YYYY-MM-DD
  payments: PaymentRow[];
  calls?: { lead_name: string; source: string | null; recording_url: string | null } | null;
}

export interface TargetRow {
  id: string;
  staff_id: string;
  metric: TargetMetric;
  period: "week" | "month";
  target: number;
}

export type TargetMetric =
  | "calls_booked"
  | "calls_taken"
  | "show_rate"
  | "close_rate"
  | "closes"
  | "cash_collected";

export interface PayRow {
  staff_id: string;
  commission_pct: number;
  basis: "own_closes" | "own_bookings" | "team_cash";
  base_pay_weekly: number; // legacy, unused
  retainer_monthly: number; // flat monthly fee (for people paid a flat fee)
  retainer_share_pct: number; // % of each active client's monthly fee
  setup_commission_pct: number; // one-time, % of the setup fee of each client they set
  setup_commission_flat: number; // one-time, flat £ per client they set
  override_pct: number;
  override_basis: "client_fee" | "deal_value" | "cash";
  pay_schedule: "monthly" | "semi_monthly";
  payee_name: string | null;
  payee_address: string | null;
  vat_number: string | null;
  agreement_date: string | null;
}

export interface InvoiceLine {
  description: string;
  amount: number;
}

export interface InvoiceRow {
  id: string;
  seq: number;
  staff_id: string;
  period_start: string;
  period_end: string;
  period_label: string;
  lines: InvoiceLine[];
  subtotal: number;
  vat: number;
  total: number;
  status: "issued" | "paid" | "void";
  emailed_at: string | null;
  email_error: string | null;
  paid_at: string | null;
  close_id: string | null;
  created_at: string;
}

export interface AuditRow {
  id: number;
  at: string;
  actor_email: string | null;
  table_name: string;
  row_id: string | null;
  action: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

export const ROLE_LABEL: Record<StaffRole, string> = {
  admin: "Admin",
  manager: "Manager",
  closer: "Closer",
  setter: "Setter",
};

export type CallConfirmation = "unconfirmed" | "confirmed" | "no_answer" | "left_message" | "reschedule" | "other";

export const CONFIRMATION_LABEL: Record<CallConfirmation, string> = {
  unconfirmed: "Not confirmed yet",
  confirmed: "Confirmed for Google Meet",
  no_answer: "No answer",
  left_message: "Left a message",
  reschedule: "Wants to reschedule",
  other: "Other (see note)",
};

export const OUTCOME_LABEL: Record<CallOutcome, string> = {
  scheduled: "Scheduled",
  no_show: "No show",
  cancelled: "Cancelled",
  follow_up: "Showed – follow up",
  lost: "Showed – lost",
  closed: "Closed",
};

export const PAYMENT_TYPE_LABEL: Record<PaymentType, string> = {
  paid_in_full: "Paid in full",
  deposit: "Deposit",
  payment_plan: "Payment plan",
};

export const METRIC_LABEL: Record<TargetMetric, string> = {
  calls_booked: "Calls booked",
  calls_taken: "Calls taken",
  show_rate: "Show rate %",
  close_rate: "Close rate %",
  closes: "Closes",
  cash_collected: "Cash collected £",
};

export interface ChaseRow {
  id: string;
  close_id: string | null;
  call_id: string | null;
  note: string | null;
  chased_by: string | null;
  chased_by_email: string | null;
  chased_at: string;
}

export interface ShiftRow {
  staff_id: string;
  start_time: string; // "12:00:00"
  end_time: string;
  days: number[]; // ISO weekdays, 1 = Monday
}

export interface RetainerClient {
  id: string;
  name: string;
  closer_id: string | null;
  setter_id: string | null;
  close_id: string | null;
  setup_fee: number; // one-time
  monthly_fee: number; // recurring retainer
  closer_share_pct: number | null; // overrides the closer's usual retainer share for this client
  first_billing_date: string | null; // when the first retainer payment is due (overrides 'month after sign-up')
  pause_from: string | null; // retainer paused from this date (free trial, guarantee not hit, setup…)
  pause_until: string | null; // …until this date; null = until resumed by hand
  pause_reason: string | null;
  start_date: string; // YYYY-MM-DD
  billing_day: number;
  end_date: string | null;
  notes: string | null;
  created_at: string;
}

export interface DailyReport {
  id: string;
  staff_id: string;
  report_date: string; // YYYY-MM-DD (UK day)
  dials: number;
  conversations: number;
  calls_booked: number;
  summary: string;
  issues: string | null;
  start_time: string | null; // HH:MM:SS
  end_time: string | null;
  submitted_at: string;
}
