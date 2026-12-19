// Match agri_apply_action: the authenticated database role remains authoritative.
const customer = ['request', 'read-notifications'];
const staff = [...customer, 'booking-status', 'start', 'farmer', 'field', 'fuel', 'maintenance', 'complete-maintenance', 'breakdown', 'tool', 'return-tool'];
const admin = [...staff, 'equipment', 'payment', 'approve-job', 'settings'];
export function canPerform(role, action) {
  return ({customer, staff, admin}[role] || []).includes(action);
}
