/**
 * Las fechas del filtro son días del restaurante en America/Bogota (UTC-5 todo
 * el año). La hora se incluye en el propio texto con el desfase: si se usara
 * setHours(), se reescribiría en la zona del servidor (UTC en Render) y el
 * rango se correría 5 horas, dejando fuera los eventos de la noche.
 */
export function parseRestaurantDay(
  value: string | undefined,
  endOfDay: boolean
): Date | undefined {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("La fecha debe tener el formato ISO YYYY-MM-DD.");
  }
  const hora = endOfDay ? "23:59:59.999" : "00:00:00.000";
  const date = new Date(`${value}T${hora}-05:00`);
  if (Number.isNaN(date.getTime())) {
    throw new Error("La fecha enviada no es válida.");
  }
  return date;
}
