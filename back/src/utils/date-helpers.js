const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

function getMonthName(monthNumber) {
  return MONTH_NAMES[monthNumber - 1] || '';
}

function getDaysInMonth(year, monthNumber) {
  return new Date(year, monthNumber, 0).getDate();
}

function calculateWeeksForMonth(year, monthNumber) {
  const daysInMonth = getDaysInMonth(year, monthNumber);
  const weeks = [];
  let currentDay = 1;
  let weekNumber = 1;

  while (currentDay <= daysInMonth) {
    const dateObj = new Date(year, monthNumber - 1, currentDay);
    const dayOfWeek = dateObj.getDay(); // 0: Dom, 1: Lun, ..., 6: Sáb
    const daysUntilSaturday = 6 - dayOfWeek;
    const endDay = Math.min(currentDay + daysUntilSaturday, daysInMonth);

    const startDate = `${year}-${String(monthNumber).padStart(2, '0')}-${String(currentDay).padStart(2, '0')}`;
    const endDate = `${year}-${String(monthNumber).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;

    weeks.push({
      week_number: weekNumber,
      start_date: startDate,
      end_date: endDate
    });

    currentDay = endDay + 1;
    weekNumber++;
  }

  return weeks;
}

function getTodayInBogota(referenceDate = new Date()) {
  try {
    const bogotaStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(referenceDate);
    const [year, month, day] = bogotaStr.slice(0, 10).split('-').map(Number);
    return {
      todayStr: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      year,
      month,
      day,
    };
  } catch (_) {
    // Fallback UTC-5 manual si el entorno ICU no incluye zonas
    const bogotaMs = referenceDate.getTime() - 5 * 60 * 60 * 1000;
    const bogota = new Date(bogotaMs);
    const year = bogota.getUTCFullYear();
    const month = bogota.getUTCMonth() + 1;
    const day = bogota.getUTCDate();
    return {
      todayStr: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      year,
      month,
      day,
    };
  }
}

function getCurrentWeekRange(referenceDate = new Date()) {
  const { year, month, day } = getTodayInBogota(referenceDate);
  const d = new Date(year, month - 1, day);
  const dayOfWeek = d.getDay(); // 0: Dom, 1: Lun, ..., 6: Sáb

  const daysUntilSaturday = 6 - dayOfWeek;
  const satDate = new Date(year, month - 1, day + daysUntilSaturday);
  const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
  const sunDate = new Date(year, month - 1, day + daysUntilSunday);

  const sunStart = new Date(year, month - 1, day - dayOfWeek);

  const formatYMD = (dt) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;

  return {
    today: formatYMD(d),
    startOfWeek: formatYMD(sunStart),
    endOfWeekSaturday: formatYMD(satDate),
    endOfWeekSunday: formatYMD(sunDate)
  };
}

module.exports = {
  MONTH_NAMES,
  getMonthName,
  getDaysInMonth,
  calculateWeeksForMonth,
  getTodayInBogota,
  getCurrentWeekRange
};
