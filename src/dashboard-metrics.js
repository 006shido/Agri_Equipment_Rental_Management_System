export function activeBookingCount(bookings) {
  return bookings.filter(({status}) => status === 'Confirmed' || status === 'In progress').length;
}
