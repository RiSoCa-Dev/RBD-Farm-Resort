/** Choices shared by admin pages (server) and their forms (browser). */
export const POSITIONS = ["Administrator", "Resort Manager", "Receptionist", "Cashier", "Maintenance Staff", "Resort Staff"];
export const ROLES: [string, string, string][] = [
  ["super_admin", "Owner", "Everything, including staff logins, settings and the activity log."],
  ["manager", "Admin", "Bookings, approvals, facilities, prices, guests, expenses, reports and website content."],
  ["receptionist", "Receptionist", "Create and manage bookings, check-ins, customers."],
  ["cashier", "Cashier", "Record and verify payments, refunds, expenses, financial reports."],
  ["staff", "Staff", "View bookings and the calendar, scan vouchers and check guests in."],
];

export const EXPENSE_METHODS: Record<string, string> = {
  cash: "Cash",
  gcash: "GCash",
  bank_transfer: "Bank transfer",
  check: "Check",
  card: "Card",
  other: "Other",
};
